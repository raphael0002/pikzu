import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Ip,
  Module,
  NotFoundException,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { STAFF_ROLES, USER_ROLES, parseRoles } from '@pikzu/contracts';
import { ListingStatus, PrismaClient, type Prisma } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, pageQuery, paged, sortBy, statusOrAll, tally } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { MAX_CLIP_SEC } from '../media/video-rules.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ListingService } from '../catalog/listing.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminOpsController, AdminOpsService } from './operations.js';

const isoDate = z.iso.date();
/** YYYY-MM-DD as a Nepal-time (UTC+05:45) day: its start, or the start of the next day. */
const nptDay = (d: string, next = false) =>
  new Date(new Date(`${d}T00:00:00+05:45`).getTime() + (next ? 86_400_000 : 0));

class AuditQuery extends createZodDto(
  pageQuery(['at'] as const).extend({
    targetType: z.string().max(40).optional(),
    targetId: z.string().max(80).optional(),
    action: z.string().max(60).optional(),
    actorId: z.string().max(64).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  }),
) {}
const USER_ROLE_FILTERS = ['user', 'staff', 'admin', 'moderator', 'support', 'finance'] as const;
class UserSearchQuery extends createZodDto(
  pageQuery(['createdAt', 'name', 'email'] as const).extend({
    role: z.enum(USER_ROLE_FILTERS).optional(),
    banned: z.enum(['true', 'false']).optional(),
  }),
) {}
class SetRolesDto extends createZodDto(z.object({ roles: z.array(z.enum(USER_ROLES)).min(1).max(5) })) {}

class CategoryDto extends createZodDto(
  z.object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .min(3)
      .max(60),
    nameEn: z.string().trim().min(2).max(60),
    types: z.array(z.string().trim().min(1).max(40)).min(1).max(40),
    fields: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z][A-Za-z0-9]{1,30}$/),
          label: z.string().trim().min(1).max(40),
          kind: z.enum(['text', 'number', 'choice']),
          options: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
        }),
      )
      .max(12)
      .default([]),
    codAllowed: z.boolean().default(true),
    claimWindowHours: z.number().int().min(24).max(168).default(48),
  }),
) {}
const LISTING_STATUSES = Object.values(ListingStatus);
class ListingSearchQuery extends createZodDto(
  pageQuery(['createdAt', 'pricePaisa', 'viewCount'] as const).extend({
    status: statusOrAll(LISTING_STATUSES),
  }),
) {}
class TakeDownDto extends createZodDto(z.object({ reason: z.string().trim().min(3).max(300) })) {}
class CategoryStateDto extends createZodDto(z.object({ isActive: z.boolean() })) {}

