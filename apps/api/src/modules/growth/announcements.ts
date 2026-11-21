import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Ip,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { ApiTags } from '@nestjs/swagger';
import { PrismaClient, type Prisma } from '@pikzu/db';
import { Redis } from 'ioredis';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, pageQuery } from '../../platform/http/paging.js';
import { CurrentUser, OptionalUser, Public, Roles, type AuthUser } from '../identity/decorators.js';

/** Same targets as banners, plus in-app paths ("/sell"); "//host" is refused. */
const link = z
  .string()
  .trim()
  .max(300)
  .regex(
    /^(#[\p{L}\p{N}_]{1,30}|category:[a-z0-9-]{1,60}|@[a-z0-9_]{3,30}|https:\/\/\S+|\/(?!\/)\S*)$/u,
    'Use #tag, category:<slug>, @handle, /path or an https link',
  );
const kind = z.enum(['notice', 'promo', 'deal', 'celebration', 'update']);
const theme = z.enum(['accent', 'violet', 'sky', 'pink', 'green', 'dark']);
const platform = z.enum(['web', 'android']);
const frequency = z.enum(['once', 'session', 'daily', 'always']);
const autoClose = z
  .number()
  .int()
  .refine((v) => v === 0 || (v >= 3 && v <= 60), 'Use 0 (stays until closed) or 3–60 seconds');
const when = z.iso.datetime({ offset: true }).nullable();

const fields = z.object({
  kind,
  /** Optional: an image-only promo needs no title. */
  title: z
    .string()
    .trim()
    .max(80)
    .transform((t) => t || null)
    .nullable(),
  body: z.string().trim().max(280).nullable(),
  imageUrl: z.url().max(400).nullable(),
  ctaLabel: z.string().trim().min(1).max(24).nullable(),
  linkUrl: link.nullable(),
  theme,
  platforms: z.array(platform).min(1).max(2),
  startsAt: when,
  endsAt: when,
  active: z.boolean(),
  priority: z.number().int().min(0).max(1000),
  autoCloseSeconds: autoClose,
  frequency,
  dismissible: z.boolean(),
});

class AnnouncementDto extends createZodDto(
  fields.extend({
    kind: kind.default('notice'),
    title: fields.shape.title.optional(),
    body: fields.shape.body.optional(),
    imageUrl: fields.shape.imageUrl.optional(),
    ctaLabel: fields.shape.ctaLabel.optional(),
    linkUrl: fields.shape.linkUrl.optional(),
    theme: theme.default('accent'),
    platforms: fields.shape.platforms.default(['web', 'android']),
    startsAt: when.optional(),
    endsAt: when.optional(),
    active: z.boolean().default(true),
    priority: fields.shape.priority.default(0),
    autoCloseSeconds: autoClose.default(10),
    frequency: frequency.default('once'),
    dismissible: z.boolean().default(true),
  }),
) {}
class AnnouncementPatchDto extends createZodDto(fields.partial()) {}
class PlatformQuery extends createZodDto(z.object({ platform: platform.default('web') })) {}
class EventDto extends createZodDto(z.object({ type: z.enum(['view', 'click', 'dismiss']) })) {}

const status = z.enum(['live', 'scheduled', 'ended', 'inactive']);
type Status = z.infer<typeof status>;
class AdminListQuery extends createZodDto(
  pageQuery(['createdAt', 'priority', 'startsAt'] as const).extend({
    status: status.optional(),
    kind: kind.optional(),
  }),
) {}

/** What clients render; id + updatedAt is their "seen" key. */
const PUBLIC_SELECT = {
  id: true,
  kind: true,
  title: true,
  body: true,
  imageUrl: true,
  ctaLabel: true,
  linkUrl: true,
  theme: true,
  autoCloseSeconds: true,
  frequency: true,
  dismissible: true,
  updatedAt: true,
} satisfies Prisma.AnnouncementSelect;

const CACHE_MS = 15_000;
const COUNTER = {
  view: { impressions: { increment: 1 } },
  click: { clicks: { increment: 1 } },
  dismiss: { dismissals: { increment: 1 } },
} satisfies Record<string, Prisma.AnnouncementUpdateManyMutationInput>;

const date = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

/** Mutually exclusive buckets: ended wins over inactive, inactive over live/scheduled. */
function statusWhere(s: Status, now: Date): Prisma.AnnouncementWhereInput {
  const notEnded = { OR: [{ endsAt: null }, { endsAt: { gt: now } }] };
  switch (s) {
    case 'ended':
      return { endsAt: { lte: now } };
    case 'inactive':
      return { active: false, ...notEnded };
    case 'scheduled':
      return { active: true, startsAt: { gt: now } };
    case 'live':
      return { active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, notEnded] };
  }
}

/** Cross-field rules, checked against the merged row on PATCH. */
function check(a: {
  startsAt?: Date | null;
  endsAt?: Date | null;
  ctaLabel?: string | null;
  linkUrl?: string | null;
  title?: string | null;
  body?: string | null;
  imageUrl?: string | null;
}) {
  if (!a.title && !a.body && !a.imageUrl)
    throw new BadRequestException({
      message: 'Add an image, a title or some text',
      code: 'EMPTY_ANNOUNCEMENT',
    });
  if (a.startsAt && a.endsAt && a.endsAt <= a.startsAt)
    throw new BadRequestException({ message: 'End time must be after the start time', code: 'BAD_WINDOW' });
  if (a.ctaLabel && !a.linkUrl)
    throw new BadRequestException({ message: 'A button needs a link', code: 'CTA_NEEDS_LINK' });
}

/**
 * Announcements: scheduled popups (notices, promos, deals, celebrations) for web and the app,
 * shown as a floating card. Replaces the single `notice` setting, which `GET config` still serves.
 */
