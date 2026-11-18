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
import { PrismaClient } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Outbox } from '../../platform/outbox/outbox.js';
import { OptionalUser, Public, Roles, type AuthUser } from '../identity/decorators.js';

const link = z
  .string()
  .trim()
  .max(300)
  .regex(
    /^(#[\p{L}\p{N}_]{1,30}|category:[a-z0-9-]{1,60}|@[a-z0-9_]{3,30}|https:\/\/\S+)$/u,
    'Use #tag, category:<slug>, @handle or an https link',
  );

class BannerDto extends createZodDto(
  z.object({
    title: z.string().trim().min(2).max(80),
    imageUrl: z.url().max(400),
    linkUrl: link,
    placement: z.enum(['explore']).default('explore'),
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
    sponsor: z.string().trim().max(60).nullable().optional(),
    active: z.boolean().optional(),
    startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    sort: z.number().int().min(0).max(1000).optional(),
  }),
) {}
class PlacementQuery extends createZodDto(z.object({ placement: z.enum(['explore']).default('explore') })) {}
class BoostQueueQuery extends createZodDto(
  z.object({ status: z.enum(['pending_review', 'active', 'rejected', 'expired']).default('pending_review') }),
) {}
class RejectDto extends createZodDto(z.object({ note: z.string().trim().min(3).max(300) })) {}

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
  ) {}

  boostQueue(status: 'pending_review' | 'active' | 'rejected' | 'expired') {
    return this.db.boost.findMany({
      where: { status },
      orderBy: { createdAt: 'asc' },
      take: 100,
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

  /** Live banners for a placement; each fetch counts as one impression per banner. */
  async banners(placement: string) {
    const now = new Date();
    const rows = await this.db.banner.findMany({
      where: {
        placement,
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }],
      take: 8,
      select: { id: true, title: true, imageUrl: true, linkUrl: true, sponsor: true },
    });
    if (rows.length) {
      await this.db.banner.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { impressions: { increment: 1 } },
      });
    }
    return rows;
  }

  /** Counts one click per viewer (signed-in user, else IP) per banner per hour. */
  async click(id: string, viewerKey: string) {
    const fresh = await this.redis.set(`banner-click:${id}:${viewerKey}`, '1', 'EX', 3_600, 'NX');
    if (fresh) await this.db.banner.updateMany({ where: { id }, data: { clicks: { increment: 1 } } });
  }

  allBanners() {
    return this.db.banner.findMany({
      orderBy: [{ placement: 'asc' }, { sort: 'asc' }, { createdAt: 'desc' }],
    });
  }

  createBanner(dto: BannerDto) {
    return this.db.banner.create({
      data: {
        ...dto,
        sponsor: dto.sponsor ?? null,
        startsAt: date(dto.startsAt) ?? null,
        endsAt: date(dto.endsAt) ?? null,
      },
    });
  }

  async updateBanner(id: string, dto: BannerPatchDto) {
    const { count } = await this.db.banner.updateMany({
      where: { id },
      data: { ...dto, startsAt: date(dto.startsAt), endsAt: date(dto.endsAt) },
    });
    if (!count) throw new NotFoundException();
  }

  async deleteBanner(id: string) {
    await this.db.banner.deleteMany({ where: { id } });
  }
}

@ApiTags('ads')
@Controller()
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Public()
  @Get('banners')
  banners(@Query() q: PlacementQuery) {
    return this.ads.banners(q.placement);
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
    return this.ads.boostQueue(q.status);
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
  allBanners() {
    return this.ads.allBanners();
  }

  @Roles('admin')
  @Post('admin/banners')
  createBanner(@Body() dto: BannerDto) {
    return this.ads.createBanner(dto);
  }

  @Roles('admin')
  @Patch('admin/banners/:id')
  @HttpCode(204)
  updateBanner(@Param('id', ParseUUIDPipe) id: string, @Body() dto: BannerPatchDto) {
    return this.ads.updateBanner(id, dto);
  }

  @Roles('admin')
  @Delete('admin/banners/:id')
  @HttpCode(204)
  deleteBanner(@Param('id', ParseUUIDPipe) id: string) {
    return this.ads.deleteBanner(id);
  }
}