@Injectable()
export class AdminService {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditService,
    private readonly listingsService: ListingService,
  ) {}

  /** Queue sizes and SLA breaches: moderation 2 h target, disputes/grievances 15 days, refunds 7 days. */
  async overview(staff: AuthUser) {
    const now = new Date();
    // Midnight Nepal time (UTC+05:45) for "today".
    const nepalNow = new Date(now.getTime() + 345 * 60_000);
    const startOfDay = new Date(
      Date.UTC(nepalNow.getUTCFullYear(), nepalNow.getUTCMonth(), nepalNow.getUTCDate()) - 345 * 60_000,
    );
    const open = { in: ['pending', 'flagged'] as ('pending' | 'flagged')[] };
    const openDisputes = { in: ['open', 'under_review'] as ('open' | 'under_review')[] };
    const openRefunds = {
      in: ['pending', 'processing', 'failed'] as ('pending' | 'processing' | 'failed')[],
    };

    const [
      moderation,
      moderationLate,
      disputes,
      disputesLate,
      kyc,
      reports,
      refunds,
      refundsLate,
      payouts,
      grievances,
      grievancesLate,
      today,
      ads,
      users,
      sellers,
      liveListings,
      views,
      month,
      activeAds,
    ] = await Promise.all([
      this.db.moderationCase.count({ where: { status: open } }),
      this.db.moderationCase.count({
        where: { status: open, createdAt: { lt: new Date(now.getTime() - 2 * 3_600_000) } },
      }),
      this.db.dispute.count({ where: { status: openDisputes } }),
      this.db.dispute.count({ where: { status: openDisputes, deadlineAt: { lt: now } } }),
      this.db.kycSubmission.count({ where: { status: 'pending' } }),
      this.db.report.count({ where: { status: 'open' } }),
      this.db.refund.count({ where: { status: openRefunds } }),
      this.db.refund.count({ where: { status: openRefunds, dueBy: { lt: now } } }),
      this.db.payout.count({ where: { status: { in: ['pending', 'processing'] } } }),
      this.db.grievance.count({ where: { status: 'open' } }),
      this.db.grievance.count({ where: { status: 'open', dueAt: { lt: now } } }),
      this.db.order.aggregate({
        where: { createdAt: { gte: startOfDay }, state: { not: 'CANCELLED' } },
        _count: true,
        _sum: { totalPaisa: true },
      }),
      this.db.boost.count({ where: { status: 'pending_review' } }),
      this.db.user.count(),
      this.db.seller.count(),
      this.db.listing.count({ where: { status: 'active', moderationStatus: 'approved' } }),
      this.db.listing.aggregate({ _sum: { viewCount: true } }),
      // GMV: orders that were paid (or COD) and not cancelled/refunded, last 30 days.
      this.db.order.aggregate({
        where: {
          createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) },
          state: { notIn: ['CREATED', 'PAYMENT_PENDING', 'CANCELLED', 'REFUNDED'] },
        },
        _count: true,
        _sum: { totalPaisa: true },
      }),
      this.db.boost.count({ where: { status: 'active', endsAt: { gt: now } } }),
    ]);
    // Help desk: open tickets whose last word is the customer's (waiting on staff).
    const tickets = await this.db.supportTicket.count({ where: { status: 'open', lastFrom: 'user' } });
    return {
      queues: { moderation, disputes, kyc, reports, refunds, payouts, grievances, ads, tickets },
      overdue: {
        moderation: moderationLate,
        disputes: disputesLate,
        refunds: refundsLate,
        grievances: grievancesLate,
      },
      today: { orders: today._count, gmvPaisa: today._sum.totalPaisa ?? 0 },
      totals: {
        users,
        sellers,
        liveListings,
        views: views._sum.viewCount ?? 0,
        orders30d: month._count,
        gmv30dPaisa: month._sum.totalPaisa ?? 0,
        activeAds,
      },
      roles: staff.roles,
    };
  }

  /** Listings by title or shop handle (any status), newest first. */
  async listings(q: ListingSearchQuery) {
    const term = q.q?.trim();
    const base: Prisma.ListingWhereInput = term
      ? {
          OR: [
            { title: ilike(term) },
            { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
          ],
        }
      : {};
    const where: Prisma.ListingWhereInput =
      q.status && q.status !== 'all' ? { ...base, status: q.status } : base;
    const [page, groups] = await Promise.all([
      paged(
        this.db.listing.findMany({
          where,
          orderBy: [sortBy(q.sort ?? 'createdAt', q.dir), { id: q.dir }],
          take: q.limit,
          skip: q.offset,
          select: {
            id: true,
            title: true,
            status: true,
            moderationStatus: true,
            pricePaisa: true,
            viewCount: true,
            createdAt: true,
            images: true,
            seller: { select: { handle: true } },
          },
        }),
        this.db.listing.count({ where }),
      ),
      this.db.listing.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    return { ...page, counts: tally(groups, 'status', LISTING_STATUSES) };
  }

  async takeDown(staff: AuthUser, id: string, reason: string, ip: string) {
    await this.listingsService.takeDown(id, reason);
    await this.audit.record({
      actorUserId: staff.id,
      action: 'listing.take_down',
      targetType: 'listing',
      targetId: id,
      metadata: { reason },
      ip,
    });
  }

  /** Tags by how many listings (any status) use them. */
  hashtags() {
    return this.db.$queryRaw<{ tag: string; count: number }[]>`
      SELECT tag, count(*)::int AS count FROM listing_hashtags GROUP BY tag ORDER BY count(*) DESC, tag LIMIT 200`;
  }

  /** Removes a spammy or abusive tag from every listing. */
  async removeHashtag(staff: AuthUser, tag: string, ip: string) {
    const { count } = await this.db.listingHashtag.deleteMany({ where: { tag: tag.toLowerCase() } });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'hashtag.remove',
      targetType: 'hashtag',
      targetId: tag,
      metadata: { listings: count },
      ip,
    });
  }

  /** Every category's latest version (active or not) with how many live listings use it. */
  async categories() {
    const rows = await this.db.categorySchema.findMany({ orderBy: [{ slug: 'asc' }, { version: 'desc' }] });
    const latest = rows.filter((row, i) => i === 0 || rows[i - 1]!.slug !== row.slug);
    const counts = await this.db.listing.groupBy({
      by: ['categorySlug'],
      where: { status: 'active' },
      _count: true,
    });
    const bySlug = new Map(counts.map((c) => [c.categorySlug, c._count]));
    return latest.map((c) => ({
      slug: c.slug,
      version: c.version,
      nameEn: c.nameEn,
      isActive: c.isActive,
      codAllowed: c.codAllowed,
      claimWindowHours: c.claimWindowHours,
      listings: bySlug.get(c.slug) ?? 0,
    }));
  }

  /**
   * A new category (or a new version of one): item types, brand, condition, colour, any extra
   * fields, flaws. The app builds its sell form from this, so it shows up there at once.
   */
  async createCategory(admin: AuthUser, dto: CategoryDto, ip: string) {
    const prev = await this.db.categorySchema.findFirst({
      where: { slug: dto.slug },
      orderBy: { version: 'desc' },
    });
    const extra = Object.fromEntries(
      dto.fields.map((f) => [
        f.key,
        f.kind === 'number'
          ? { type: 'number', title: f.label, minimum: 0 }
          : f.kind === 'choice'
            ? { type: 'string', title: f.label, enum: f.options }
            : { type: 'string', title: f.label, maxLength: 80 },
      ]),
    );
    const created = await this.db.categorySchema.create({
      data: {
        slug: dto.slug,
        version: (prev?.version ?? 0) + 1,
        nameEn: dto.nameEn,
        nameNe: dto.nameEn,
        jsonSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['itemType', 'condition'],
          properties: {
            itemType: { type: 'string', title: 'Type', enum: dto.types },
            brand: { type: 'string', title: 'Brand', maxLength: 60 },
            color: { type: 'string', title: 'Colour', maxLength: 40 },
            condition: {
              type: 'string',
              enum: ['new', 'new_with_tags', 'like_new', 'good', 'fair'],
              title: 'Condition',
            },
            ...extra,
            flaws: { type: 'string', title: 'Flaws', maxLength: 300 },
          },
        },
        uiSchema: {
          order: ['itemType', 'brand', 'condition', 'color', ...dto.fields.map((f) => f.key), 'flaws'],
          widgets: { flaws: 'textarea' },
          filters: ['itemType', 'brand', 'condition'],
        },
        videoPrompts: [{ en: 'Show the item from every side, close up on any wear', ne: '' }],
        minVideoSec: 8,
        maxVideoSec: MAX_CLIP_SEC,
        requiresImei: false,
        codAllowed: dto.codAllowed,
        claimWindowHours: dto.claimWindowHours,
        isActive: true,
      },
    });
    await this.audit.record({
      actorUserId: admin.id,
      action: 'category.create',
      targetType: 'category',
      targetId: created.id,
      metadata: { slug: dto.slug, version: created.version },
      ip,
    });
    return { slug: created.slug, version: created.version };
  }

  async setCategoryActive(slug: string, isActive: boolean) {
    const latest = await this.db.categorySchema.findFirst({ where: { slug }, orderBy: { version: 'desc' } });
    if (!latest) throw new NotFoundException();
    await this.db.categorySchema.update({ where: { id: latest.id }, data: { isActive } });
  }

  async auditLog(query: AuditQuery) {
    const term = query.q?.trim();
    // Actor name/email matches resolve to ids first (audit_log has no FK to users).
    const actorMatches = term
      ? await this.db.user.findMany({
          where: { OR: [{ email: ilike(term) }, { name: ilike(term) }] },
          select: { id: true },
          take: 50,
        })
      : [];
    const where: Prisma.AuditLogWhereInput = {
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.actorId ? { actorUserId: query.actorId } : {}),
      ...(query.from || query.to
        ? {
            at: {
              ...(query.from ? { gte: nptDay(query.from) } : {}),
              ...(query.to ? { lt: nptDay(query.to, true) } : {}),
            },
          }
        : {}),
      ...(term
        ? {
            OR: [
              { action: ilike(term) },
              { targetType: ilike(term) },
              { targetId: ilike(term) },
              ...(actorMatches.length ? [{ actorUserId: { in: actorMatches.map((a) => a.id) } }] : []),
            ],
          }
        : {}),
    };
    const { total, items: rows } = await paged(
      this.db.auditLog.findMany({ where, orderBy: { id: query.dir }, take: query.limit, skip: query.offset }),
      this.db.auditLog.count({ where }),
    );
    const actorIds = rows.map((r) => r.actorUserId).filter((id): id is string => Boolean(id));
    const actors = await this.db.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true, name: true },
    });
    const byId = new Map(actors.map((a) => [a.id, a]));
    return {
      total,
      items: rows.map((r) => ({
        id: Number(r.id),
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        metadata: r.metadata,
        ip: r.ip,
        at: r.at,
        actor: r.actorUserId ? (byId.get(r.actorUserId) ?? { id: r.actorUserId }) : null,
      })),
    };
  }

  async searchUsers(q: UserSearchQuery) {
    const term = q.q?.trim();
    const isStaffRole: Prisma.UserWhereInput = { OR: STAFF_ROLES.map((r) => ({ role: { contains: r } })) };
    const where: Prisma.UserWhereInput = {
      ...(term ? { OR: [{ email: ilike(term) }, { name: ilike(term) }] } : {}),
      ...(q.banned ? { banned: q.banned === 'true' } : {}),
      ...(q.role === 'user' ? { NOT: isStaffRole } : {}),
      ...(q.role === 'staff' ? { AND: [isStaffRole] } : {}),
      // ponytail: role is a comma list; no role name is a substring of another, so contains is exact.
      ...(q.role && q.role !== 'user' && q.role !== 'staff' ? { role: { contains: q.role } } : {}),
    };
    const { total, items } = await paged(
      this.db.user.findMany({
        where,
        orderBy: [sortBy(q.sort ?? 'createdAt', q.dir), { id: q.dir }],
        take: q.limit,
        skip: q.offset,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          banned: true,
          createdAt: true,
          seller: { select: { handle: true } },
        },
      }),
      this.db.user.count({ where }),
    );
    return { total, items: items.map(({ role, ...u }) => ({ ...u, roles: parseRoles(role) })) };
  }

  /** Admins grant staff roles. Self-changes are blocked so the last admin cannot lock everyone out. */
  async setRoles(admin: AuthUser, userId: string, roles: string[], ip?: string) {
    if (userId === admin.id) {
      throw new UnprocessableEntityException({
        message: 'Ask another admin to change your roles',
        code: 'SELF_ROLE_CHANGE',
      });
    }
    const user = await this.db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (!user) throw new NotFoundException();
    const next = parseRoles(roles.join(','));
    const role = next.join(',');
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { role } });
      await this.audit.record(
        {
          actorUserId: admin.id,
          action: 'role.set',
          targetType: 'user',
          targetId: userId,
          metadata: { from: user.role, to: role, staff: next.some((r) => STAFF_ROLES.includes(r)) },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
    return { id: userId, roles: next };
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Roles('moderator', 'support', 'finance')
  @Get('overview')
  overview(@CurrentUser() staff: AuthUser) {
    return this.admin.overview(staff);
  }

  @Roles('moderator')
  @Get('listings')
  listings(@Query() q: ListingSearchQuery) {
    return this.admin.listings(q);
  }

  @Roles('moderator')
  @Post('listings/:id/take-down')
  @HttpCode(204)
  takeDown(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TakeDownDto,
    @Ip() ip: string,
  ) {
    return this.admin.takeDown(staff, id, dto.reason, ip);
  }

  @Roles('moderator')
  @Get('hashtags')
  hashtags() {
    return this.admin.hashtags();
  }

  @Roles('moderator')
  @Delete('hashtags/:tag')
  @HttpCode(204)
  removeHashtag(@CurrentUser() staff: AuthUser, @Param('tag') tag: string, @Ip() ip: string) {
    return this.admin.removeHashtag(staff, tag, ip);
  }

  @Roles('admin')
  @Get('categories')
  categories() {
    return this.admin.categories();
  }

  @Roles('admin')
  @Post('categories')
  createCategory(@CurrentUser() admin: AuthUser, @Body() dto: CategoryDto, @Ip() ip: string) {
    return this.admin.createCategory(admin, dto, ip);
  }

  @Roles('admin')
  @Patch('categories/:slug')
  @HttpCode(204)
  setCategory(@Param('slug') slug: string, @Body() dto: CategoryStateDto) {
    return this.admin.setCategoryActive(slug, dto.isActive);
  }

  @Roles('admin')
  @Get('audit-log')
  auditLog(@Query() query: AuditQuery) {
    return this.admin.auditLog(query);
  }

  @Roles('support')
  @Get('users')
  users(@Query() query: UserSearchQuery) {
    return this.admin.searchUsers(query);
  }

  @Roles('admin')
  @Post('users/:id/roles')
  setRoles(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolesDto,
    @Ip() ip: string,
  ) {
    return this.admin.setRoles(admin, id, dto.roles, ip);
  }
}

@Module({
  imports: [CatalogModule, OrdersModule],
  controllers: [AdminController, AdminOpsController],
  providers: [AdminService, AdminOpsService],
})
export class AdminModule {}
