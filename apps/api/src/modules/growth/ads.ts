import {
  Ip,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { RouteConfig } from '@nestjs/platform-fastify';
import { ApiTags } from '@nestjs/swagger';
import { BoostStatus, PrismaClient, type Prisma } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, pageQuery, paged, sortBy, tally, type PageInput } from '../../platform/http/paging.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { CurrentUser, OptionalUser, Public, Roles, type AuthUser } from '../identity/decorators.js';

const link = z
  .string()
  .trim()
  .max(300)
  .regex(
    /^(#[\p{L}\p{N}_]{1,30}|category:[a-z0-9-]{1,60}|@[a-z0-9_]{3,30}|https:\/\/\S+)$/u,
    'Use #tag, category:<slug>, @handle or an https link',
  );

/** explore: hero carousel. grid: native tiles in masonry grids. search: first-row tile when
 * relevant to the query. category: one wide banner under a category header. */
const placement = z.enum(['explore', 'grid', 'search', 'category']);

class BannerDto extends createZodDto(
  z.object({
    title: z.string().trim().min(2).max(80),
    imageUrl: z.url().max(400),
    linkUrl: link,
    placement: placement.default('explore'),
    sponsor: z.string().trim().max(60).nullable().optional(),
    active: z.boolean().default(true),
    startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    sort: z.number().int().min(0).max(1000).default(0),
  }),
) {}
class BannerPatchDto extends createZodDto(
  z.object({
    title: z.string().trim().min(2).max(80).optional(),
    imageUrl: z.url().max(400).optional(),
    linkUrl: link.optional(),
    placement: placement.optional(),
    sponsor: z.string().trim().max(60).nullable().optional(),
    active: z.boolean().optional(),
    startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    sort: z.number().int().min(0).max(1000).optional(),
  }),
) {}
class PlacementQuery extends createZodDto(
  z.object({
    placement: placement.default('explore'),
    /** search placement: the query, so only relevant banners come back. */
    q: z.string().trim().max(80).optional(),
    /** category placement: the category slug being viewed. */
    category: z.string().trim().max(60).optional(),
    /** client: the caller reports viewable impressions itself (POST /ads/impressions). */
    track: z.enum(['server', 'client']).default('server'),
  }),
) {}
class ImpressionsDto extends createZodDto(
  z.object({
    banners: z.array(z.uuid()).max(20).default([]),
    boosts: z.array(z.uuid()).max(20).default([]),
  }),
) {}
const BOOST_STATUSES = Object.values(BoostStatus);
class BoostQueueQuery extends createZodDto(
  pageQuery(['createdAt', 'amountPaisa', 'impressions'] as const).extend({
    status: z.enum([...BOOST_STATUSES, 'all']).default('pending_review'),
  }),
) {}
const BANNER_STATUSES = ['live', 'scheduled', 'ended', 'inactive'] as const;
type BannerStatus = (typeof BANNER_STATUSES)[number];
class BannerListQuery extends createZodDto(
  pageQuery(['sort', 'createdAt', 'impressions', 'clicks'] as const).extend({
    placement: placement.optional(),
    status: z.enum([...BANNER_STATUSES, 'all']).optional(),
  }),
) {}
class RejectDto extends createZodDto(z.object({ note: z.string().trim().min(3).max(300) })) {}

type BannerRow = { id: string; title: string; imageUrl: string; linkUrl: string; sponsor: string | null };

/** Relevance rules for the search and category placements (pure, unit-tested). */
export function pickBanners<T extends BannerRow>(
  rows: T[],
  q: { placement: string; q?: string; category?: string },
): T[] {
  if (q.placement === 'search') {
    const terms = (q.q ?? '')
      .toLowerCase()
      .replace(/^[#@]+/, '')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (!terms.length) return [];
    const hit = rows.find((r) => {
      const hay = `${r.title} ${r.sponsor ?? ''} ${r.linkUrl}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    });
    return hit ? [hit] : [];
  }
  if (q.placement === 'category') {
    const own = `category:${q.category ?? ''}`;
    const fits = rows.filter((r) => !r.linkUrl.startsWith('category:') || r.linkUrl === own);
    const best = fits.find((r) => r.linkUrl === own) ?? fits[0];
    return best ? [best] : [];
  }
  return rows;
}

const date = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

/**
 * Ads: paid listing boosts (sellers pay, an admin approves, the feed serves them as Sponsored)
 * and sponsor banners an admin places on Explore. Both count impressions; banners count clicks.
 */
@Injectable()
export class AdsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly redis: Redis,
    private readonly audit: AuditService,
  ) {}

  /** Oldest first by default (review queue). `q` matches the listing title or shop handle. */
  async boostQueue(
    q: PageInput<'createdAt' | 'amountPaisa' | 'impressions'> & { status: BoostStatus | 'all' },
  ) {
    const term = q.q?.trim();
    const base: Prisma.BoostWhereInput = term
      ? {
          listing: {
            OR: [
              { title: ilike(term) },
              { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
            ],
          },
        }
      : {};
    const where: Prisma.BoostWhereInput = q.status === 'all' ? base : { ...base, status: q.status };
    const [page, groups] = await Promise.all([
      paged(this.boostRows(where, q), this.db.boost.count({ where })),
      this.db.boost.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    return { ...page, counts: tally(groups, 'status', BOOST_STATUSES) };
  }

  private boostRows(
    where: Prisma.BoostWhereInput,
    q: PageInput<'createdAt' | 'amountPaisa' | 'impressions'>,
  ) {
    return this.db.boost.findMany({
      where,
      orderBy: q.sort ? [sortBy(q.sort, q.dir), { id: q.dir }] : [{ createdAt: 'asc' }, { id: 'asc' }],
      take: q.limit,
      skip: q.offset,
      select: {
        id: true,
        tier: true,
        hours: true,
        amountPaisa: true,
        status: true,
        startsAt: true,
        endsAt: true,
        impressions: true,
        reviewNote: true,
        createdAt: true,
        listing: { select: { id: true, title: true, seller: { select: { handle: true } } } },
      },
    });
  }

  /** Starts the paid boost now (or after one already running for the same listing). */
  async approve(id: string) {
    return this.db.$transaction(async (tx) => {
      const boost = await tx.boost.findUnique({ where: { id }, include: { listing: true } });
      if (!boost) throw new NotFoundException();
      if (boost.status !== 'pending_review')
        throw new ConflictException({ message: 'This ad is not waiting for review', code: 'AD_NOT_PENDING' });
      const now = new Date();
      const startsAt =
        boost.listing.boostedUntil && boost.listing.boostedUntil > now ? boost.listing.boostedUntil : now;
      const endsAt = new Date(startsAt.getTime() + boost.hours * 3_600_000);
      await tx.boost.update({ where: { id }, data: { status: 'active', startsAt, endsAt } });
      await tx.listing.update({ where: { id: boost.listingId }, data: { boostedUntil: endsAt } });
      await this.outbox.publish(tx, 'listing.updated', boost.listingId, { listingId: boost.listingId });
      return { id, status: 'active', startsAt, endsAt };
    });
  }

  // ponytail: rejecting doesn't refund automatically; finance refunds from the payments desk.
  async reject(id: string, note: string) {
    const { count } = await this.db.boost.updateMany({
      where: { id, status: 'pending_review' },
      data: { status: 'rejected', reviewNote: note },
    });
    if (!count) throw new NotFoundException();
    return { id, status: 'rejected' };
  }

  /**
   * Live banners for a placement. Search only returns banners whose title, sponsor or link
   * matches the query; category prefers banners linking to that category and never shows one
   * for another category. With track=server (Android) each fetch counts one impression.
   */
  async banners(q: PlacementQuery) {
    const now = new Date();
    const rows = await this.db.banner.findMany({
      where: {
        placement: q.placement,
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }],
      // ponytail: relevance filtered in memory over the top 50; move to SQL if banners pile up.
      take: q.placement === 'search' || q.placement === 'category' ? 50 : 8,
      select: { id: true, title: true, imageUrl: true, linkUrl: true, sponsor: true },
    });
    const picked = pickBanners(rows, q);
    if (picked.length && q.track === 'server') {
      await this.db.banner.updateMany({
        where: { id: { in: picked.map((r) => r.id) } },
        data: { impressions: { increment: 1 } },
      });
    }
    return picked;
  }

  /**
   * Viewable impressions reported by the web (50% visible for 1 s), batched. Each viewer counts
   * once per ad per hour, so refreshes and scrolling back don't inflate the numbers.
   */
  async impressions(dto: ImpressionsDto, viewerKey: string) {
    const fresh = async (kind: string, ids: string[]) => {
      const unique = [...new Set(ids)];
      if (!unique.length) return [];
      const tx = this.redis.multi();
      for (const id of unique) tx.set(`ad-imp:${kind}:${id}:${viewerKey}`, '1', 'EX', 3_600, 'NX');
      const res = (await tx.exec()) ?? [];
      return unique.filter((_, i) => res[i]?.[1] === 'OK');
    };
    const [banners, boosts] = await Promise.all([fresh('b', dto.banners), fresh('x', dto.boosts)]);
    await Promise.all([
      banners.length &&
        this.db.banner.updateMany({
          where: { id: { in: banners } },
          data: { impressions: { increment: 1 } },
        }),
      boosts.length &&
        this.db.boost.updateMany({
          where: { id: { in: boosts }, status: 'active' },
          data: { impressions: { increment: 1 } },
        }),
    ]);
  }

  /** Counts one click per viewer (signed-in user, else IP) per banner per hour. */
  async click(id: string, viewerKey: string) {
    const fresh = await this.redis.set(`banner-click:${id}:${viewerKey}`, '1', 'EX', 3_600, 'NX');
    if (fresh) await this.db.banner.updateMany({ where: { id }, data: { clicks: { increment: 1 } } });
  }

  /**
   * Every banner (admin). live = on and inside its window; scheduled = on, not started yet;
   * ended = past its end; inactive = switched off. `q` matches the title or sponsor.
   */
  async allBanners(
    q: PageInput<'sort' | 'createdAt' | 'impressions' | 'clicks'> & {
      placement?: string | undefined;
      status?: BannerStatus | 'all' | undefined;
    },
  ) {
    const now = new Date();
    const term = q.q?.trim();
    const base: Prisma.BannerWhereInput = {
      ...(q.placement ? { placement: q.placement } : {}),
      ...(term ? { OR: [{ title: ilike(term) }, { sponsor: ilike(term) }] } : {}),
    };
    const byStatus: Record<BannerStatus | 'all', Prisma.BannerWhereInput> = {
      all: {},
      live: {
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      scheduled: { active: true, startsAt: { gt: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ended: { endsAt: { lte: now } },
      inactive: { active: false, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    };
    const where: Prisma.BannerWhereInput = { AND: [base, byStatus[q.status ?? 'all']] };
    const [page, ...badges] = await Promise.all([
      paged(
        this.db.banner.findMany({
          where,
          orderBy: q.sort
            ? [sortBy(q.sort, q.dir), { id: q.dir }]
            : [{ placement: 'asc' }, { sort: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
          take: q.limit,
          skip: q.offset,
        }),
        this.db.banner.count({ where }),
      ),
      ...(['all', ...BANNER_STATUSES] as const).map((k) =>
        this.db.banner.count({ where: { AND: [base, byStatus[k]] } }),
      ),
    ]);
    const [all = 0, live = 0, scheduled = 0, ended = 0, inactive = 0] = badges as number[];
    return { ...page, counts: { all, live, scheduled, ended, inactive } };
  }

  async createBanner(staff: AuthUser, dto: BannerDto, ip?: string) {
    return this.db.$transaction(async (tx) => {
      const banner = await tx.banner.create({
        data: {
          ...dto,
          sponsor: dto.sponsor ?? null,
          startsAt: date(dto.startsAt) ?? null,
          endsAt: date(dto.endsAt) ?? null,
        },
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'banner.create',
          targetType: 'banner',
          targetId: banner.id,
          metadata: { title: banner.title, placement: banner.placement, sponsor: banner.sponsor },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      return banner;
    });
  }

  async updateBanner(staff: AuthUser, id: string, dto: BannerPatchDto, ip?: string) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.banner.updateMany({
        where: { id },
        data: { ...dto, startsAt: date(dto.startsAt), endsAt: date(dto.endsAt) },
      });
      if (!count) throw new NotFoundException();
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'banner.update',
          targetType: 'banner',
          targetId: id,
          metadata: { ...dto },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
  }

  async deleteBanner(staff: AuthUser, id: string, ip?: string) {
    await this.db.$transaction(async (tx) => {
      const gone = await tx.banner.findUnique({ where: { id }, select: { title: true, placement: true } });
      if (!gone) return;
      await tx.banner.delete({ where: { id } });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'banner.delete',
          targetType: 'banner',
          targetId: id,
          metadata: gone,
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
  }
}

@ApiTags('ads')
@Controller()
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Public()
  @Get('banners')
  banners(@Query() q: PlacementQuery) {
    return this.ads.banners(q);
  }

  @Public()
  @Post('ads/impressions')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  @HttpCode(204)
  impressions(@Body() dto: ImpressionsDto, @Ip() ip: string, @OptionalUser() viewer?: AuthUser) {
    return this.ads.impressions(dto, viewer?.id ?? `ip:${ip}`);
  }

  @Public()
  @Post('banners/:id/click')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  @HttpCode(204)
  click(@Param('id', ParseUUIDPipe) id: string, @Ip() ip: string, @OptionalUser() viewer?: AuthUser) {
    return this.ads.click(id, viewer?.id ?? `ip:${ip}`);
  }

  @Roles('moderator')
  @Get('admin/ads/boosts')
  boostQueue(@Query() q: BoostQueueQuery) {
    return this.ads.boostQueue(q);
  }

  @Roles('moderator')
  @Post('admin/ads/boosts/:id/approve')
  @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.ads.approve(id);
  }

  @Roles('moderator')
  @Post('admin/ads/boosts/:id/reject')
  @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectDto) {
    return this.ads.reject(id, dto.note);
  }

  @Roles('admin')
  @Get('admin/banners')
  allBanners(@Query() q: BannerListQuery) {
    return this.ads.allBanners(q);
  }

  @Roles('admin')
  @Post('admin/banners')
  createBanner(@CurrentUser() staff: AuthUser, @Body() dto: BannerDto, @Ip() ip: string) {
    return this.ads.createBanner(staff, dto, ip);
  }

  @Roles('admin')
  @Patch('admin/banners/:id')
  @HttpCode(204)
  updateBanner(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BannerPatchDto,
    @Ip() ip: string,
  ) {
    return this.ads.updateBanner(staff, id, dto, ip);
  }

  @Roles('admin')
  @Delete('admin/banners/:id')
  @HttpCode(204)
  deleteBanner(@CurrentUser() staff: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.ads.deleteBanner(staff, id, ip);
  }
}
