import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { formatNpr } from '@pikzu/contracts';
import { PrismaClient } from '@pikzu/db';
import { AppConfig } from '../../platform/config/config.module.js';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { Mailer } from '../../platform/mail/mailer.js';
import {
  orderDeliveredEmail,
  orderPlacedEmail,
  type OrderEmailInput,
} from '../../platform/mail/templates.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { ORDER_STATE_CHANGED } from '../orders/order-state.service.js';
import { NotificationService } from './notification.service.js';

/** Turns domain events into buyer/seller notifications (EN copy; NE via client i18n keys). */
@Injectable()
export class NotificationEvents implements OnModuleInit {
  private readonly logger = new Logger(NotificationEvents.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly notifications: NotificationService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
  ) {}

  /**
   * The buyer's order email: "placed" (items and the exact price breakdown) or "delivered"
   * (the same, with a receipt link). Mail problems are logged, never thrown, so they can't
   * hold up the outbox.
   */
  private async emailBuyer(orderId: string, kind: 'placed' | 'delivered'): Promise<void> {
    try {
      const order = await this.db.order.findUnique({
        where: { id: orderId },
        include: {
          items: { select: { titleSnapshot: true, pricePaisa: true } },
          seller: { select: { handle: true } },
          buyer: { select: { email: true, name: true } },
        },
      });
      if (!order?.buyer.email) return;
      const web = this.config.env.WEB_URL.replace(/\/$/, '');
      const input: OrderEmailInput = {
        to: order.buyer.email,
        name: order.buyer.name.split(' ')[0] || 'there',
        orderNumber: order.number,
        shop: order.seller.handle,
        items: order.items.map((i) => ({ title: i.titleSnapshot, pricePaisa: i.pricePaisa })),
        itemPaisa: order.itemPaisa,
        protectionFeePaisa: order.protectionFeePaisa,
        deliveryFeePaisa: order.deliveryFeePaisa,
        discountPaisa: order.platformDiscountPaisa,
        totalPaisa: order.totalPaisa,
        paymentMethod: order.paymentMethod,
        url: `${web}/orders/${order.id}`,
      };
      await this.mailer.send(
        kind === 'placed'
          ? orderPlacedEmail(input)
          : orderDeliveredEmail({
              ...input,
              // Same-origin on the web, so the buyer's session opens it.
              receiptUrl: `${web}/v1/orders/${order.id}/invoice.html`,
              claimHours: order.claimWindowHours,
            }),
      );
    } catch (error) {
      this.logger.warn(`order email failed (${kind}): ${String(error)}`);
    }
  }

