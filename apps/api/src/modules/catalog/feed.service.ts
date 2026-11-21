import { ServiceUnavailableException } from '@nestjs/common';
import { UnprocessableEntityException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { rrf } from './fusion.js';
import { DEAL_WINDOW_MS } from './deals.js';
import { LearnedRanker } from './ranker.js';
import { SemanticIndex } from './semantic.js';
import { ExperimentService, FEED_EXPERIMENT, FRESHNESS_BY_ARM } from './experiments.js';
import { placeAd, rerank } from './rerank.js';
import { HashtagService } from './hashtag.service.js';
import { parseQuery } from './query-parser.js';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@pikzu/db';
import { Redis } from 'ioredis';
import { SearchService, type ListingSearchQuery } from '../../platform/search/search.service.js';
import type { AuthUser } from '../identity/decorators.js';
import type { FeedQueryDto, MapQueryDto, SearchQueryDto } from './catalog.dto.js';
import { ListingPresenter } from './listing.presenter.js';

/** Hybrid search fuses the top results of each retriever; deeper pages come from Meilisearch. */
const FUSION_DEPTH = 100;
/** pg_trgm word similarity needed to count as a match ("denm jaket" → denim jacket ≈ 0.41). */
const TRIGRAM_MIN = 0.35;
const SNAPSHOT_SIZE = 300;
const SNAPSHOT_TTL_SEC = 30 * 60;
const ANON_SNAPSHOT_TTL_SEC = 60;
const NEARBY_RADIUS_M = 25_000;

const live = Prisma.sql`l.status = 'active' AND l.moderation_status = 'approved'`;

/**
 * The public ~1 km area of a listing (coordinates rounded to 2 decimals, as the presenter shows).
 * Geo filters, ordering and distances use this, never the exact point: otherwise shrinking a map
 * box or trilaterating distances would reveal a seller's real pickup spot.
 */
const area = Prisma.sql`ST_SetSRID(ST_MakePoint(round(ST_X(l.location)::numeric, 2)::float8, round(ST_Y(l.location)::numeric, 2)::float8), 4326)`;
/** Rounding moves a point by at most ~0.0071 degrees; prefilters widen by this so the index still applies. */
const AREA_SLACK_DEG = 0.008;

/**
 * Feed ranking v1 — no ML. Score = recency decay (3 days) + Drop Boost + seller trust
 * + watch-through + saves + the viewer's category/size affinity (+ proximity).
 * The ranked id list is snapshotted in Redis so infinite scroll is stable.
 */
@Injectable()
export class FeedService {
  private readonly logger = new Logger(FeedService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
    private readonly presenter: ListingPresenter,
    private readonly search: SearchService,
    private readonly hashtags: HashtagService,
    private readonly experiments: ExperimentService,
    private readonly ranker: LearnedRanker,
    private readonly semantic: SemanticIndex,
  ) {}

  async feed(viewer: AuthUser | undefined, query: FeedQueryDto) {
    switch (query.tab) {
      case 'nearby':
        return this.nearby(viewer, query);
      case 'following':
        return this.following(viewer, query);
      default:
        return this.forYou(viewer, query);
    }
  }

  private async forYou(viewer: AuthUser | undefined, query: FeedQueryDto) {
    let snapshot: string;
    let offset = 0;
    if (query.cursor) {
      const [id, rawOffset] = query.cursor.split('.');
      if (!id || !/^[\w:-]+$/.test(id) || !rawOffset)
        throw new BadRequestException({ message: 'Bad cursor', code: 'BAD_CURSOR' });
      snapshot = id;
      offset = Number(rawOffset);
    } else {
      snapshot = await this.snapshot(viewer, query);
    }

    const key = `feed:${snapshot}`;
    const [ids, total] = await Promise.all([
      this.redis.lrange(key, offset, offset + query.limit - 1),
      this.redis.llen(key),
    ]);
    const next = offset + query.limit;
    const ad = await this.sponsored(ids, viewer?.id ?? 'anon');
    const pageIds = placeAd(ids, ad?.listingId);
    const cards = await this.presenter.cards(pageIds, viewer?.id);
    const arm = viewer ? (await this.experiments.assignments(viewer.id))[FEED_EXPERIMENT] : undefined;
    // ponytail: synchronous insert per page (~10 rows); move to a queue if feed latency suffers.
    await this.db.feedEvent.createMany({
      data: pageIds.map((listingId, i) => ({
        userId: viewer?.id ?? null,
        viewerKey: viewer?.id ?? 'anon',
        listingId,
        event: 'impression',
        position: offset + i,
        variant: arm ? `${FEED_EXPERIMENT}:${arm}` : null,
      })),
    });
    return {
      items: cards.map((c) => (c.id === ad?.listingId ? { ...c, sponsored: true } : c)),
      nextCursor: next < total ? `${snapshot}.${next}` : null,
    };
  }

  /**
   * One approved, running boost per page: the one shown least, skipping ads this viewer saw in
   * the last hour (frequency cap). Counts the impression.
   */
  private async sponsored(pageIds: string[], viewerKey: string) {
    const capKey = `adcap:${viewerKey}`;
    const seen = await this.redis.smembers(capKey);
    const ad = await this.db.boost.findFirst({
      where: {
        status: 'active',
        endsAt: { gt: new Date() },
        ...(seen.length ? { id: { notIn: seen } } : {}),
        listing: { status: 'active', moderationStatus: 'approved' },
      },
      orderBy: { impressions: 'asc' },
      select: { id: true, listingId: true },
    });
    if (!ad) return null;
    await this.redis.multi().sadd(capKey, ad.id).expire(capKey, 3_600).exec();
    await this.db.boost.update({ where: { id: ad.id }, data: { impressions: { increment: 1 } } });
    return ad;
  }

  private async snapshot(viewer: AuthUser | undefined, query: FeedQueryDto): Promise<string> {
    const near =
      query.lat !== undefined && query.lng !== undefined ? { lat: query.lat, lng: query.lng } : undefined;
    // Anonymous viewers without location share a short-lived snapshot per category.
    const anonKey = !viewer && !near ? `anon:${query.category ?? 'all'}` : undefined;
    if (anonKey && (await this.redis.exists(`feed:${anonKey}`))) return anonKey;

    // Learned ranker (trained weekly on the impression log): its predicted chance of a full
    // watch, centred and blended in. Empty until enough data exists.
    const model = await this.ranker.current();
    const learned = model
      ? Prisma.sql`(1.0 / (1.0 + exp(-(${model.bias}::float8
          + ${model.weights[0] ?? 0}::float8 * exp(-extract(epoch FROM (now() - l.published_at)) / 259200.0)
          + ${model.weights[1] ?? 0}::float8 * s.trust_score / 100.0
          + ${model.weights[2] ?? 0}::float8 * ((l.completion_count + 3)::float8 / (l.view_count + 10))
          + ${model.weights[3] ?? 0}::float8 * ln(1 + l.save_count) / 5.0
          + ${model.weights[4] ?? 0}::float8 * CASE WHEN l.boosted_until > now() THEN 1 ELSE 0 END))) - 0.5) * 0.8`
      : Prisma.sql`0`;
    // A/B: the feed experiment's arm sets how much freshness counts (control = 1).
    const freshness =
      FRESHNESS_BY_ARM[
        (viewer && (await this.experiments.assignments(viewer.id))[FEED_EXPERIMENT]) || 'control'
      ] ?? 1;
    const [categoryAffinity, sizeAffinity, tagAffinity] = viewer
      ? await Promise.all([
          this.affinity(`aff:cat:${viewer.id}`),
          this.affinity(`aff:size:${viewer.id}`),
          this.affinity(`aff:tag:${viewer.id}`),
        ])
      : ['{}', '{}', '{}'];

    // "Not interested" (7 days) and quick skips (1 day): hidden for this viewer.
    const [hiddenSellers, hiddenCategories, notInterested, skipped, seen] = viewer
      ? await Promise.all([
          this.redis.smembers(`ni:seller:${viewer.id}`),
          this.redis.smembers(`ni:cat:${viewer.id}`),
          this.redis.smembers(`ni:item:${viewer.id}`),
          this.redis.smembers(`skip:${viewer.id}`),
          this.redis.zrange(`seen:${viewer.id}`, '0', '-1'),
        ])
      : [[], [], [], [], []];
    // Only "not interested" hides an item; a quick skip just demotes it (see score below), so a
    // fast swipe through a small catalogue can never leave the feed empty.
    const hiddenItems = notInterested;
    const skippedJson = JSON.stringify(Object.fromEntries(skipped.map((id) => [id, 1])));
    // Retrieval sources beyond the catalogue scan (blueprint Phase 1): item-to-item co-saves,
    // trending in the last 24 h, and shops the viewer follows (in SQL below).
    const [coSaved, trending] = await Promise.all([viewer ? this.coSaved(viewer.id) : '{}', this.trending()]);
    const seenJson = JSON.stringify(Object.fromEntries(seen.map((id) => [id, 1])));

    const rows = await this.db.$queryRaw<
      { id: string; seller_id: string; category: string; fresh: boolean }[]
    >`
      SELECT l.id::text AS id, l.seller_id::text AS seller_id, l.category_slug AS category,
             (l.published_at > now() - interval '48 hours' AND l.view_count < 50) AS fresh
      FROM listings l JOIN sellers s ON s.id = l.seller_id
      WHERE ${live} AND s.suspended_at IS NULL
        ${query.category ? Prisma.sql`AND l.category_slug = ${query.category}` : Prisma.empty}
        ${hiddenSellers.length ? Prisma.sql`AND l.seller_id::text NOT IN (${Prisma.join(hiddenSellers)})` : Prisma.empty}
        ${hiddenCategories.length ? Prisma.sql`AND l.category_slug NOT IN (${Prisma.join(hiddenCategories)})` : Prisma.empty}
        ${hiddenItems.length ? Prisma.sql`AND l.id::text NOT IN (${Prisma.join(hiddenItems)})` : Prisma.empty}
        ${viewer ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_user_id = ${viewer.id} AND b.blocked_user_id = s.user_id)` : Prisma.empty}
      ORDER BY (
          exp(-extract(epoch FROM (now() - l.published_at)) / 259200.0)
        + CASE WHEN l.boosted_until > now() THEN 0.6 ELSE 0 END
        + s.trust_score / 100.0 * 0.3
        + ((l.completion_count + 3)::float8 / (l.view_count + 10)) * 0.4
        + LEAST(ln(1 + l.save_count) / 5.0, 0.4)
        + COALESCE((${categoryAffinity}::jsonb ->> l.category_slug)::float8, 0) * 0.5
        + COALESCE((${sizeAffinity}::jsonb ->> (l.specs ->> 'size'))::float8, 0) * 0.3
        + LEAST(COALESCE((SELECT sum((${tagAffinity}::jsonb ->> lh.tag)::float8) FROM listing_hashtags lh WHERE lh.listing_id = l.id), 0), 1) * 0.5
        + COALESCE((${coSaved}::jsonb ->> l.id::text)::float8, 0) * 0.8
        + COALESCE((${trending}::jsonb ->> l.id::text)::float8, 0) * 0.6
        - COALESCE((${seenJson}::jsonb ->> l.id::text)::float8, 0) * 1.5
        - COALESCE((${skippedJson}::jsonb ->> l.id::text)::float8, 0) * 3
        + exp(-extract(epoch FROM (now() - l.published_at)) / 259200.0) * ${freshness - 1}::float8
        + ${learned}
        ${viewer ? Prisma.sql`+ CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_user_id = ${viewer.id} AND f.seller_id = l.seller_id) THEN 0.8 ELSE 0 END` : Prisma.empty}
        ${near ? Prisma.sql`+ CASE WHEN ST_DWithin(l.location::geography, ST_SetSRID(ST_MakePoint(${near.lng}, ${near.lat}), 4326)::geography, 10000) THEN 0.3 ELSE 0 END` : Prisma.empty}
      ) DESC, l.published_at DESC, l.id
      LIMIT ${SNAPSHOT_SIZE}`;

    // Re-rank: per-seller / per-category caps and exploration slots for fresh listings.
    const ordered = rerank(
      rows.map((r) => ({ id: r.id, sellerId: r.seller_id, category: r.category, fresh: r.fresh })),
    );
    const id = anonKey ?? randomUUID();
    const key = `feed:${id}`;
    const multi = this.redis.multi().del(key);
    if (ordered.length) multi.rpush(key, ...ordered.map((r) => r.id));
    await multi.expire(key, anonKey ? ANON_SNAPSHOT_TTL_SEC : SNAPSHOT_TTL_SEC).exec();
    return id;
  }

  /**
   * "Not interested" feedback (blueprint: user control). Hides the item, its seller or its category
   * from this viewer's For You for 7 days; the next feed request already respects it.
   */
  async notInterested(
    viewer: AuthUser,
    listingId: string,
    reason: 'item' | 'seller' | 'category',
  ): Promise<void> {
    const listing = await this.db.listing.findUnique({
      where: { id: listingId },
      select: { sellerId: true, categorySlug: true },
    });
    if (!listing) throw new NotFoundException();
    const [key, value] =
      reason === 'seller'
        ? [`ni:seller:${viewer.id}`, listing.sellerId]
        : reason === 'category'
          ? [`ni:cat:${viewer.id}`, listing.categorySlug]
          : [`ni:item:${viewer.id}`, listingId];
    await this.redis
      .multi()
      .sadd(key, value)
      .expire(key, 7 * 86_400)
      .exec();
  }

  /**
   * Item-to-item: listings saved by people who saved what this viewer saved, scored 0..1 by how
   * many of them did (log-damped). ponytail: computed per snapshot; precompute into Redis when
   * listing_saves grows past a few million rows.
   */
  private async coSaved(viewerId: string): Promise<string> {
    const rows = await this.db.$queryRaw<{ id: string; c: number }[]>`
      SELECT s2.listing_id::text AS id, count(DISTINCT s2.user_id)::int AS c
      FROM listing_saves mine
      JOIN listing_saves s1 ON s1.listing_id = mine.listing_id AND s1.user_id <> ${viewerId}
      JOIN listing_saves s2 ON s2.user_id = s1.user_id AND s2.listing_id <> s1.listing_id
      WHERE mine.user_id = ${viewerId}
        AND NOT EXISTS (SELECT 1 FROM listing_saves own WHERE own.user_id = ${viewerId} AND own.listing_id = s2.listing_id)
      GROUP BY s2.listing_id
      ORDER BY c DESC
      LIMIT 200`;
    return JSON.stringify(
      Object.fromEntries(rows.map((r) => [r.id, Math.min(Math.log1p(r.c) / Math.log(11), 1)])),
    );
  }

  /** Views in the last 24 hourly buckets, normalised to 0..1 against the most-watched item. */
  private async trending(): Promise<string> {
    const hour = Math.floor(Date.now() / 3_600_000);
    const keys = Array.from({ length: 24 }, (_, i) => `trend:${hour - i}`);
    const flat = (await this.redis.zunion(keys.length, ...keys, 'WITHSCORES')) as string[];
    const scores: [string, number][] = [];
    for (let i = 0; i < flat.length; i += 2) scores.push([flat[i]!, Number(flat[i + 1])]);
    const max = Math.max(1, ...scores.map(([, v]) => v));
    return JSON.stringify(Object.fromEntries(scores.map(([id, v]) => [id, v / max])));
  }

  async deals(viewer: AuthUser | undefined) {
    const rows = await this.db.listing.findMany({
      where: {
        status: 'active',
        moderationStatus: 'approved',
        salePricePaisa: { not: null },
        saleEndsAt: { gt: new Date(), lte: new Date(Date.now() + DEAL_WINDOW_MS) },
      },
      orderBy: { saleEndsAt: 'asc' },
      take: 20,
      select: { id: true },
    });
    return {
      items: await this.presenter.cards(
        rows.map((r) => r.id),
        viewer?.id,
      ),
    };
  }

  /**
   * Boosted listings for native Sponsored tiles in web grids: the least-shown running boosts
   * (optionally in one category), never the viewer's own. The web reports viewable
   * impressions itself (POST /ads/impressions), so nothing is counted here.
   */
  async sponsoredGrid(viewer: AuthUser | undefined, limit: number, category?: string) {
    const ads = await this.db.boost.findMany({
      where: {
        status: 'active',
        endsAt: { gt: new Date() },
        listing: {
          status: 'active',
          moderationStatus: 'approved',
          ...(category ? { categorySlug: category } : {}),
          ...(viewer ? { seller: { userId: { not: viewer.id } } } : {}),
        },
      },
      orderBy: { impressions: 'asc' },
      distinct: ['listingId'],
      take: limit,
      select: { id: true, listingId: true },
    });
    const boostOf = new Map(ads.map((a) => [a.listingId, a.id]));
    const cards = await this.presenter.cards(
      ads.map((a) => a.listingId),
      viewer?.id,
    );
    return { items: cards.map((c) => ({ ...c, sponsored: true, boostId: boostOf.get(c.id) })) };
  }

  /** Photo search: items whose cover looks like the uploaded photo (CLIP image embeddings). */
  async searchByPhoto(viewer: AuthUser | undefined, base64: string) {
    if (!this.semantic.enabled) {
      throw new ServiceUnavailableException({
        message: 'Photo search is not available right now',
        code: 'PHOTO_SEARCH_OFF',
      });
    }
    const v = await this.semantic.embedImage({ base64 });
    // CLIP cosine distance: under ~0.25 is a close look-alike; keep the top matches only.
    const hits = (await this.semantic.nearestByImage(v, 40)).filter((h) => h.distance < 0.35);
    return {
      items: await this.presenter.cards(
        hits.map((h) => h.id),
        viewer?.id,
      ),
    };
  }

  /** "More like this": visually similar items to a listing's cover. */
  async similar(viewer: AuthUser | undefined, listingId: string) {
    const [row] = await this.db.$queryRaw<{ v: string | null }[]>`
      SELECT image_embedding::text AS v FROM listings WHERE id = ${listingId}::uuid`;
    if (!row?.v) return { items: [] };
    const hits = await this.semantic.nearestByImage(JSON.parse(row.v) as number[], 12, listingId);
    return {
      items: await this.presenter.cards(
        hits.map((h) => h.id),
        viewer?.id,
      ),
    };
  }

  /** Categories the viewer picked as interests (cold start); empty until they pick. */
  async interests(viewer: AuthUser) {
    const picked = await this.redis.smembers(`interests:${viewer.id}`);
    return { categories: picked };
  }

  /**
   * Cold start: each picked category starts with an affinity worth a few saves, so the first
   * feed already leans their way; real watching and saving takes over from there.
   */
  async setInterests(viewer: AuthUser, categories: string[]) {
    const known = new Set(
      (await this.db.categorySchema.findMany({ where: { isActive: true }, select: { slug: true } })).map(
        (c) => c.slug,
      ),
    );
    if (categories.some((c) => !known.has(c))) {
      throw new UnprocessableEntityException({ message: 'Unknown category', code: 'CATEGORY_NOT_FOUND' });
    }
    const tx = this.redis.multi().del(`interests:${viewer.id}`);
    if (categories.length) tx.sadd(`interests:${viewer.id}`, ...categories);
    for (const c of categories) tx.hset(`aff:cat:${viewer.id}`, c, 5);
    await tx.expire(`aff:cat:${viewer.id}`, 90 * 86_400).exec();
  }

  /** Normalises a Redis affinity hash to weights in [0, 1], as JSON for the SQL above. */
  private async affinity(key: string): Promise<string> {
    const counts = await this.redis.hgetall(key);
    const max = Math.max(1, ...Object.values(counts).map(Number));
    return JSON.stringify(Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v) / max])));
  }

  private async nearby(viewer: AuthUser | undefined, query: FeedQueryDto) {
    if (query.lat === undefined || query.lng === undefined) {
      throw new BadRequestException({ message: 'Nearby needs lat and lng', code: 'LOCATION_REQUIRED' });
    }
    const offset = query.cursor ? Number(query.cursor) || 0 : 0;
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)`;
    const rows = await this.db.$queryRaw<{ id: string; distance_km: number }[]>`
      SELECT l.id::text AS id, ST_Distance(${area}::geography, ${point}::geography) / 1000.0 AS distance_km
      FROM listings l
      WHERE ${live} AND l.location IS NOT NULL
        AND ST_DWithin(l.location::geography, ${point}::geography, ${NEARBY_RADIUS_M + 1_000})
        AND ST_DWithin(${area}::geography, ${point}::geography, ${NEARBY_RADIUS_M})
        AND NOT EXISTS (SELECT 1 FROM sellers ss WHERE ss.id = l.seller_id AND ss.suspended_at IS NOT NULL)
        ${viewer ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM blocks b JOIN sellers bs ON bs.user_id = b.blocked_user_id WHERE b.blocker_user_id = ${viewer.id} AND bs.id = l.seller_id)` : Prisma.empty}
        ${query.category ? Prisma.sql`AND l.category_slug = ${query.category}` : Prisma.empty}
      ORDER BY ST_Distance(${area}::geography, ${point}::geography), l.id
      LIMIT ${query.limit + 1} OFFSET ${offset}`;

    const page = rows.slice(0, query.limit);
    const distances = new Map(
      page.map((r) => [r.id, { distanceKm: Math.round(Number(r.distance_km) * 10) / 10 }]),
    );
    return {
      items: await this.presenter.cards(
        page.map((r) => r.id),
        viewer?.id,
        distances,
      ),
      nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
    };
  }

  /** Cards for ids, in order (used by unified search). */
  cardsFor(ids: string[], viewerId?: string) {
    return this.presenter.cards(ids, viewerId);
  }

  /**
   * Map screen: live items whose pickup area falls inside the visible box, filtered like search.
   * Returns at most [limit] pins (nearest the box centre first by default) and the total in view.
   */
  async map(viewer: AuthUser | undefined, query: MapQueryDto) {
    const box = Prisma.sql`ST_MakeEnvelope(${query.minLng}, ${query.minLat}, ${query.maxLng}, ${query.maxLat}, 4326)`;
    const center = Prisma.sql`ST_SetSRID(ST_MakePoint(${(query.minLng + query.maxLng) / 2}, ${(query.minLat + query.maxLat) / 2}), 4326)`;
    const now = Prisma.sql`CASE WHEN l.sale_price_paisa IS NOT NULL AND (l.sale_ends_at IS NULL OR l.sale_ends_at > now())
      THEN l.sale_price_paisa ELSE l.price_paisa END`;
    // Escape LIKE wildcards so a search for "50%" means the text, not a pattern.
    const q = query.q ? `%${query.q.replace(/[\\%_]/g, (c: string) => `\\${c}`)}%` : null;
    const slack = Prisma.sql`ST_Expand(${box}, ${AREA_SLACK_DEG})`;
    const where = Prisma.sql`${live} AND l.location IS NOT NULL AND l.location && ${slack} AND ${area} && ${box}
      ${query.category ? Prisma.sql`AND l.category_slug = ${query.category}` : Prisma.empty}
      ${q ? Prisma.sql`AND (l.title ILIKE ${q} OR l.description ILIKE ${q})` : Prisma.empty}
      ${query.minPrice !== undefined ? Prisma.sql`AND ${now} >= ${query.minPrice * 100}` : Prisma.empty}
      ${query.maxPrice !== undefined ? Prisma.sql`AND ${now} <= ${query.maxPrice * 100}` : Prisma.empty}
        AND NOT EXISTS (SELECT 1 FROM sellers ss WHERE ss.id = l.seller_id AND ss.suspended_at IS NOT NULL)
        ${viewer ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM blocks b JOIN sellers bs ON bs.user_id = b.blocked_user_id WHERE b.blocker_user_id = ${viewer.id} AND bs.id = l.seller_id)` : Prisma.empty}`;
    const order =
      query.sort === 'cheapest'
        ? Prisma.sql`${now} ASC, l.id`
        : query.sort === 'newest'
          ? Prisma.sql`l.published_at DESC NULLS LAST, l.id`
          : Prisma.sql`${area} <-> ${center}, l.id`;
    const [rows, [count]] = await Promise.all([
      this.db.$queryRaw<{ id: string }[]>`
        SELECT l.id::text AS id FROM listings l WHERE ${where} ORDER BY ${order} LIMIT ${query.limit}`,
      this.db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM listings l WHERE ${where}`,
    ]);
    return {
      items: await this.presenter.cards(
        rows.map((r) => r.id),
        viewer?.id,
      ),
      total: count?.n ?? 0,
    };
  }

  private async following(viewer: AuthUser | undefined, query: FeedQueryDto) {
    if (!viewer) return { items: [], nextCursor: null };
    const cursor = query.cursor ? decodeKeyset(query.cursor) : undefined;
    const rows = await this.db.listing.findMany({
      where: {
        status: 'active',
        moderationStatus: 'approved',
        seller: { followers: { some: { followerUserId: viewer.id } } },
        ...(query.category ? { categorySlug: query.category } : {}),
        ...(cursor
          ? { OR: [{ publishedAt: { lt: cursor.at } }, { publishedAt: cursor.at, id: { lt: cursor.id } }] }
          : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: { id: true, publishedAt: true },
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: await this.presenter.cards(
        page.map((r) => r.id),
        viewer.id,
      ),
      nextCursor:
        rows.length > query.limit && last?.publishedAt ? encodeKeyset(last.publishedAt, last.id) : null,
    };
  }

  /**
   * Search: understand the query first (price phrases, size, colour, condition, @shop, #tag, Nepali
   * spellings), retrieve with filters, and never dead-end — if the filters the parser inferred leave
   * nothing, retry without them and say so (`relaxed`). Explicit filters from the UI always win.
   */
  async searchListings(viewer: AuthUser | undefined, dto: SearchQueryDto) {
    const parsed = parseQuery(dto.q);
    if (parsed.intent === 'hashtag' && parsed.hashtag && !dto.category) {
      const page = await this.hashtags.listings(parsed.hashtag, viewer, dto.limit, dto.offset);
      return { items: page.items, total: page.total, relaxed: false, parsed: { intent: parsed.intent } };
    }
    const keywords = [parsed.intent === 'shop' ? parsed.handle : parsed.text, parsed.color]
      .filter(Boolean)
      .join(' ');
    const explicit: ListingSearchQuery = {
      q: keywords,
      ...(dto.category ? { categorySlug: dto.category } : {}),
      ...(dto.city ? { city: dto.city } : {}),
      ...(dto.size ? { size: dto.size } : {}),
      ...(dto.brand ? { brand: dto.brand } : {}),
      ...(dto.condition ? { condition: dto.condition } : {}),
      ...(dto.minPrice !== undefined ? { minPricePaisa: dto.minPrice } : {}),
      ...(dto.maxPrice !== undefined ? { maxPricePaisa: dto.maxPrice } : {}),
      sort: dto.sort,
      limit: dto.limit,
      offset: dto.offset,
    };
    const inferred: ListingSearchQuery = {
      ...explicit,
      ...(dto.size === undefined && parsed.size ? { size: parsed.size } : {}),
      ...(dto.condition === undefined && parsed.condition ? { condition: parsed.condition } : {}),
      ...(dto.minPrice === undefined && parsed.minPricePaisa !== undefined
        ? { minPricePaisa: parsed.minPricePaisa }
        : {}),
      ...(dto.maxPrice === undefined && parsed.maxPricePaisa !== undefined
        ? { maxPricePaisa: parsed.maxPricePaisa }
        : {}),
    };
    let result = await this.retrieve(inferred);
    let relaxed = false;
    if (result.total === 0 && JSON.stringify(inferred) !== JSON.stringify(explicit)) {
      result = await this.retrieve(explicit);
      relaxed = result.total > 0;
    }
    if (result.total > 0 && dto.q.trim() && dto.offset === 0)
      void this.rememberQuery(parsed.text || dto.q, viewer?.id);
    // Search intent shapes the feed: the category being searched gets a bump in affinity.
    const intent = dto.category ?? parsed.categoryHint;
    const tagIntent = /^#([\p{L}\p{M}\p{N}_]{1,30})$/u.exec(dto.q.trim())?.[1]?.toLowerCase();
    if (viewer && tagIntent && dto.offset === 0) {
      void this.redis
        .multi()
        .hincrby(`aff:tag:${viewer.id}`, tagIntent, 2)
        .expire(`aff:tag:${viewer.id}`, 30 * 86_400)
        .exec()
        .catch(() => undefined);
    }
    if (viewer && intent && dto.offset === 0) {
      void this.redis
        .multi()
        .hincrby(`aff:cat:${viewer.id}`, intent, 2)
        .expire(`aff:cat:${viewer.id}`, 30 * 86_400)
        .exec()
        .catch(() => undefined);
    }
    let items = await this.presenter.cards(result.ids, viewer?.id);
    // Soft category hint: within the page, items from the likely category rise (stable otherwise).
    if (parsed.categoryHint && !dto.category && (dto.sort ?? 'relevance') === 'relevance') {
      items = [
        ...items.filter((i) => i.categorySlug === parsed.categoryHint),
        ...items.filter((i) => i.categorySlug !== parsed.categoryHint),
      ];
    }
    return {
      items,
      total: result.total,
      relaxed,
      parsed: {
        intent: parsed.intent,
        minPricePaisa: parsed.minPricePaisa,
        maxPricePaisa: parsed.maxPricePaisa,
        size: parsed.size,
        color: parsed.color,
        brand: parsed.brand,
        condition: parsed.condition,
        categoryHint: parsed.categoryHint,
      },
    };
  }

  /**
   * Hybrid retrieval (blueprint: lexical + a second retriever, fused with reciprocal rank fusion).
   * Relevance searches with words merge Meilisearch (BM25-style, typo-tolerant) with Postgres
   * trigram similarity over the first 100 results; if Meilisearch is down, trigram alone serves.
   */
  private async retrieve(query: ListingSearchQuery): Promise<{ ids: string[]; total: number }> {
    const hybrid =
      query.q.trim().length > 0 && (query.sort ?? 'relevance') === 'relevance' && query.offset < FUSION_DEPTH;
    const meili = this.search
      .search(hybrid ? { ...query, limit: FUSION_DEPTH, offset: 0 } : query)
      .catch((error: Error) => {
        this.logger.warn(`Meilisearch unavailable, using PostgreSQL search: ${error.message}`);
        return null;
      });
    if (!hybrid) return (await meili) ?? this.postgresSearch(query);
    const [keyword, trigram, meaning] = await Promise.all([
      meili,
      this.postgresSearch({ ...query, limit: FUSION_DEPTH, offset: 0 }),
      // Semantic: "phone for photos" finds a Pixel even without those words (CLIP + pgvector).
      this.semantic.embedQuery(query.q).then((v) => (v ? this.semantic.nearestByText(v, FUSION_DEPTH) : [])),
    ]);
    // Semantic neighbours ignore filters: only blend them in when nothing is filtered, so a
    // chosen size, condition, brand, city, category or price is always honoured.
    const anyFilter =
      query.categorySlug ||
      query.city ||
      query.size ||
      query.brand ||
      query.condition ||
      query.minPricePaisa !== undefined ||
      query.maxPricePaisa !== undefined;
    const filtered = anyFilter ? [] : meaning;
    const fused = rrf([keyword?.ids ?? [], trigram.ids, filtered]);
    return {
      ids: fused.slice(query.offset, query.offset + query.limit),
      total: Math.max(keyword?.total ?? 0, fused.length),
    };
  }

  /** Popular queries for typeahead: a lexical set for prefix lookup plus a score per query. */
  private async rememberQuery(text: string, userId?: string): Promise<void> {
    const q = text.trim().toLowerCase().slice(0, 60);
    if (q.length < 2) return;
    const multi = this.redis.multi().zadd('search:lex', 0, q).zincrby('search:popular', 1, q);
    // The viewer's own last 20 searches, newest first, for typeahead.
    if (userId)
      multi
        .lrem(`search:mine:${userId}`, 0, q)
        .lpush(`search:mine:${userId}`, q)
        .ltrim(`search:mine:${userId}`, 0, 19)
        .expire(`search:mine:${userId}`, 90 * 86_400);
    await multi.exec().catch(() => undefined);
  }

  /**
   * Typeahead (blueprint target < 50 ms): popular past queries by prefix, matching listing titles,
   * shops by handle or name, and the category the words point to.
   */
  async suggest(raw: string, viewer?: AuthUser) {
    const q = raw.trim().toLowerCase().slice(0, 60);
    if (q.length < 1) return { recent: [], queries: [], listings: [], shops: [], categories: [] };
    const mine = viewer
      ? await this.redis.lrange(`search:mine:${viewer.id}`, 0, 19).catch(() => [] as string[])
      : [];
    const recent = mine.filter((m) => m.startsWith(q)).slice(0, 3);
    const [lex, listingHits, shops] = await Promise.all([
      this.redis.zrangebylex('search:lex', `[${q}`, `[${q}\xff`, 'LIMIT', 0, 20).catch(() => [] as string[]),
      this.retrieve({ q, limit: 5, offset: 0 }).catch(() => ({ ids: [] as string[], total: 0 })),
      this.db.seller.findMany({
        where: {
          suspendedAt: null,
          OR: [{ handle: { startsWith: q } }, { displayName: { contains: q, mode: 'insensitive' } }],
        },
        select: { handle: true, displayName: true, avatarUrl: true },
        take: 3,
      }),
    ]);
    const scores = lex.length
      ? await this.redis.zmscore('search:popular', ...lex).catch(() => lex.map(() => '0'))
      : [];
    const queries = lex
      .map((text, i) => ({ text, score: Number(scores[i] ?? 0) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.text);
    const cards = await this.presenter.cards(listingHits.ids);
    const hint = parseQuery(q).categoryHint;
    return {
      recent,
      queries: queries.filter((x) => !recent.includes(x)),
      listings: cards.map((c) => ({ id: c.id, title: c.title, pricePaisa: c.pricePaisa, cover: c.cover })),
      shops,
      categories: hint ? [hint] : [],
    };
  }

  /** Degraded-mode search on the listings tsvector (fewer filters, no typo tolerance). */
  private async postgresSearch(query: ListingSearchQuery) {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT l.id::text AS id FROM listings l
      WHERE ${live}
        ${query.q ? Prisma.sql`AND (l.search_vector @@ websearch_to_tsquery('simple', ${query.q}) OR word_similarity(${query.q}, l.title) >= ${TRIGRAM_MIN})` : Prisma.empty}
        ${query.categorySlug ? Prisma.sql`AND l.category_slug = ${query.categorySlug}` : Prisma.empty}
        ${query.city ? Prisma.sql`AND l.city = ${query.city}` : Prisma.empty}
        ${query.size ? Prisma.sql`AND l.specs->>'size' = ${query.size}` : Prisma.empty}
        ${query.brand ? Prisma.sql`AND lower(l.specs->>'brand') = lower(${query.brand})` : Prisma.empty}
        ${query.condition ? Prisma.sql`AND l.specs->>'condition' = ${query.condition}` : Prisma.empty}
        ${query.minPricePaisa !== undefined ? Prisma.sql`AND l.price_paisa >= ${query.minPricePaisa}` : Prisma.empty}
        ${query.maxPricePaisa !== undefined ? Prisma.sql`AND l.price_paisa <= ${query.maxPricePaisa}` : Prisma.empty}
      ORDER BY ${query.q ? Prisma.sql`greatest(ts_rank(l.search_vector, websearch_to_tsquery('simple', ${query.q})), word_similarity(${query.q}, l.title)) DESC,` : Prisma.empty} l.published_at DESC
      LIMIT ${query.limit} OFFSET ${query.offset}`;
    return { ids: rows.map((r) => r.id), total: rows.length };
  }
}

function encodeKeyset(at: Date, id: string): string {
  return Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
}

function decodeKeyset(cursor: string): { at: Date; id: string } {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const at = new Date(iso ?? '');
  if (!id || Number.isNaN(at.getTime()))
    throw new BadRequestException({ message: 'Bad cursor', code: 'BAD_CURSOR' });
  return { at, id };
}
