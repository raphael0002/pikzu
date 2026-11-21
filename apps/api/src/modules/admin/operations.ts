import {
  Body,
  Controller,
  Get,
  Injectable,
  Ip,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ORDER_STATES,
  PAYMENT_METHODS,
  canTransition,
  type OrderEvent,
  type OrderState,
} from '@pikzu/contracts';
import { Prisma, PrismaClient } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { pageQuery, paged, sortBy, statusOrAll, tally } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { OrderService } from '../orders/order.service.js';
import { OrderStateService } from '../orders/order-state.service.js';

const isoDate = z.iso.date();
class OrderListQuery extends createZodDto(
  pageQuery(['createdAt', 'totalPaisa', 'number', 'state'] as const).extend({
    state: statusOrAll(ORDER_STATES),
    payment: z.enum(PAYMENT_METHODS).optional(),
    courier: z.string().max(30).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  }),
) {}
class OrderActionDto extends createZodDto(
  z.object({
    action: z.enum(['cancel', 'refund', 'release']),
    reason: z.string().trim().min(3).max(300),
  }),
) {}
class StatsQuery extends createZodDto(
  z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }),
) {}
class SellerListQuery extends createZodDto(
  pageQuery(['createdAt', 'handle', 'trustScore', 'completedOrders'] as const).extend({
    status: z.enum(['all', 'suspended', 'verified', 'pending_kyc']).default('all'),
  }),
) {}
class SellerPatchDto extends createZodDto(
  z.object({
    suspended: z.boolean().optional(),
    reason: z.string().trim().max(300).optional(),
    listingLimit: z.number().int().min(0).max(10_000).optional(),
    payoutHoldDays: z.number().int().min(0).max(60).optional(),
  }),
) {}
class BanDto extends createZodDto(
  z.object({ banned: z.boolean(), reason: z.string().trim().min(3).max(300).optional() }),
) {}

/** Nepal is UTC+05:45: day boundaries for "per day" stats. */
const NPT_MINUTES = 5 * 60 + 45;
/** Orders that count as sales (paid or cash on delivery, not undone). */
const SOLD_STATES: OrderState[] = [
  'PAID_HELD',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
  'RELEASED',
  'DISPUTED',
];

/** Which admin actions an order allows now (each maps to an order-state event). */
function allowedActions(state: OrderState, paymentMethod: (typeof PAYMENT_METHODS)[number]) {
  const ctx = { state, paymentMethod };
  return {
    cancel: canTransition(ctx, 'BUYER_CANCEL'),
    refund: canTransition(ctx, 'SELLER_CANCEL') || canTransition(ctx, 'RESOLVE_REFUND'),
    release: canTransition(ctx, 'RELEASE') || canTransition(ctx, 'RESOLVE_RELEASE'),
  };
}

/** Admin operations: every order, platform stats, and seller/user controls. */
@Injectable()
export class AdminOpsService {
  constructor(
    private readonly db: PrismaClient,
    private readonly orders: OrderService,
    private readonly states: OrderStateService,
    private readonly audit: AuditService,
  ) {}