@Injectable()
export class AnnouncementsService {
  // ponytail: per-instance cache, other API instances catch up within 15 s of an admin write.
  private readonly cache = new Map<string, { at: number; rows: unknown[] }>();

  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
    private readonly audit: AuditService,
  ) {}

  async live(platform: 'web' | 'android') {
    const hit = this.cache.get(platform);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
    const rows = await this.db.announcement.findMany({
      where: { ...statusWhere('live', new Date()), platforms: { has: platform } },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 5,
      select: PUBLIC_SELECT,
    });
    this.cache.set(platform, { at: Date.now(), rows });
    return rows;
  }

  /** One count per viewer (signed-in user, else IP) per announcement per event type per hour. */
  async event(id: string, type: keyof typeof COUNTER, viewerKey: string) {
    const fresh = await this.redis.set(`ann-ev:${type}:${id}:${viewerKey}`, '1', 'EX', 3_600, 'NX');
    if (fresh) await this.db.announcement.updateMany({ where: { id }, data: COUNTER[type] });
  }

  async list(q: AdminListQuery) {
    const now = new Date();
    const base: Prisma.AnnouncementWhereInput = {
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.q ? { OR: [{ title: ilike(q.q) }, { body: ilike(q.q) }] } : {}),
    };
    const where = q.status ? { AND: [base, statusWhere(q.status, now)] } : base;
    const orderBy: Prisma.AnnouncementOrderByWithRelationInput[] =
      q.sort === 'priority'
        ? [{ priority: q.dir }, { createdAt: 'desc' }]
        : q.sort === 'startsAt'
          ? [{ startsAt: { sort: q.dir, nulls: 'last' } }, { createdAt: 'desc' }]
          : [{ createdAt: q.dir }];
    const count = (s?: Status) =>
      this.db.announcement.count({ where: s ? { AND: [base, statusWhere(s, now)] } : base });
    const [items, total, live, scheduled, ended, inactive, all] = await Promise.all([
      this.db.announcement.findMany({ where, orderBy, skip: q.offset, take: q.limit }),
      this.db.announcement.count({ where }),
      count('live'),
      count('scheduled'),
      count('ended'),
      count('inactive'),
      count(),
    ]);
    return { total, items, counts: { live, scheduled, ended, inactive, all } };
  }

  async create(staff: AuthUser, dto: AnnouncementDto, ip: string) {
    const data = { ...dto, startsAt: date(dto.startsAt) ?? null, endsAt: date(dto.endsAt) ?? null };
    check(data);
    const row = await this.db.announcement.create({
      data: { ...data, platforms: [...new Set(dto.platforms)], createdBy: staff.id },
    });
    await this.written(staff, 'announcement.create', row.id, { title: row.title, kind: row.kind }, ip);
    return row;
  }

  async update(staff: AuthUser, id: string, dto: AnnouncementPatchDto, ip: string) {
    const current = await this.db.announcement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException();
    const data = {
      ...dto,
      startsAt: date(dto.startsAt),
      endsAt: date(dto.endsAt),
      platforms: dto.platforms && [...new Set(dto.platforms)],
    };
    check({
      startsAt: data.startsAt === undefined ? current.startsAt : data.startsAt,
      endsAt: data.endsAt === undefined ? current.endsAt : data.endsAt,
      ctaLabel: data.ctaLabel === undefined ? current.ctaLabel : data.ctaLabel,
      linkUrl: data.linkUrl === undefined ? current.linkUrl : data.linkUrl,
      title: data.title === undefined ? current.title : data.title,
      body: data.body === undefined ? current.body : data.body,
      imageUrl: data.imageUrl === undefined ? current.imageUrl : data.imageUrl,
    });
    const row = await this.db.announcement.update({ where: { id }, data });
    await this.written(staff, 'announcement.update', id, { changed: Object.keys(dto) }, ip);
    return row;
  }

  async remove(staff: AuthUser, id: string, ip: string) {
    const row = await this.db.announcement.findUnique({ where: { id }, select: { title: true } });
    if (!row) throw new NotFoundException();
    await this.db.announcement.deleteMany({ where: { id } });
    await this.written(staff, 'announcement.delete', id, { title: row.title }, ip);
  }

  private async written(
    staff: AuthUser,
    action: string,
    id: string,
    metadata: Record<string, unknown>,
    ip: string,
  ) {
    this.cache.clear();
    await this.audit.record({
      actorUserId: staff.id,
      action,
      targetType: 'announcement',
      targetId: id,
      metadata,
      ip,
    });
  }
}

@ApiTags('announcements')
@Controller()
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Public()
  @Get('announcements')
  live(@Query() q: PlatformQuery) {
    return this.announcements.live(q.platform);
  }

  @Public()
  @Post('announcements/:id/events')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  @HttpCode(204)
  event(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EventDto,
    @Ip() ip: string,
    @OptionalUser() viewer?: AuthUser,
  ) {
    return this.announcements.event(id, dto.type, viewer?.id ?? `ip:${ip}`);
  }

  @Roles('moderator')
  @Get('admin/announcements')
  list(@Query() q: AdminListQuery) {
    return this.announcements.list(q);
  }

  @Roles('admin')
  @Post('admin/announcements')
  create(@CurrentUser() staff: AuthUser, @Body() dto: AnnouncementDto, @Ip() ip: string) {
    return this.announcements.create(staff, dto, ip);
  }

  @Roles('admin')
  @Patch('admin/announcements/:id')
  update(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnouncementPatchDto,
    @Ip() ip: string,
  ) {
    return this.announcements.update(staff, id, dto, ip);
  }

  @Roles('admin')
  @Delete('admin/announcements/:id')
  @HttpCode(204)
  remove(@CurrentUser() staff: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.announcements.remove(staff, id, ip);
  }
}