  onModuleInit(): void {
    this.outbox.on('message.created', async ({ payload }) => {
      if (payload.muted === true) return; // the recipient muted this chat
      const recipient = String(payload.recipientUserId);
      await this.notifications.notify(recipient, {
        type: 'message.received',
        title: `New message from ${String(payload.senderName)}`,
        body: String(payload.preview),
        data: { conversationId: String(payload.conversationId) },
      });
    });

    // Cash on delivery is "placed" at once; online orders once the payment is confirmed.
    this.outbox.on('order.created', async ({ aggregateId }) => {
      const order = await this.db.order.findUnique({
        where: { id: aggregateId },
        select: { paymentMethod: true },
      });
      if (order?.paymentMethod === 'cod') await this.emailBuyer(aggregateId, 'placed');
    });

    this.outbox.on(ORDER_STATE_CHANGED, async ({ aggregateId, payload }) => {
      const order = await this.db.order.findUnique({
        where: { id: aggregateId },
        include: { seller: { select: { userId: true } } },
      });
      if (!order) return;
      const data = { orderId: order.id };
      const buyerPhone = () =>
        this.cipher.decryptJson<{ phone: string }>(order.shippingAddressEnc, 'orders.shipping_address').phone;

      switch (payload.to) {
        case 'PAID_HELD':
          await this.notifications.notify(order.buyerUserId, {
            type: 'order.confirmed',
            title: `Payment confirmed for ${order.number}`,
            body: `${formatNpr(order.totalPaisa)} is held safely until your item arrives as shown.`,
            data,
          });
          await this.emailBuyer(order.id, 'placed');
          await this.notifications.notify(order.seller.userId, {
            type: 'order.paid',
            title: `New order ${order.number}`,
            body: 'Payment is held safely. Pack the item and book the pickup.',
            data,
          });
          break;
        case 'READY_FOR_PICKUP':
          await this.notifications.notify(order.buyerUserId, {
            type: 'order.shipping',
            title: `Order ${order.number} is packed`,
            body: 'The courier will pick it up soon.',
            data,
            smsFallbackPhone: buyerPhone(),
          });
          break;
        case 'IN_TRANSIT':
          await this.notifications.notify(order.buyerUserId, {
            type: 'order.in_transit',
            title: `Order ${order.number} is on the way`,
            body:
              order.paymentMethod === 'cod'
                ? `Keep ${formatNpr(order.totalPaisa)} ready. Check the item before paying.`
                : 'Track it in the app.',
            data,
          });
          break;
        case 'DELIVERED':
          await this.notifications.notify(order.buyerUserId, {
            type: 'order.delivered',
            title: `Order ${order.number} delivered`,
            body: `You have ${order.claimWindowHours} hours to check it. Record an unboxing video if something is wrong.`,
            data,
            smsFallbackPhone: buyerPhone(),
          });
          await this.emailBuyer(order.id, 'delivered');
          break;
        case 'RELEASED':
          await this.notifications.notify(order.seller.userId, {
            type: 'order.released',
            title: `${formatNpr(order.itemPaisa)} released for ${order.number}`,
            body: 'It will be in your next payout.',
            data,
          });
          break;
        case 'DISPUTED':
          await this.notifications.notify(order.seller.userId, {
            type: 'dispute.opened',
            title: `The buyer opened a claim on ${order.number}`,
            body: 'Reply with your side within 48 hours.',
            data,
          });
          break;
        case 'REFUNDED':
          await this.notifications.notify(order.buyerUserId, {
            type: 'order.refunded',
            title: `Refund of ${formatNpr(order.totalPaisa)} for ${order.number}`,
            body: 'We will return the money to your wallet within 7 days.',
            data,
          });
          break;
        case 'CANCELLED':
          for (const userId of [order.buyerUserId, order.seller.userId]) {
            await this.notifications.notify(userId, {
              type: 'order.cancelled',
              title: `Order ${order.number} cancelled`,
              body: order.cancelReason ?? 'The order was cancelled.',
              data,
            });
          }
          break;
      }
    });

    this.outbox.on('listing.moderation_decided', async ({ aggregateId, payload }) => {
      const listing = await this.db.listing.findUnique({
        where: { id: aggregateId },
        select: { title: true, moderationReason: true, seller: { select: { userId: true } } },
      });
      if (!listing) return;
      const approved = payload.status === 'approved';
      await this.notifications.notify(listing.seller.userId, {
        type: approved ? 'listing.approved' : 'listing.rejected',
        title: approved ? `"${listing.title}" is live` : `"${listing.title}" was not approved`,
        body: approved
          ? 'Buyers can see it in the feed now.'
          : (listing.moderationReason ?? 'See the reason in your listings.'),
        data: { listingId: aggregateId },
      });
    });

    this.outbox.on('kyc.decided', async ({ payload }) => {
      const seller = await this.db.seller.findUnique({
        where: { id: String(payload.sellerId) },
        select: { userId: true },
      });
      if (!seller) return;
      const verified = payload.status === 'verified';
      await this.notifications.notify(seller.userId, {
        type: 'kyc.decided',
        title: verified ? 'You are verified' : 'Verification not approved',
        body: verified ? 'Your shop now shows the verified badge.' : 'Please resubmit clearer documents.',
      });
    });
  }
}
