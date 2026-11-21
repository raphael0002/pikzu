import { SettingsService } from '../../platform/settings/settings.service.js';
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { allocateProportionally, isCodEligible, isStaff, quoteOrder } from '@pikzu/contracts';
import { PrismaClient, type Order, type Prisma } from '@pikzu/db';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import type { AuthUser } from '../identity/decorators.js';
import { DeliveryQuoteService } from '../logistics/delivery-quote.service.js';
import { AddressService, type AddressView } from './address.service.js';
import { OrderStateService } from './order-state.service.js';
import type { CreateOrderDto, QuoteOrderDto } from './orders.dto.js';
import { priceNow, type DealFields } from '../catalog/deals.js';
import { PromoService } from './promo.service.js';

/** Unpaid prepaid orders release their listings after this. */
const PAYMENT_WINDOW_MS = 30 * 60_000;
const ADDRESS_CONTEXT = 'orders.shipping_address';

type OrderDetail = Prisma.OrderGetPayload<{
  include: {
    items: true;
    events: { orderBy: { id: 'asc' } };
    seller: { select: { id: true; handle: true; displayName: true; userId: true } };
    buyer: { select: { id: true; name: true } };
    shipment: { select: { courierRef: true; status: true } };
    dispute: { select: { id: true; status: true; deadlineAt: true } };
  };
}>;

@Injectable()
export class OrderService {
  constructor(
    private readonly db: PrismaClient,
    private readonly addresses: AddressService,
    private readonly delivery: DeliveryQuoteService,
    private readonly states: OrderStateService,
    private readonly cipher: FieldCipher,
    private readonly outbox: Outbox,
    private readonly storage: StorageService,
    private readonly promos: PromoService,
    private readonly settings: SettingsService,
  ) {}

  /** The all-in price shown before any tap. Nothing is added after confirmation. */
  async quote(buyer: AuthUser, dto: QuoteOrderDto) {
    const { listings, address, deliveryQuote } = await this.checkoutInputs(
      buyer,
      dto.listingIds,
      dto.addressId,
    );
    const priced = await this.priced(buyer, listings, dto.offerId, dto.promoCode);
    const quote = priced.quote(deliveryQuote.deliveryFeePaisa);
    const profile = await this.db.buyerProfile.findUnique({ where: { userId: buyer.id } });
    return {
      ...quote,
      courier: deliveryQuote.courier,
      courierName: deliveryQuote.courierName,
      etaDays: deliveryQuote.etaDays,
      codAvailable:
        (await this.settings.isOn('payments.cod')) &&
        deliveryQuote.codSupported &&
        listings.every((l) => l.seller.acceptsCod) &&
        isCodEligible({
          totalPaisa: quote.totalPaisa,
          categoryCodAllowed: await this.categoriesAllowCod(listings),
          buyerCodEligible: profile?.codEligible ?? true,
        }),
      deliverTo: { district: address.district, municipality: address.municipality },
    };
  }

