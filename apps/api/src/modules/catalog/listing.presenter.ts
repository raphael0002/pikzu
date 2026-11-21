import { Injectable } from '@nestjs/common';
import { computeProtectionFee } from '@pikzu/contracts';
import { PrismaClient, type Prisma } from '@pikzu/db';
import { StorageService } from '../../platform/storage/storage.service.js';
import { isDeal, offerLabel, priceNow, saleActive } from './deals.js';

export type TrustBadge = 'top_seller' | 'trusted' | 'new';

/**
 * The verified tick, everywhere a seller appears: identity (KYC) verified, and a business also
 * needs its e-commerce registration number (individuals don't have one).
 */
export function isVerifiedSeller(s: {
  kycStatus: string;
  type: string;
  ecomListingNo?: string | null;
}): boolean {
  return s.kycStatus === 'verified' && (s.type === 'individual' || Boolean(s.ecomListingNo));
}

export function trustBadge(trustScore: number, completedOrders: number): TrustBadge {
  if (trustScore >= 80 && completedOrders >= 20) return 'top_seller';
  if (trustScore >= 60 && completedOrders >= 3) return 'trusted';
  return 'new';
}

export const listingCardSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  categorySlug: true,
  specs: true,
  pricePaisa: true,
  salePricePaisa: true,
  negotiable: true,
  saleEndsAt: true,
  city: true,
  status: true,
  moderationStatus: true,
  moderationReason: true,
  proofCode: true,
  images: true,
  hashtags: { select: { tag: true }, orderBy: { createdAt: 'asc' } },
  saveCount: true,
  viewCount: true,
  uniqueViewers: true,
  publishedAt: true,
  createdAt: true,
  seller: {
    select: {
      id: true,
      handle: true,
      displayName: true,
      avatarUrl: true,
      type: true,
      trustScore: true,
      completedOrders: true,
      kycStatus: true,
      ecomListingNo: true,
      isPro: true,
      userId: true,
    },
  },
  mediaAsset: {
    select: {
      status: true,
      rendition1080Key: true,
      rendition720Key: true,
      rendition480Key: true,
      renditionHevcKey: true,
      hlsKey: true,
      rendition240Key: true,
      posterKey: true,
      blurhash: true,
      durationMs: true,
    },
  },
} satisfies Prisma.ListingSelect;

type ListingCardRow = Prisma.ListingGetPayload<{ select: typeof listingCardSelect }>;

const DELIVERY_CACHE_MS = 5 * 60_000;