  async listOrders(q: OrderListQuery) {
    const term = q.q?.trim();
    const base: Prisma.OrderWhereInput = {
      ...(q.payment ? { paymentMethod: q.payment } : {}),
      ...(q.courier ? { courier: q.courier } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: new Date(`${q.from}T00:00:00+05:45`) } : {}),
              ...(q.to ? { lt: new Date(new Date(`${q.to}T00:00:00+05:45`).getTime() + 86_400_000) } : {}),
            },
          }
        : {}),
      ...(term
        ? {
            OR: [
              { number: { equals: term.toUpperCase() } },
              { buyer: { email: { contains: term, mode: 'insensitive' } } },
              { buyer: { name: { contains: term, mode: 'insensitive' } } },
              { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
              { items: { some: { titleSnapshot: { contains: term, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const where: Prisma.OrderWhereInput = q.state && q.state !== 'all' ? { ...base, state: q.state } : base;
    const [page, groups] = await Promise.all([
      paged(
        this.db.order.findMany({
          where,
          orderBy: [sortBy(q.sort ?? 'createdAt', q.dir), { id: q.dir }],
          take: q.limit,
          skip: q.offset,
          select: {
            id: true,
            number: true,
            state: true,
            paymentMethod: true,
            courier: true,
            totalPaisa: true,
            shippingDistrict: true,
            createdAt: true,
            buyer: { select: { name: true, email: true } },
            seller: { select: { handle: true } },
            items: { select: { titleSnapshot: true } },
          },
        }),
        this.db.order.count({ where }),
      ),
      this.db.order.groupBy({ by: ['state'], where: base, _count: true }),
    ]);
    return {
      total: page.total,
      items: page.items.map(({ items, ...o }) => ({
        ...o,
        title: items[0]?.titleSnapshot ?? '',
        itemCount: items.length,
      })),
      counts: tally(groups, 'state', ORDER_STATES),
    };
  }

  async orderDetail(staff: AuthUser, id: string) {
    const view = await this.orders.view(id, staff);
    const [attempts, refunds] = await Promise.all([
      this.db.paymentAttempt.findMany({
        where: { referenceId: id, purpose: 'order' },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          gateway: true,
          status: true,
          amountPaisa: true,
          gatewayRef: true,
          createdAt: true,
        },
      }),
      this.db.refund.findMany({
        where: { orderId: id },
        orderBy: { createdAt: 'asc' },
        select: { id: true, status: true, amountPaisa: true, reason: true, createdAt: true },
      }),
    ]);
    return {
      ...view,
      attempts,
      refunds,
      actions: allowedActions(view.state as OrderState, view.paymentMethod),
    };
  }

  async orderAction(staff: AuthUser, id: string, dto: OrderActionDto, ip?: string) {
    const order = await this.db.order.findUnique({
      where: { id },
      select: { state: true, paymentMethod: true },
    });
    if (!order) throw new NotFoundException();
    const ctx = { state: order.state, paymentMethod: order.paymentMethod };
    const candidates: Record<OrderActionDto['action'], OrderEvent[]> = {
      cancel: ['BUYER_CANCEL'],
      refund: ['SELLER_CANCEL', 'RESOLVE_REFUND'],
      release: ['RELEASE', 'RESOLVE_RELEASE'],
    };
    const event = candidates[dto.action].find((e) => canTransition(ctx, e));
    if (!event) {
      throw new UnprocessableEntityException({
        message: `Can't ${dto.action} an order that is ${order.state.toLowerCase().replace(/_/g, ' ')}`,
        code: 'ACTION_NOT_ALLOWED',
      });
    }
    await this.states.apply(id, event, { type: 'admin', id: staff.id }, { reason: dto.reason });
    await this.audit.record({
      actorUserId: staff.id,
      action: `order.${dto.action}`,
      targetType: 'order',
      targetId: id,
      metadata: { event, reason: dto.reason, from: order.state },
      ...(ip ? { ip } : {}),
    });
    return this.orderDetail(staff, id);
  }

  /** Per-day series (Nepal days) plus mixes and rates for the dashboard. */
  async stats(days: number) {
    const since = new Date(Date.now() - days * 86_400_000);
    const sold = Prisma.join(SOLD_STATES.map((s) => Prisma.sql`${s}::"OrderState"`));
    const npt = Prisma.sql`make_interval(mins => ${NPT_MINUTES})`;
    const prevSince = new Date(since.getTime() - days * 86_400_000);
    const [series, signups, listings, mix, categories, states, sellersNew, top, prev] = await Promise.all([
      this.db.$queryRaw<{ day: Date; orders: number; sold: number; gmv: bigint }[]>`
        SELECT date_trunc('day', created_at + ${npt}) AS day,
          count(*)::int AS orders,
          count(*) FILTER (WHERE state IN (${sold}))::int AS sold,
          coalesce(sum(total_paisa) FILTER (WHERE state IN (${sold})), 0)::bigint AS gmv
        FROM orders WHERE created_at >= ${since} GROUP BY 1 ORDER BY 1`,
      this.db.$queryRaw<{ day: Date; n: number }[]>`
        SELECT date_trunc('day', created_at + ${npt}) AS day, count(*)::int AS n
        FROM users WHERE created_at >= ${since} GROUP BY 1`,
      this.db.$queryRaw<{ day: Date; n: number }[]>`
        SELECT date_trunc('day', published_at + ${npt}) AS day, count(*)::int AS n
        FROM listings WHERE published_at >= ${since} GROUP BY 1`,
      this.db.$queryRaw<{ method: string; orders: number; gmv: bigint }[]>`
        SELECT payment_method::text AS method, count(*)::int AS orders, coalesce(sum(total_paisa), 0)::bigint AS gmv
        FROM orders WHERE created_at >= ${since} AND state IN (${sold}) GROUP BY 1 ORDER BY 3 DESC`,
      this.db.$queryRaw<{ category: string; orders: number; gmv: bigint }[]>`
        SELECT l.category_slug AS category, count(DISTINCT o.id)::int AS orders,
          coalesce(sum(i.price_paisa), 0)::bigint AS gmv
        FROM orders o JOIN order_items i ON i.order_id = o.id JOIN listings l ON l.id = i.listing_id
        WHERE o.created_at >= ${since} AND o.state IN (${sold}) GROUP BY 1 ORDER BY 3 DESC LIMIT 8`,
      this.db.$queryRaw<{ state: string; n: number }[]>`
        SELECT state::text, count(*)::int AS n FROM orders WHERE created_at >= ${since} GROUP BY 1`,
      this.db.$queryRaw<{ day: Date; n: number }[]>`
        SELECT date_trunc('day', created_at + ${npt}) AS day, count(*)::int AS n
        FROM sellers WHERE created_at >= ${since} GROUP BY 1`,
      this.db.$queryRaw<{ handle: string; displayName: string; orders: number; gmv: bigint }[]>`
        SELECT s.handle, s.display_name AS "displayName", count(*)::int AS orders,
          coalesce(sum(o.total_paisa), 0)::bigint AS gmv
        FROM orders o JOIN sellers s ON s.id = o.seller_id
        WHERE o.created_at >= ${since} AND o.state IN (${sold})
        GROUP BY s.id ORDER BY 4 DESC LIMIT 5`,
      // The equal-length window just before, for % change on the dashboard.
      this.db.$queryRaw<{ orders: number; sold: number; gmv: bigint; signups: number; listings: number }[]>`
        SELECT
          (SELECT count(*)::int FROM orders WHERE created_at >= ${prevSince} AND created_at < ${since}) AS orders,
          (SELECT count(*)::int FROM orders
            WHERE created_at >= ${prevSince} AND created_at < ${since} AND state IN (${sold})) AS sold,
          (SELECT coalesce(sum(total_paisa), 0)::bigint FROM orders
            WHERE created_at >= ${prevSince} AND created_at < ${since} AND state IN (${sold})) AS gmv,
          (SELECT count(*)::int FROM users WHERE created_at >= ${prevSince} AND created_at < ${since}) AS signups,
          (SELECT count(*)::int FROM listings
            WHERE published_at >= ${prevSince} AND published_at < ${since}) AS listings`,
    ]);
    const key = (d: Date) => d.toISOString().slice(0, 10);
    const byDay = new Map(series.map((r) => [key(r.day), r]));
    const signupDay = new Map(signups.map((r) => [key(r.day), r.n]));
    const listingDay = new Map(listings.map((r) => [key(r.day), r.n]));
    const sellerDay = new Map(sellersNew.map((r) => [key(r.day), r.n]));
    const today = new Date(Date.now() + NPT_MINUTES * 60_000);
    const series30 = Array.from({ length: days }, (_, i) => {
      const d = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1 - i)),
      );
      const k = key(d);
      const row = byDay.get(k);
      return {
        day: k,
        orders: row?.orders ?? 0,
        sold: row?.sold ?? 0,
        gmvPaisa: Number(row?.gmv ?? 0),
        signups: signupDay.get(k) ?? 0,
        listings: listingDay.get(k) ?? 0,
        newSellers: sellerDay.get(k) ?? 0,
      };
    });
    const count = (s: string) => states.find((r) => r.state === s)?.n ?? 0;
    const allOrders = states.reduce((n, r) => n + r.n, 0);
    const soldCount = series30.reduce((n, d) => n + d.sold, 0);
    const gmv = series30.reduce((n, d) => n + d.gmvPaisa, 0);
    return {
      days,
      series: series30,
      totals: {
        orders: allOrders,
        sold: soldCount,
        gmvPaisa: gmv,
        averageOrderPaisa: soldCount ? Math.round(gmv / soldCount) : 0,
        signups: series30.reduce((n, d) => n + d.signups, 0),
        listings: series30.reduce((n, d) => n + d.listings, 0),
        cancelRate: allOrders ? count('CANCELLED') / allOrders : 0,
        refundRate: allOrders ? count('REFUNDED') / allOrders : 0,
      },
      paymentMix: mix.map((m) => ({ method: m.method, orders: m.orders, gmvPaisa: Number(m.gmv) })),
      topCategories: categories.map((c) => ({
        category: c.category,
        orders: c.orders,
        gmvPaisa: Number(c.gmv),
      })),
      states: states.map((s) => ({ state: s.state, orders: s.n })),
      previous: {
        orders: prev[0]?.orders ?? 0,
        sold: prev[0]?.sold ?? 0,
        gmvPaisa: Number(prev[0]?.gmv ?? 0),
        signups: prev[0]?.signups ?? 0,
        listings: prev[0]?.listings ?? 0,
      },
      topSellers: top.map((t) => ({
        handle: t.handle,
        displayName: t.displayName,
        orders: t.orders,
        gmvPaisa: Number(t.gmv),
      })),
    };
  }

  async listSellers(q: SellerListQuery) {
    const term = q.q?.replace(/^@/, '').trim();
    const statusWhere: Record<SellerListQuery['status'], Prisma.SellerWhereInput> = {
      all: {},
      suspended: { suspendedAt: { not: null } },
      verified: { kycStatus: 'verified' },
      pending_kyc: { kycStatus: 'pending' },
    };
    const base: Prisma.SellerWhereInput = {
      ...(term
        ? {
            OR: [
              { handle: { contains: term.toLowerCase() } },
              { displayName: { contains: term, mode: 'insensitive' } },
              { user: { email: { contains: term, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const where: Prisma.SellerWhereInput = { ...base, ...statusWhere[q.status] };
    const [rows, total, ...badges] = await Promise.all([
      this.db.seller.findMany({
        where,
        orderBy: [sortBy(q.sort ?? 'createdAt', q.dir), { id: q.dir }],
        take: q.limit,
        skip: q.offset,
        select: {
          id: true,
          handle: true,
          displayName: true,
          city: true,
          kycStatus: true,
          isPro: true,
          trustScore: true,
          completedOrders: true,
          disputedOrders: true,
          listingLimit: true,
          payoutHoldDays: true,
          suspendedAt: true,
          createdAt: true,
          user: { select: { id: true, email: true, name: true, banned: true } },
          _count: { select: { listings: { where: { status: 'active' } } } },
        },
      }),
      this.db.seller.count({ where }),
      ...(['all', 'suspended', 'verified', 'pending_kyc'] as const).map((k) =>
        this.db.seller.count({ where: { ...base, ...statusWhere[k] } }),
      ),
    ]);
    const [all = 0, suspended = 0, verified = 0, pending_kyc = 0] = badges as number[];
    return {
      total,
      items: rows.map(({ _count, ...s }) => ({ ...s, liveListings: _count.listings })),
      counts: { all, suspended, verified, pending_kyc },
    };
  }

  /**
   * Suspend / restore a shop (hidden from feed, search and its shop page; checkout refuses it)
   * and tune its listing limit and payout hold.
   */
  async updateSeller(staff: AuthUser, id: string, dto: SellerPatchDto, ip?: string) {
    if (!(await this.db.seller.findUnique({ where: { id }, select: { id: true } })))
      throw new NotFoundException();
    if (dto.suspended && !dto.reason) {
      throw new UnprocessableEntityException({
        message: 'Give a reason to suspend',
        code: 'REASON_REQUIRED',
      });
    }
    const seller = await this.db.$transaction(async (tx) => {
      const updated = await tx.seller.update({
        where: { id },
        data: {
          ...(dto.suspended !== undefined ? { suspendedAt: dto.suspended ? new Date() : null } : {}),
          ...(dto.listingLimit !== undefined ? { listingLimit: dto.listingLimit } : {}),
          ...(dto.payoutHoldDays !== undefined ? { payoutHoldDays: dto.payoutHoldDays } : {}),
        },
        select: { id: true, suspendedAt: true, listingLimit: true, payoutHoldDays: true },
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'seller.update',
          targetType: 'seller',
          targetId: id,
          metadata: { ...dto },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      return updated;
    });
    return seller;
  }

  async banUser(staff: AuthUser, id: string, dto: BanDto, ip?: string) {
    if (id === staff.id) {
      throw new UnprocessableEntityException({ message: "You can't ban yourself", code: 'SELF_BAN' });
    }
    if (dto.banned && !dto.reason) {
      throw new UnprocessableEntityException({ message: 'Give a reason to ban', code: 'REASON_REQUIRED' });
    }
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { banned: dto.banned, banReason: dto.banned ? (dto.reason ?? null) : null },
      });
      // Signed out everywhere at once.
      if (dto.banned) await tx.session.deleteMany({ where: { userId: id } });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: dto.banned ? 'user.ban' : 'user.unban',
          targetType: 'user',
          targetId: id,
          metadata: { reason: dto.reason ?? null },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
    return { id, banned: dto.banned };
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminOpsController {
  constructor(private readonly ops: AdminOpsService) {}

  @Roles('support', 'finance')
  @Get('orders')
  orders(@Query() q: OrderListQuery) {
    return this.ops.listOrders(q);
  }

  @Roles('support', 'finance')
  @Get('orders/:id')
  order(@CurrentUser() staff: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.ops.orderDetail(staff, id);
  }

  @Roles('support', 'finance')
  @Post('orders/:id/actions')
  orderAction(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderActionDto,
    @Ip() ip: string,
  ) {
    return this.ops.orderAction(staff, id, dto, ip);
  }

  @Roles('moderator', 'support', 'finance')
  @Get('stats')
  stats(@Query() q: StatsQuery) {
    return this.ops.stats(q.days);
  }

  @Roles('support')
  @Get('sellers')
  sellers(@Query() q: SellerListQuery) {
    return this.ops.listSellers(q);
  }

  @Roles('support')
  @Patch('sellers/:id')
  updateSeller(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SellerPatchDto,
    @Ip() ip: string,
  ) {
    return this.ops.updateSeller(staff, id, dto, ip);
  }

  @Roles('admin')
  @Post('users/:id/ban')
  ban(@CurrentUser() staff: AuthUser, @Param('id') id: string, @Body() dto: BanDto, @Ip() ip: string) {
    return this.ops.banUser(staff, id, dto, ip);
  }
}