  async create(buyer: AuthUser, idempotencyKey: string | undefined, dto: CreateOrderDto) {
    if (!idempotencyKey || !/^[\w-]{8,100}$/.test(idempotencyKey)) {
      throw new BadRequestException({
        message: 'Idempotency-Key header is required',
        code: 'IDEMPOTENCY_KEY_REQUIRED',
      });
    }
    const requestHash = createHash('sha256').update(JSON.stringify(dto)).digest('hex');
    const basisHash = checkoutBasis(dto);
    const replay = await this.db.order.findUnique({
      where: { buyerUserId_idempotencyKey: { buyerUserId: buyer.id, idempotencyKey } },
    });
    if (replay) {
      if ((replay.feeBreakdown as { requestHash?: string }).requestHash === requestHash) {
        return this.view(replay.id, buyer);
      }
      // Same screen, different choice (e.g. eSewa failed, now Khalti): resume rather than refuse.
      const resumed = await this.resumeOpenOrder(buyer, dto, basisHash);
      if (resumed) return this.view(resumed, buyer);
      throw new UnprocessableEntityException({
        message: 'Idempotency-Key reused with a different request',
        code: 'IDEMPOTENCY_MISMATCH',
      });
    }

    // The buyer's own unpaid order holds these items: resume it, or replace it if they changed
    // the address, offer, promo or chose cash on delivery. Never block them on their own order.
    const resumed = await this.resumeOpenOrder(buyer, dto, basisHash);
    if (resumed) return this.view(resumed, buyer);

    const { listings, address, deliveryQuote } = await this.checkoutInputs(
      buyer,
      dto.listingIds,
      dto.addressId,
    );
    const sellerId = listings[0]!.sellerId;
    const priced = await this.priced(buyer, listings, dto.offerId, dto.promoCode);
    const { prices } = priced;
    const quote = priced.quote(deliveryQuote.deliveryFeePaisa);

    if (dto.paymentMethod === 'cod') {
      await this.settings.assertOn('payments.cod');
      const profile = await this.db.buyerProfile.findUnique({ where: { userId: buyer.id } });
      if (!listings.every((l) => l.seller.acceptsCod)) {
        throw new UnprocessableEntityException({
          message: "This seller doesn't take cash on delivery. Pay with eSewa or Khalti instead.",
          code: 'COD_NOT_ALLOWED',
        });
      }
      const allowed =
        deliveryQuote.codSupported &&
        isCodEligible({
          totalPaisa: quote.totalPaisa,
          categoryCodAllowed: await this.categoriesAllowCod(listings),
          buyerCodEligible: profile?.codEligible ?? true,
        });
      if (!allowed) {
        throw new UnprocessableEntityException({
          message: 'Check-then-pay is available for orders under Rs 5,000 in eligible categories',
          code: 'COD_NOT_ALLOWED',
        });
      }
    }

    const categories = await this.db.categorySchema.findMany({
      where: { OR: listings.map((l) => ({ slug: l.categorySlug, version: l.schemaVersion })) },
      select: { claimWindowHours: true },
    });
    const claimWindowHours = Math.max(24, ...categories.map((c) => c.claimWindowHours));

    const orderId = await this.db
      .$transaction(async (tx) => {
        // Lock the listings so two buyers can't reserve the same item.
        const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id::text, status::text FROM listings WHERE id = ANY(${dto.listingIds}::uuid[]) FOR UPDATE`;
        if (locked.length !== dto.listingIds.length || locked.some((l) => l.status !== 'active')) {
          throw new ConflictException({
            message: 'One of these items was just sold',
            code: 'LISTING_UNAVAILABLE',
          });
        }
        await tx.listing.updateMany({ where: { id: { in: dto.listingIds } }, data: { status: 'reserved' } });
        if (dto.offerId) {
          const { count } = await tx.offer.updateMany({
            where: { id: dto.offerId, status: 'accepted' },
            data: { status: 'used' },
          });
          if (count !== 1)
            throw new ConflictException({ message: 'This offer was already used', code: 'OFFER_USED' });
        }

        const [{ n }] = await tx.$queryRaw<[{ n: bigint }]>`SELECT nextval('order_number_seq') AS n`;
        const order = await tx.order.create({
          data: {
            number: `PZ${n}`,
            buyerUserId: buyer.id,
            sellerId,
            paymentMethod: dto.paymentMethod,
            idempotencyKey,
            itemPaisa: quote.itemPaisa,
            protectionFeePaisa: quote.protectionFeePaisa,
            deliveryFeePaisa: quote.deliveryFeePaisa,
            totalPaisa: quote.totalPaisa,
            platformDiscountPaisa: priced.platformDiscountPaisa,
            promoCodeId: priced.promo?.id ?? null,
            feeBreakdown: {
              ...quote,
              promo: quote.promo
                ? {
                    code: quote.promo.code,
                    fundedBy: quote.promo.fundedBy,
                    discountPaisa: quote.promo.discountPaisa,
                  }
                : null,
              courier: deliveryQuote.courier,
              zone: deliveryQuote.zoneCode,
              requestHash,
              basisHash,
            },
            shippingAddressEnc: this.cipher.encryptJson(address, ADDRESS_CONTEXT),
            shippingDistrict: address.district,
            shippingMunicipality: address.municipality,
            courier: deliveryQuote.courier,
            claimWindowHours,
            offerId: dto.offerId ?? null,
            paymentExpiresAt: dto.paymentMethod === 'cod' ? null : new Date(Date.now() + PAYMENT_WINDOW_MS),
            items: {
              create: listings.map((l, i) => ({
                listingId: l.id,
                pricePaisa: prices[i]!,
                titleSnapshot: l.title,
                consignorId: l.consignorId,
                consignorShareBps: l.consignorShareBps,
              })),
            },
            events: {
              create: {
                fromState: 'CREATED',
                toState: 'CREATED',
                event: 'CREATE',
                actorType: 'buyer',
                actorId: buyer.id,
              },
            },
          },
        });
        if (priced.promo) await this.promos.redeem(tx, priced.promo, buyer.id, order.id);
        for (const listingId of dto.listingIds) {
          await this.outbox.publish(tx, 'listing.updated', listingId, { listingId });
        }
        await this.outbox.publish(tx, 'order.created', order.id, { orderId: order.id });
        return order.id;
      })
      .catch(async (err: unknown) => {
        // Two requests with the same key raced (the loser hits the unique key or finds the items
        // already reserved): replay the winner's order if it is the same request.
        const winner = await this.db.order.findUnique({
          where: { buyerUserId_idempotencyKey: { buyerUserId: buyer.id, idempotencyKey } },
          select: { id: true, feeBreakdown: true },
        });
        if (winner && (winner.feeBreakdown as { requestHash?: string }).requestHash === requestHash)
          return winner.id;
        throw err;
      });
    return this.view(orderId, buyer);
  }

  /**
   * Finds the buyer's open order (not yet paid) that holds any of these items. A cash-on-delivery
   * order is already placed: say so. An unpaid wallet order for exactly the same checkout is
   * resumed (switching wallet in place); anything else is cancelled so the new checkout can
   * reserve the items. A wallet that captures after the cancel is refunded automatically.
   */
  private async resumeOpenOrder(
    buyer: AuthUser,
    dto: CreateOrderDto,
    basisHash: string,
  ): Promise<string | null> {
    const open = await this.db.order.findFirst({
      where: {
        buyerUserId: buyer.id,
        state: { in: ['CREATED', 'PAYMENT_PENDING'] },
        items: { some: { listingId: { in: dto.listingIds } } },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        number: true,
        state: true,
        paymentMethod: true,
        paymentExpiresAt: true,
        feeBreakdown: true,
      },
    });
    if (!open) return null;
    const actor = { type: 'buyer' as const, id: buyer.id };
    if (open.paymentMethod === 'cod') {
      throw new ConflictException({
        message: `You already ordered this item (${open.number}). Find it in Orders.`,
        code: 'ALREADY_ORDERED',
      });
    }
    if (!open.paymentExpiresAt || open.paymentExpiresAt <= new Date()) {
      await this.states.apply(open.id, 'PAYMENT_EXPIRED', { type: 'system', id: 'checkout' });
      return null;
    }
    const sameCheckout = (open.feeBreakdown as { basisHash?: string }).basisHash === basisHash;
    if (sameCheckout && dto.paymentMethod !== 'cod') {
      // Fresh payment window: they are paying now, not when they first tapped Buy.
      await this.db.order.update({
        where: { id: open.id },
        data: {
          paymentMethod: dto.paymentMethod,
          paymentExpiresAt: new Date(Date.now() + PAYMENT_WINDOW_MS),
        },
      });
      return open.id;
    }
    await this.states.apply(open.id, 'BUYER_CANCEL', actor, { reason: 'Replaced by a new checkout' });
    return null;
  }

  async cancel(user: AuthUser, orderId: string, reason: string) {
    const order = await this.findVisible(orderId, user);
    const isSeller = order.seller.userId === user.id;
    const event = isSeller ? 'SELLER_CANCEL' : 'BUYER_CANCEL';
    if (!isSeller && order.buyerUserId !== user.id) throw new ForbiddenException();
    await this.states.apply(orderId, event, { type: isSeller ? 'seller' : 'buyer', id: user.id }, { reason });
    return this.view(orderId, user);
  }

  /** Buyer is happy before the claim window ends: release funds now. */
  async confirmReceipt(user: AuthUser, orderId: string) {
    const order = await this.findVisible(orderId, user);
    if (order.buyerUserId !== user.id) throw new ForbiddenException();
    await this.states.apply(orderId, 'RELEASE', { type: 'buyer', id: user.id });
    return this.view(orderId, user);
  }

  /**
   * Orders: real orders only. Unpaid wallet checkouts (and ones cancelled before any payment)
   * are not orders yet: they're left out here and offered as "Finish paying" (`unpaid`).
   */
  async list(user: AuthUser, role: 'buyer' | 'seller', unpaid = false) {
    let where: Prisma.OrderWhereInput;
    if (role === 'seller') {
      const seller = await this.db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (!seller) return [];
      where = { sellerId: seller.id };
    } else {
      where = { buyerUserId: user.id };
    }
    const neverPaid: Prisma.OrderWhereInput = {
      paymentMethod: { not: 'cod' },
      events: { none: { toState: 'PAID_HELD' } },
    };
    where = unpaid
      ? {
          ...where,
          ...neverPaid,
          state: { in: ['CREATED', 'PAYMENT_PENDING'] },
          // An expired hold is over even before the expiry job cancels it.
          paymentExpiresAt: { gt: new Date() },
        }
      : {
          ...where,
          NOT: { ...neverPaid, state: { in: ['CREATED', 'PAYMENT_PENDING', 'CANCELLED'] } },
        };
    const orders = await this.db.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        items: {
          select: {
            titleSnapshot: true,
            listingId: true,
            listing: { select: { images: true, mediaAsset: { select: { posterKey: true } } } },
          },
        },
        seller: { select: { handle: true } },
        buyer: { select: { name: true } },
      },
    });
    return orders.map((o) => ({
      id: o.id,
      number: o.number,
      state: o.state,
      paymentMethod: o.paymentMethod,
      totalPaisa: o.totalPaisa,
      itemPaisa: o.itemPaisa,
      itemCount: o.items.length,
      title: o.items[0]?.titleSnapshot ?? '',
      // Who the order is with: the shop for a buyer, the buyer's first name for the seller.
      counterpart: role === 'buyer' ? `@${o.seller.handle}` : (o.buyer.name.split(' ')[0] ?? 'Buyer'),
      // Same thumbnail as the item card: its first photo, else the clip's poster frame.
      poster: (() => {
        const listing = o.items[0]?.listing;
        const key = listing?.mediaAsset?.posterKey;
        return listing?.images[0] ?? (key ? this.storage.publicUrl(key) : null);
      })(),
      releaseAt: o.releaseAt,
      createdAt: o.createdAt,
    }));
  }

  async view(orderId: string, viewer: AuthUser) {
    const order = await this.findVisible(orderId, viewer);
    const isBuyer = order.buyerUserId === viewer.id;
    const address = this.cipher.decryptJson<AddressView>(order.shippingAddressEnc, ADDRESS_CONTEXT);
    const [partner, pickupRequest] = await Promise.all([
      order.courier
        ? this.db.courier.findUnique({
            where: { code: order.courier },
            select: { name: true, trackingUrl: true },
          })
        : null,
      // A manual-courier pickup the seller has asked ops to book (no shipment yet).
      order.shipment
        ? null
        : this.db.auditLog.findFirst({
            where: { action: 'shipment.pickup_requested', targetType: 'order', targetId: order.id },
            select: { at: true },
          }),
    ]);
    return {
      id: order.id,
      number: order.number,
      /** Who is looking: the app shows buyer or seller actions (e.g. which cancel). */
      viewer: isBuyer ? ('buyer' as const) : ('seller' as const),
      state: order.state,
      paymentMethod: order.paymentMethod,
      itemPaisa: order.itemPaisa,
      protectionFeePaisa: order.protectionFeePaisa,
      deliveryFeePaisa: order.deliveryFeePaisa,
      totalPaisa: order.totalPaisa,
      items: order.items.map((i) => ({
        listingId: i.listingId,
        title: i.titleSnapshot,
        pricePaisa: i.pricePaisa,
      })),
      seller: { id: order.seller.id, handle: order.seller.handle, displayName: order.seller.displayName },
      buyer: { name: isBuyer || isStaff(viewer.roles) ? order.buyer.name : order.buyer.name.split(' ')[0] },
      // Sellers see only the delivery area; the courier holds the full address.
      shippingAddress:
        isBuyer || isStaff(viewer.roles)
          ? address
          : { district: address.district, municipality: address.municipality },
      courier: order.courier,
      courierName: partner?.name ?? null,
      trackingUrl:
        partner?.trackingUrl && order.shipment?.courierRef
          ? partner.trackingUrl.replace('{ref}', encodeURIComponent(order.shipment.courierRef))
          : null,
      pickupRequestedAt: pickupRequest?.at ?? null,
      shipment: order.shipment,
      dispute: order.dispute,
      claimWindowHours: order.claimWindowHours,
      paymentExpiresAt: order.paymentExpiresAt,
      deliveredAt: order.deliveredAt,
      releaseAt: order.releaseAt,
      cancelReason: order.cancelReason,
      createdAt: order.createdAt,
      timeline: order.events.map((e) => ({ to: e.toState, event: e.event, actor: e.actorType, at: e.at })),
    };
  }

  private async findVisible(orderId: string, viewer: AuthUser): Promise<OrderDetail> {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        events: { orderBy: { id: 'asc' } },
        seller: { select: { id: true, handle: true, displayName: true, userId: true } },
        buyer: { select: { id: true, name: true } },
        shipment: { select: { courierRef: true, status: true } },
        dispute: { select: { id: true, status: true, deadlineAt: true } },
      },
    });
    const allowed =
      order &&
      (order.buyerUserId === viewer.id || order.seller.userId === viewer.id || isStaff(viewer.roles));
    if (!allowed) throw new NotFoundException();
    return order;
  }

  /**
   * Item prices (sale, offer) with any promo code applied, and the all-in quote. Offers and
   * promos don't stack. Platform codes come off the total; shop codes off the shop's items.
   */
  private async priced(
    buyer: AuthUser,
    listings: (DealFields & { id: string; sellerId: string })[],
    offerId: string | undefined,
    promoCode: string | undefined,
  ) {
    const base = await this.itemPrices(buyer, listings, offerId);
    if (promoCode?.trim()) await this.settings.assertOn('promos');
    if (offerId && promoCode?.trim()) {
      throw new UnprocessableEntityException({
        message: "Promo codes can't be combined with an offer",
        code: 'PROMO_WITH_OFFER',
      });
    }
    const applied = await this.promos.apply(
      buyer,
      listings[0]!.sellerId,
      listings.map((l, i) => ({ listingId: l.id, pricePaisa: base[i]! })),
      promoCode,
    );
    return {
      prices: applied.prices,
      promo: applied.promo,
      platformDiscountPaisa: applied.platformDiscountPaisa,
      quote: (deliveryPaisa: number) => {
        const q = quoteOrder({ itemPaisa: applied.prices.reduce((sum, p) => sum + p, 0), deliveryPaisa });
        return {
          ...q,
          discountPaisa: applied.platformDiscountPaisa,
          totalPaisa: q.totalPaisa - applied.platformDiscountPaisa,
          promo: applied.promo,
        };
      },
    };
  }

  /**
   * Per-item prices: today's price (sale price while a sale runs) with the promo code taken off
   * the items it belongs to, or an accepted offer split across the bundle (largest remainder, so
   * item prices always sum to the agreed amount; offers and promos don't stack).
   */
  private async itemPrices(
    buyer: AuthUser,
    listings: (DealFields & { id: string })[],
    offerId: string | undefined,
  ): Promise<number[]> {
    if (!offerId) return listings.map((l) => priceNow(l));
    const offer = await this.db.offer.findFirst({
      where: {
        id: offerId,
        status: 'accepted',
        expiresAt: { gt: new Date() },
        conversation: { buyerUserId: buyer.id },
      },
    });
    const sameItems =
      offer &&
      offer.listingIds.length === listings.length &&
      listings.every((l) => offer.listingIds.includes(l.id));
    if (!offer || !sameItems) {
      throw new UnprocessableEntityException({
        message: 'This offer is not valid for these items',
        code: 'OFFER_INVALID',
      });
    }
    return allocateProportionally(
      offer.amountPaisa,
      listings.map((l) => l.pricePaisa),
    );
  }

  private async checkoutInputs(buyer: AuthUser, listingIds: string[], addressId: string) {
    const listings = await this.db.listing.findMany({
      where: { id: { in: listingIds } },
      include: { seller: { select: { userId: true, suspendedAt: true, acceptsCod: true } } },
    });
    if (listings.length !== listingIds.length)
      throw new NotFoundException({ message: 'Listing not found', code: 'LISTING_NOT_FOUND' });
    // Items held by this buyer's own unpaid order still count as available to them.
    const heldByMe = new Set(
      (
        await this.db.orderItem.findMany({
          where: {
            listingId: { in: listingIds },
            order: {
              buyerUserId: buyer.id,
              state: { in: ['CREATED', 'PAYMENT_PENDING'] },
              paymentMethod: { not: 'cod' },
            },
          },
          select: { listingId: true },
        })
      ).map((i) => i.listingId),
    );
    if (
      listings.some(
        (l) =>
          !(l.status === 'active' || (l.status === 'reserved' && heldByMe.has(l.id))) ||
          l.moderationStatus !== 'approved' ||
          l.seller.suspendedAt,
      )
    ) {
      throw new ConflictException({
        message: 'One of these items is no longer available',
        code: 'LISTING_UNAVAILABLE',
      });
    }
    if (new Set(listings.map((l) => l.sellerId)).size > 1) {
      throw new UnprocessableEntityException({
        message: 'Bundles must come from one shop',
        code: 'MIXED_SELLERS',
      });
    }
    if (listings[0]!.seller.userId === buyer.id) {
      throw new UnprocessableEntityException({
        message: "You can't buy your own listing",
        code: 'OWN_LISTING',
      });
    }
    const blocked = await this.db.block.findFirst({
      where: {
        OR: [
          { blockerUserId: listings[0]!.seller.userId, blockedUserId: buyer.id },
          { blockerUserId: buyer.id, blockedUserId: listings[0]!.seller.userId },
        ],
      },
    });
    if (blocked) throw new ForbiddenException({ message: 'You cannot buy from this shop', code: 'BLOCKED' });

    const address = await this.addresses.owned(buyer, addressId);
    const deliveryQuote = await this.delivery.quote(address.district, address.municipality);
    return { listings, address, deliveryQuote };
  }

  private async categoriesAllowCod(
    listings: { categorySlug: string; schemaVersion: number }[],
  ): Promise<boolean> {
    const categories = await this.db.categorySchema.findMany({
      where: { OR: listings.map((l) => ({ slug: l.categorySlug, version: l.schemaVersion })) },
      select: { codAllowed: true },
    });
    return categories.length > 0 && categories.every((c) => c.codAllowed);
  }
}

export type OrderRow = Order;

/** What makes two checkouts "the same" apart from the payment method. */
export function checkoutBasis(
  dto: Pick<CreateOrderDto, 'listingIds' | 'addressId' | 'offerId' | 'promoCode'>,
) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        [...dto.listingIds].sort(),
        dto.addressId,
        dto.offerId ?? null,
        dto.promoCode?.trim().toUpperCase() || null,
      ]),
    )
    .digest('hex');
}