/** Turns listing rows into the shape every client renders (feed card, sheet, shop grid). */
@Injectable()
export class ListingPresenter {
  private deliveryFrom: { value: number; at: number } | undefined;

  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  /** Hydrates ids preserving order; silently drops ids that are no longer visible. */
  async cards(
    ids: string[],
    viewerId?: string,
    extra?: Map<string, { distanceKm?: number }>,
    where: Prisma.ListingWhereInput = { status: 'active', moderationStatus: 'approved' },
  ) {
    if (ids.length === 0) return [];
    const now = new Date();
    const [rows, saved, deliveryFromPaisa, areas, follows, offers, held] = await Promise.all([
      this.db.listing.findMany({ where: { id: { in: ids }, ...where }, select: listingCardSelect }),
      viewerId
        ? this.db.listingSave.findMany({
            where: { userId: viewerId, listingId: { in: ids } },
            select: { listingId: true },
          })
        : Promise.resolve([]),
      this.deliveryFromPaisa(),
      // Privacy: buyers see a ~1 km area (2 decimals), never the seller's exact pickup point.
      this.db.$queryRaw<{ id: string; lat: number; lng: number }[]>`
        SELECT id::text AS id, round(ST_Y(location)::numeric, 2)::float8 AS lat, round(ST_X(location)::numeric, 2)::float8 AS lng
        FROM listings WHERE id = ANY(${ids}::uuid[]) AND location IS NOT NULL`,
      viewerId
        ? this.db.$queryRaw<{ seller_id: string }[]>`
            SELECT f.seller_id::text AS seller_id FROM follows f
            JOIN listings l ON l.seller_id = f.seller_id
            WHERE f.follower_user_id = ${viewerId} AND l.id = ANY(${ids}::uuid[])`
        : Promise.resolve([]),
      // Public promo codes that may apply to these items: shop codes and Pikzu-wide ones.
      this.db.promoCode.findMany({
        where: {
          public: true,
          active: true,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      // Items this viewer is in the middle of paying for (left the wallet without finishing).
      viewerId
        ? this.db.orderItem.findMany({
            where: {
              listingId: { in: ids },
              order: {
                buyerUserId: viewerId,
                state: { in: ['CREATED', 'PAYMENT_PENDING'] },
                paymentMethod: { not: 'cod' },
              },
            },
            select: { listingId: true, orderId: true },
          })
        : Promise.resolve([]),
    ]);
    const heldOrder = new Map(held.map((h) => [h.listingId, h.orderId]));
    const usable = offers.filter((o) => o.maxUses === null || o.uses < o.maxUses);
    const followed = new Set(follows.map((f) => f.seller_id));
    const areaById = new Map(areas.map((a) => [a.id, { lat: a.lat, lng: a.lng }]));
    const byId = new Map(rows.map((r) => [r.id, r]));
    const savedIds = new Set(saved.map((s) => s.listingId));
    return ids
      .map((id) => byId.get(id))
      .filter((row): row is ListingCardRow => Boolean(row))
      .map((row) => {
        const card = this.card(row, deliveryFromPaisa);
        const cardOffers = usable
          .filter(
            (o) =>
              o.sellerId === null ||
              (o.sellerId === row.seller.id && (o.listingId === null || o.listingId === row.id)),
          )
          .slice(0, 3)
          .map((o) => ({ code: o.code, label: offerLabel(o), byPikzu: o.sellerId === null }));
        return {
          ...card,
          /** Public promo codes buyers can use on this item. */
          offers: cardOffers,
          saved: savedIds.has(row.id),
          /** Set when the viewer's own unpaid order holds this item: offer "Finish checkout". */
          ...(heldOrder.has(row.id) ? { pendingOrderId: heldOrder.get(row.id) } : {}),
          area: areaById.get(row.id) ?? null,
          // Drives the feed's follow button: hidden on your own listings and once followed.
          seller: {
            ...card.seller,
            following: followed.has(row.seller.id),
            mine: viewerId !== undefined && row.seller.userId === viewerId,
          },
          // The seller sees their sale settings and review status (to edit them).
          ...(viewerId !== undefined && row.seller.userId === viewerId
            ? {
                moderationStatus: row.moderationStatus,
                moderationReason: row.moderationReason,
                deal: {
                  salePricePaisa: row.salePricePaisa,
                  saleEndsAt: row.saleEndsAt,
                },
              }
            : {}),
          ...(extra?.get(row.id) ?? {}),
        };
      });
  }

  card(row: ListingCardRow, deliveryFromPaisa: number) {
    const sale = saleActive(row);
    const price = priceNow(row);
    const protectionFeePaisa = computeProtectionFee(price);
    const url = (key: string | null | undefined) => (key ? this.storage.publicUrl(key) : null);
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      categorySlug: row.categorySlug,
      specs: row.specs,
      city: row.city,
      status: row.status,
      /** The seller accepts offers. */
      negotiable: row.negotiable,
      proofCode: row.proofCode,
      saveCount: row.saveCount,
      /** Plays (replays count; one per viewer per 30 s; quick skips don't). */
      views: row.viewCount,
      /** Distinct people who played it (reach). */
      viewers: row.uniqueViewers,
      publishedAt: row.publishedAt,
      /** Regular price; while a sale runs [salePricePaisa] is what buyers pay. */
      pricePaisa: row.pricePaisa,
      salePricePaisa: sale ? row.salePricePaisa : null,
      saleEndsAt: sale ? row.saleEndsAt : null,
      /** A Deal: a sale ending within 3 days (featured with a countdown). */
      onDeal: isDeal(row),
      protectionFeePaisa,
      deliveryFromPaisa,
      /** Item + protection + cheapest delivery. Exact delivery is quoted at checkout. */
      totalFromPaisa: price + protectionFeePaisa + deliveryFromPaisa,
      seller: {
        id: row.seller.id,
        handle: row.seller.handle,
        displayName: row.seller.displayName,
        avatarUrl: row.seller.avatarUrl,
        type: row.seller.type,
        badge: trustBadge(row.seller.trustScore, row.seller.completedOrders),
        verified: isVerifiedSeller(row.seller),
        isPro: row.seller.isPro,
      },
      images: row.images,
      hashtags: row.hashtags.map((h) => h.tag),
      /** Card / share thumbnail: the first photo, else the clip's poster frame. */
      cover: row.images[0] ?? url(row.mediaAsset?.posterKey),
      media: row.mediaAsset && {
        status: row.mediaAsset.status,
        r1080: url(row.mediaAsset.rendition1080Key),
        r720: url(row.mediaAsset.rendition720Key),
        r480: url(row.mediaAsset.rendition480Key),
        r240: url(row.mediaAsset.rendition240Key),
        /** HEVC 720p (quality track), for phones with a hardware HEVC decoder. */
        h720: url(row.mediaAsset.renditionHevcKey),
        /** Adaptive HLS master playlist (clips of 20 s or more). */
        hls: url(row.mediaAsset.hlsKey),
        poster: url(row.mediaAsset.posterKey),
        blurhash: row.mediaAsset.blurhash,
        durationMs: row.mediaAsset.durationMs,
      },
    };
  }

  async deliveryFromPaisa(): Promise<number> {
    if (this.deliveryFrom && Date.now() - this.deliveryFrom.at < DELIVERY_CACHE_MS)
      return this.deliveryFrom.value;
    const cheapest = await this.db.courierZone.aggregate({ _min: { deliveryFeePaisa: true } });
    const value = cheapest._min.deliveryFeePaisa ?? 10_000;
    this.deliveryFrom = { value, at: Date.now() };
    return value;
  }
}
