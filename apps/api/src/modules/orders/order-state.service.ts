import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { nextOrderState, type OrderEvent, type OrderState } from '@pikzu/contracts';
import { PrismaClient, type ActorType, type Prisma, type TxClient } from '@pikzu/db';
import { Outbox } from '../../platform/outbox/outbox.js';
import { LedgerService } from './ledger.service.js';
import { codCollected, paymentCaptured, refundIssued, released, type OrderMoney } from './ledger-postings.js';

export interface Actor {
  type: ActorType;
  id?: string | undefined;
}

export interface TransitionOptions {
  courier?: string;
  reason?: string;
  payload?: Record<string, unknown>;
  /** Refunds: the gateway attempt being refunded. */
  paymentAttemptId?: string;
}

export const ORDER_STATE_CHANGED = 'order.state_changed';

const REFUND_DUE_DAYS = 7;
/** Two refused COD deliveries remove a buyer's COD eligibility. */
const MAX_COD_REFUSALS = 2;

type OrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;

export function orderMoney(order: OrderWithItems): OrderMoney {
  return {
    orderId: order.id,
    sellerId: order.sellerId,
    courier: order.courier,
    itemPaisa: order.itemPaisa,
    protectionFeePaisa: order.protectionFeePaisa,
    deliveryFeePaisa: order.deliveryFeePaisa,
    totalPaisa: order.totalPaisa,
    platformDiscountPaisa: order.platformDiscountPaisa,
    items: order.items.map((i) => ({
      pricePaisa: i.pricePaisa,
      consignorId: i.consignorId,
      consignorShareBps: i.consignorShareBps,
    })),
  };
}

/**
 * The only writer of order state. Each transition, in one DB transaction:
 * validates against the state machine, compare-and-swaps `state_version`
 * (two webhooks can't both win), appends `order_events`, applies ledger and
 * listing side effects, and emits an outbox event.
 */
@Injectable()
export class OrderStateService {
  constructor(
    private readonly db: PrismaClient,
    private readonly ledger: LedgerService,
    private readonly outbox: Outbox,
  ) {}

  apply(orderId: string, event: OrderEvent, actor: Actor, options: TransitionOptions = {}) {
    return this.db.$transaction((tx) => this.applyInTx(tx, orderId, event, actor, options));
  }

  async applyInTx(
    tx: TxClient,
    orderId: string,
    event: OrderEvent,
    actor: Actor,
    options: TransitionOptions = {},
  ) {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw new NotFoundException();
    const from = order.state as OrderState;
    const to = nextOrderState({ state: from, paymentMethod: order.paymentMethod }, event);
    const now = new Date();

    const data: Prisma.OrderUpdateManyMutationInput = { state: to, stateVersion: { increment: 1 } };
    if (options.courier) data.courier = options.courier;
    if (to === 'DELIVERED') {
      data.deliveredAt = now;
      data.releaseAt = new Date(now.getTime() + order.claimWindowHours * 3_600_000);
    }
    if (to === 'RELEASED' || to === 'REFUNDED' || to === 'CANCELLED') data.closedAt = now;
    if (options.reason && (to === 'CANCELLED' || to === 'REFUNDED')) data.cancelReason = options.reason;

    const { count } = await tx.order.updateMany({
      where: { id: orderId, stateVersion: order.stateVersion },
      data,
    });
    if (count !== 1) {
      throw new ConflictException({ message: 'Order changed concurrently, retry', code: 'ORDER_CHANGED' });
    }
    const updated = { ...order, state: to, courier: options.courier ?? order.courier };

    await tx.orderEvent.create({
      data: {
        orderId,
        fromState: from,
        toState: to,
        event,
        actorType: actor.type,
        actorId: actor.id ?? null,
        payload: (options.payload ??
          (options.reason ? { reason: options.reason } : {})) as Prisma.InputJsonObject,
      },
    });

    await this.effects(tx, updated, from, to, event, options);
    await this.outbox.publish(tx, ORDER_STATE_CHANGED, orderId, { orderId, from, to, event });
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  }

  private async effects(
    tx: TxClient,
    order: OrderWithItems,
    from: OrderState,
    to: OrderState,
    event: OrderEvent,
    options: TransitionOptions,
  ): Promise<void> {
    const money = orderMoney(order);
    const listingIds = order.items.map((i) => i.listingId);

    if (to === 'PAID_HELD') {
      await this.ledger.post(tx, {
        kind: 'payment_captured',
        orderId: order.id,
        idempotencyKey: `capture:${order.id}`,
        lines: paymentCaptured(money),
      });
    }

    if (to === 'DELIVERED' && order.paymentMethod === 'cod') {
      await this.ledger.post(tx, {
        kind: 'cod_collected',
        orderId: order.id,
        idempotencyKey: `cod:${order.id}`,
        lines: codCollected(money),
      });
    }

    if (to === 'RELEASED') {
      await this.ledger.post(tx, {
        kind: 'released',
        orderId: order.id,
        idempotencyKey: `release:${order.id}`,
        lines: released(money),
      });
      await this.setListings(tx, listingIds, 'sold');
      await tx.seller.update({ where: { id: order.sellerId }, data: { completedOrders: { increment: 1 } } });
      await tx.buyerProfile.upsert({
        where: { userId: order.buyerUserId },
        create: { userId: order.buyerUserId, completedOrders: 1 },
        update: { completedOrders: { increment: 1 } },
      });
    }

    if (to === 'REFUNDED') {
      const shipped = from === 'IN_TRANSIT' || from === 'DELIVERED' || from === 'DISPUTED';
      await this.ledger.post(tx, {
        kind: 'refunded',
        orderId: order.id,
        idempotencyKey: `refund:${order.id}`,
        lines: refundIssued(money, { courierUsed: shipped }),
      });
      const attempt =
        options.paymentAttemptId ??
        (
          await tx.paymentAttempt.findFirst({
            where: { referenceId: order.id, purpose: 'order', status: 'completed' },
            select: { id: true },
          })
        )?.id;
      await tx.refund.create({
        data: {
          orderId: order.id,
          paymentAttemptId: attempt ?? null,
          amountPaisa: order.totalPaisa,
          reason: options.reason ?? event,
          dueBy: new Date(Date.now() + REFUND_DUE_DAYS * 86_400_000),
        },
      });
      // Never-shipped items go straight back on sale; returned items wait for the seller.
      await this.setListings(tx, listingIds, shipped ? 'removed' : 'active');
    }

    if (to === 'CANCELLED') {
      await this.setListings(tx, listingIds, 'active');
      // A cancelled order never used its promo code: the buyer can use it again.
      await tx.promoRedemption.deleteMany({ where: { orderId: order.id } });
      if (event === 'DELIVERY_FAILED' && order.paymentMethod === 'cod') {
        const profile = await tx.buyerProfile.upsert({
          where: { userId: order.buyerUserId },
          create: { userId: order.buyerUserId, codRefusals: 1 },
          update: { codRefusals: { increment: 1 } },
        });
        if (profile.codRefusals >= MAX_COD_REFUSALS) {
          await tx.buyerProfile.update({
            where: { userId: order.buyerUserId },
            data: { codEligible: false },
          });
        }
      }
    }
  }

  private async setListings(tx: TxClient, listingIds: string[], status: 'active' | 'sold' | 'removed') {
    await tx.listing.updateMany({ where: { id: { in: listingIds }, status: 'reserved' }, data: { status } });
    for (const listingId of listingIds) {
      await this.outbox.publish(tx, status === 'sold' ? 'listing.sold' : 'listing.updated', listingId, {
        listingId,
      });
    }
  }
}
