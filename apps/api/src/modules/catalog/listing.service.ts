import { SettingsService } from '../../platform/settings/settings.service.js';
import { randomUUID, randomInt } from 'node:crypto';
import { HashtagService } from './hashtag.service.js';
import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { IMEI_CHECK_THRESHOLD_PAISA, isStaff, isValidImei } from '@pikzu/contracts';
import { PrismaClient, type Prisma } from '@pikzu/db';
import { Redis } from 'ioredis';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import type { AuthUser } from '../identity/decorators.js';
import { ModerationService } from '../trust-safety/moderation.service.js';
import type { CreateListingDto, UpdateListingDto, ViewEventDto } from './catalog.dto.js';
import { CategoryService } from './category.service.js';
import { ListingPresenter } from './listing.presenter.js';
import { SellerService } from './seller.service.js';
import { saleProblem } from './deals.js';

/** 422 with a seller-facing message when the deal fields don't add up. */
function assertDeal(l: Parameters<typeof saleProblem>[0]) {
  const problem = saleProblem(l);
  if (problem) throw new UnprocessableEntityException({ message: problem, code: 'DEAL_INVALID' });
}

export const LISTING_EVENTS = {
  published: 'listing.published',
  updated: 'listing.updated',
  removed: 'listing.removed',
} as const;

/** A view shorter than this, not finished, is a skip (blueprint: "skip under 1 s"). */
const SKIP_MS = 1_000;
/** Watched items sink in the feed for three days. */
const SEEN_TTL_SEC = 3 * 86_400;

const OPEN_STATUSES = ['pending_review', 'active', 'reserved'] as const;
const AFFINITY_TTL_SEC = 90 * 24 * 3600;
/** A view counts once per viewer (user, or IP when signed out) per day. */
/**
 * Views are plays, like TikTok, Reels and Shorts (each play counts, replays too). One play per
 * viewer per 30 s, so autoplay loops and refresh spam don't inflate it; quick skips never count.
 */
const VIEW_DEDUPE_SEC = 30;

export function slugify(title: string, id: string): string {
  const base = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'item'}-${id.slice(0, 6)}`;
}

@Injectable()
export class ListingService {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
    private readonly categories: CategoryService,
    private readonly sellers: SellerService,
    private readonly moderation: ModerationService,
    private readonly presenter: ListingPresenter,
    private readonly outbox: Outbox,
    private readonly cipher: FieldCipher,
    private readonly images: CloudinaryImages,
    private readonly hashtags: HashtagService,
    private readonly settings: SettingsService,
  ) {}

  async create(user: AuthUser, dto: CreateListingDto) {
    await this.settings.assertOn('selling');
    const seller = await this.sellers.requireSeller(user);
    if (dto.images) this.images.assertOwned(dto.images, user.id, 'listing');
    const category = await this.categories.getActive(dto.categorySlug);
    this.categories.validateSpecs(category, dto.specs);

    // Photo-only listings have no clip; they still get a proof code for the buyer to match.
    const media = dto.mediaAssetId
      ? await this.db.mediaAsset.findFirst({
          where: { id: dto.mediaAssetId, ownerUserId: user.id, kind: 'listing_clip' },
          include: { listing: { select: { id: true } } },
        })
      : null;
    if (dto.mediaAssetId && !media)
      throw new NotFoundException({ message: 'Clip not found', code: 'CLIP_NOT_FOUND' });
    if (media?.status === 'rejected') {
      throw new UnprocessableEntityException({
        message: `Clip was rejected: ${media.rejectReason}`,
        code: 'CLIP_REJECTED',
      });
    }
    if (media?.listing)
      throw new ConflictException({ message: 'Clip is already used by a listing', code: 'CLIP_IN_USE' });

    const open = await this.db.listing.count({
      where: { sellerId: seller.id, status: { in: [...OPEN_STATUSES] } },
    });
    if (open >= seller.listingLimit) {
      throw new UnprocessableEntityException({
        message: `New sellers can have ${seller.listingLimit} open listings. Complete orders to unlock more.`,
        code: 'LISTING_LIMIT',
      });
    }

    const imeiRequired = category.requiresImei && dto.pricePaisa > IMEI_CHECK_THRESHOLD_PAISA;
    if (imeiRequired) {
      if (!dto.imei || !isValidImei(dto.imei)) {
        throw new BadRequestException({
          message: 'A valid 15-digit IMEI is required',
          code: 'IMEI_REQUIRED',
        });
      }
      if (seller.kycStatus !== 'verified') {
        throw new ForbiddenException({
          message: 'Verify your identity to sell items over Rs 15,000',
          code: 'KYC_REQUIRED',
        });
      }
    }

    if (dto.consignorId) {
      const consignor = await this.db.consignor.findFirst({
        where: { id: dto.consignorId, sellerId: seller.id },
      });
      if (!consignor)
        throw new NotFoundException({ message: 'Consignor not found', code: 'CONSIGNOR_NOT_FOUND' });
    }

    const verdict = this.moderation.assess({
      title: dto.title,
      description: dto.description,
      specs: dto.specs,
      seller,
      imeiRequired,
    });

    assertDeal(dto);

    const id = randomUUID();
    await this.db.$transaction(async (tx) => {
      await tx.listing.create({
        data: {
          id,
          sellerId: seller.id,
          categorySlug: category.slug,
          schemaVersion: category.version,
          title: dto.title,
          description: dto.description,
          slug: slugify(dto.title, id),
          pricePaisa: dto.pricePaisa,
          salePricePaisa: dto.salePricePaisa ?? null,
          negotiable: dto.negotiable ?? false,
          saleEndsAt: dto.saleEndsAt ? new Date(dto.saleEndsAt) : null,
          specs: dto.specs as Prisma.InputJsonObject,
          mediaAssetId: media?.id ?? null,
          proofCode: media?.proofCode ?? String(randomInt(0, 10_000)).padStart(4, '0'),
          city: dto.city,
          status: 'pending_review',
          moderationStatus: verdict.status === 'approved' ? 'approved' : verdict.status,
          imeiCheckStatus: imeiRequired ? 'pending' : 'not_required',
          imeiEnc: dto.imei ? this.cipher.encrypt(dto.imei, 'listings.imei') : null,
          consignorId: dto.consignorId ?? null,
          consignorShareBps: dto.consignorId ? (dto.consignorShareBps ?? null) : null,
          images: dto.images ?? [],
        },
      });
      if (dto.location) await this.setLocation(tx, id, dto.location);
      await this.hashtags.sync(tx, id, dto.title, dto.description, dto.hashtags);
      await this.moderation.openCase(tx, id, verdict);
    });

    await this.tryPublish(id);
    return this.detail(id, user);
  }

  /**
   * A listing goes live only when both gates are open: moderation approved AND the clip
   * is processed (and within the category's duration bounds). Called after either
   * event; the conditional update makes concurrent calls safe.
   */
  async tryPublish(listingId: string): Promise<boolean> {
    const listing = await this.db.listing.findUnique({
      where: { id: listingId },
      include: { mediaAsset: { select: { status: true, durationMs: true } } },
    });
    if (!listing || listing.status !== 'pending_review' || listing.moderationStatus !== 'approved')
      return false;
    // A clip, when there is one, must be processed and within the category's length.
    if (listing.mediaAssetId && listing.mediaAsset?.status !== 'ready') return false;

    const category = await this.categories.getVersion(listing.categorySlug, listing.schemaVersion);
    const seconds = (listing.mediaAsset?.durationMs ?? 0) / 1000;
    if (
      listing.mediaAsset &&
      category &&
      (seconds < category.minVideoSec - 0.05 || seconds > category.maxVideoSec + 0.5)
    ) {
      await this.db.listing.update({
        where: { id: listingId },
        data: {
          moderationStatus: 'rejected',
          moderationReason: `Clip must be ${category.minVideoSec}–${category.maxVideoSec} seconds`,
        },
      });
      return false;
    }

    return this.db.$transaction(async (tx) => {
      const { count } = await tx.listing.updateMany({
        where: { id: listingId, status: 'pending_review', moderationStatus: 'approved' },
        data: { status: 'active', publishedAt: new Date() },
      });
      if (count === 1) await this.outbox.publish(tx, LISTING_EVENTS.published, listingId, { listingId });
      return count === 1;
    });
  }

  /** Moderation rejected the listing or its clip: take it down. */
  async takeDown(listingId: string, reason: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.listing.updateMany({
        where: { id: listingId, status: { in: ['pending_review', 'active'] } },
        data: { status: 'removed', moderationStatus: 'rejected', moderationReason: reason },
      });
      if (count === 1) await this.outbox.publish(tx, LISTING_EVENTS.removed, listingId, { listingId });
    });
  }

  async update(user: AuthUser, listingId: string, dto: UpdateListingDto) {
    const listing = await this.owned(user, listingId);
    const freeTags = await this.hashtags.freeTags(listingId, listing.title, listing.description);
    if (dto.images) this.images.assertOwned(dto.images, user.id, 'listing');
    if (!['pending_review', 'active'].includes(listing.status)) {
      throw new ConflictException({ message: 'Listing can no longer be edited', code: 'LISTING_LOCKED' });
    }
    if (dto.specs) {
      const category = await this.categories.getVersion(listing.categorySlug, listing.schemaVersion);
      if (category) this.categories.validateSpecs(category, dto.specs);
    }

    assertDeal({
      pricePaisa: dto.pricePaisa ?? listing.pricePaisa,
      salePricePaisa: dto.salePricePaisa !== undefined ? dto.salePricePaisa : listing.salePricePaisa,
    });

    const seller = await this.db.seller.findUniqueOrThrow({ where: { id: listing.sellerId } });
    // Raising a phone's price over the IMEI threshold needs the same checks as listing it there:
    // otherwise list at Rs 14,999 and edit the price up to skip IMEI and KYC.
    if (
      dto.pricePaisa !== undefined &&
      dto.pricePaisa > IMEI_CHECK_THRESHOLD_PAISA &&
      listing.imeiCheckStatus === 'not_required'
    ) {
      const category = await this.categories.getVersion(listing.categorySlug, listing.schemaVersion);
      if (category?.requiresImei) {
        throw new BadRequestException({
          message: 'Phones over Rs 15,000 need an IMEI check. List it again with its IMEI.',
          code: 'IMEI_REQUIRED',
        });
      }
    }

    const textChanged = dto.title !== undefined || dto.description !== undefined || dto.specs !== undefined;
    const verdict = textChanged
      ? this.moderation.assess({
          title: dto.title ?? listing.title,
          description: dto.description ?? listing.description,
          specs: (dto.specs ?? listing.specs) as Record<string, unknown>,
          // An already-approved seller is not re-queued for being new; only wording is re-checked.
          seller:
            listing.moderationStatus === 'approved' ? { completedOrders: 99, kycStatus: 'verified' } : seller,
          imeiRequired: false,
        })
      : undefined;
    const reflag = verdict?.status === 'flagged';

    await this.db.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id: listingId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.pricePaisa !== undefined ? { pricePaisa: dto.pricePaisa } : {}),
          ...(dto.salePricePaisa !== undefined ? { salePricePaisa: dto.salePricePaisa } : {}),
          ...(dto.negotiable !== undefined ? { negotiable: dto.negotiable } : {}),
          ...(dto.saleEndsAt !== undefined
            ? { saleEndsAt: dto.saleEndsAt ? new Date(dto.saleEndsAt) : null }
            : {}),
          ...(dto.specs !== undefined ? { specs: dto.specs as Prisma.InputJsonObject } : {}),
          ...(dto.images !== undefined ? { images: dto.images } : {}),
          ...(reflag ? { moderationStatus: 'flagged', status: 'pending_review' } : {}),
        },
      });
      if (dto.title !== undefined || dto.description !== undefined || dto.hashtags !== undefined) {
        await this.hashtags.sync(
          tx,
          listingId,
          dto.title ?? listing.title,
          dto.description ?? listing.description,
          dto.hashtags ?? freeTags,
        );
      }
      if (reflag && verdict) await this.moderation.openCase(tx, listingId, verdict);
      await this.outbox.publish(tx, LISTING_EVENTS.updated, listingId, { listingId });
    });
    return this.detail(listingId, user);
  }

  async remove(user: AuthUser, listingId: string): Promise<void> {
    const listing = await this.owned(user, listingId);
    if (listing.status === 'reserved' || listing.status === 'sold') {
      throw new ConflictException({ message: 'Listing has an order in progress', code: 'LISTING_LOCKED' });
    }
    await this.db.$transaction(async (tx) => {
      // Archived, not erased: restorable for 30 days (see ListingArchive).
      await tx.listing.update({
        where: { id: listingId },
        data: { status: 'removed', archivedAt: new Date(), statusBeforeArchive: listing.status },
      });
      await this.outbox.publish(tx, LISTING_EVENTS.removed, listingId, { listingId });
    });
  }

  /** Public detail. Owners and staff also see listings that are not live. */
  async detail(listingId: string, viewer?: AuthUser) {
    const listing = await this.db.listing.findUnique({
      where: { id: listingId },
      select: { status: true, seller: { select: { userId: true } } },
    });
    if (!listing) throw new NotFoundException();
    const privileged = viewer && (viewer.id === listing.seller.userId || isStaff(viewer.roles));
    const isPublic = ['active', 'reserved', 'sold'].includes(listing.status);
    if (!isPublic && !privileged) throw new NotFoundException();
    const [card] = await this.presenter.cards([listingId], viewer?.id, undefined, {});
    return card!;
  }

  /** Shareable URL lookup: /@shop/item-slug. */
  async bySlug(handle: string, slug: string, viewer?: AuthUser) {
    const listing = await this.db.listing.findFirst({
      where: { slug, seller: { handle: handle.toLowerCase() } },
      select: { id: true },
    });
    if (!listing) throw new NotFoundException();
    return this.detail(listing.id, viewer);
  }

  async mine(user: AuthUser) {
    const seller = await this.sellers.requireSeller(user);
    const ids = await this.db.listing.findMany({
      where: { sellerId: seller.id, status: { not: 'removed' } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true },
    });
    return this.presenter.cards(
      ids.map((l) => l.id),
      user.id,
      undefined,
      {},
    );
  }

  async saved(user: AuthUser) {
    const saves = await this.db.listingSave.findMany({
      where: { userId: user.id, listing: { status: { in: ['active', 'reserved', 'sold'] } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { listingId: true },
    });
    return this.presenter.cards(
      saves.map((s) => s.listingId),
      user.id,
      undefined,
      {},
    );
  }

  async save(user: AuthUser, listingId: string, save: boolean): Promise<void> {
    const listing = await this.db.listing.findFirst({
      where: { id: listingId, status: { in: ['active', 'reserved', 'sold'] } },
      select: { id: true, categorySlug: true, specs: true },
    });
    if (!listing) throw new NotFoundException();
    await this.db.$transaction(async (tx) => {
      if (save) {
        const { count } = await tx.listingSave.createMany({
          data: [{ userId: user.id, listingId }],
          skipDuplicates: true,
        });
        if (count)
          await tx.listing.update({ where: { id: listingId }, data: { saveCount: { increment: 1 } } });
      } else {
        const { count } = await tx.listingSave.deleteMany({ where: { userId: user.id, listingId } });
        if (count)
          await tx.listing.update({ where: { id: listingId }, data: { saveCount: { decrement: 1 } } });
      }
    });
    if (save) await this.bumpAffinity(user.id, listingId, listing.categorySlug, listing.specs, 3);
  }

  /** Watch events feed the ranking. One counted view per viewer per listing per hour. */
  async recordView(
    listingId: string,
    viewerKey: string,
    userId: string | undefined,
    dto: ViewEventDto,
  ): Promise<void> {
    // Under a second without finishing is a skip: the item sinks to the end of this viewer's feed for a day and
    // don't count it as interest. Anything longer marks the item as seen (it sinks in later feeds).
    const skipped = !dto.completed && dto.watchedMs < SKIP_MS;
    const event = skipped ? 'skip' : dto.completed ? 'complete' : 'view';
    // One logged event of each kind per viewer and item every 10 s: repeated pings can't
    // flood the training log.
    if (await this.redis.set(`ev:${listingId}:${viewerKey}:${event}`, '1', 'EX', 10, 'NX')) {
      await this.db.feedEvent.create({
        data: { userId: userId ?? null, viewerKey, listingId, event, watchedMs: dto.watchedMs },
      });
    }
    if (userId) {
      const signals = this.redis.multi();
      if (skipped) signals.sadd(`skip:${userId}`, listingId).expire(`skip:${userId}`, 86_400);
      else
        signals
          .zadd(`seen:${userId}`, Date.now(), listingId)
          .zremrangebyrank(`seen:${userId}`, 0, -501)
          .expire(`seen:${userId}`, SEEN_TTL_SEC);
      await signals.exec();
    }
    // A skip is not a view, and must not use up the viewer's one counted view for the day.
    if (skipped) return;
    const fresh = await this.redis.set(`view:${listingId}:${viewerKey}`, '1', 'EX', VIEW_DEDUPE_SEC, 'NX');
    if (!fresh) return;
    // Trending: hourly buckets, summed over the last 24 at feed time.
    const bucket = `trend:${Math.floor(Date.now() / 3_600_000)}`;
    await this.redis
      .multi()
      .zincrby(bucket, 1, listingId)
      .expire(bucket, 26 * 3_600)
      .exec();
    // Reach: the first play by this viewer ever adds one distinct viewer.
    const firstTime = await this.db.$executeRaw`
      INSERT INTO listing_viewers (listing_id, viewer_key) VALUES (${listingId}::uuid, ${viewerKey})
      ON CONFLICT DO NOTHING`;
    if (firstTime)
      await this.db.listing.updateMany({
        where: { id: listingId },
        data: { uniqueViewers: { increment: 1 } },
      });
    const listing = await this.db.listing.updateManyAndReturn({
      where: { id: listingId, status: 'active' },
      data: { viewCount: { increment: 1 }, ...(dto.completed ? { completionCount: { increment: 1 } } : {}) },
      select: { categorySlug: true, specs: true },
    });
    if (listing[0] && userId)
      await this.bumpAffinity(
        userId,
        listingId,
        listing[0].categorySlug,
        listing[0].specs,
        dto.completed ? 2 : 1,
      );
  }

  private async bumpAffinity(
    userId: string,
    listingId: string,
    categorySlug: string,
    specs: Prisma.JsonValue,
    weight: number,
  ) {
    const size = (specs as Record<string, unknown> | null)?.size;
    const tags = await this.db.listingHashtag.findMany({ where: { listingId }, select: { tag: true } });
    const pipeline = this.redis
      .multi()
      .hincrby(`aff:cat:${userId}`, categorySlug, weight)
      .expire(`aff:cat:${userId}`, AFFINITY_TTL_SEC);
    // Hashtags the viewer watches and saves shape their feed too.
    for (const { tag } of tags) pipeline.hincrby(`aff:tag:${userId}`, tag, weight);
    if (tags.length) pipeline.expire(`aff:tag:${userId}`, AFFINITY_TTL_SEC);
    if (typeof size === 'string') {
      pipeline.hincrby(`aff:size:${userId}`, size, weight).expire(`aff:size:${userId}`, AFFINITY_TTL_SEC);
    }
    await pipeline.exec();
  }

  private async owned(user: AuthUser, listingId: string) {
    const listing = await this.db.listing.findFirst({
      where: { id: listingId, seller: { userId: user.id } },
    });
    if (!listing || listing.status === 'removed') throw new NotFoundException();
    return listing;
  }

  private async setLocation(
    tx: Prisma.TransactionClient,
    listingId: string,
    point: { lat: number; lng: number },
  ) {
    await tx.$executeRaw`UPDATE listings SET location = ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326) WHERE id = ${listingId}::uuid`;
  }
}
