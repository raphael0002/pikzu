import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { allocateProportionally } from '@pikzu/contracts';
import { Prisma, PrismaClient, type PromoCode } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageQuery, paged, sortBy, statusOrAll, type PageInput } from '../../platform/http/paging.js';
import { evalPromo, normalizeCode, PROMO_MESSAGES } from '../catalog/deals.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';

const promoSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{3,20}$/, '3-20 letters or digits'),
    listingId: z.uuid().nullable().optional(),
    kind: z.enum(['percent', 'amount']),
    /** Percent (1-90) or paisa off (at least Rs 1). */
    value: z.number().int().min(1),
    maxDiscountPaisa: z.number().int().min(100).nullable().optional(),
    minOrderPaisa: z.number().int().min(0).default(0),
    firstOrderOnly: z.boolean().default(false),
    startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    maxUses: z.number().int().min(1).nullable().optional(),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    /** Show it on the items it applies to (feed and item page). */
    public: z.boolean().default(false),
  })
  .refine((p) => (p.kind === 'percent' ? p.value <= 90 : p.value >= 100), {
    message: 'Percent codes take 1-90; amount codes at least Rs 1 (100 paisa)',
    path: ['value'],
  });
class PromoDto extends createZodDto(promoSchema) {}
class PromoStateDto extends createZodDto(z.object({ active: z.boolean() })) {}
const PROMO_STATUSES = ['active', 'inactive', 'expired'] as const;
type PromoStatus = (typeof PROMO_STATUSES)[number];
class PromoListQuery extends createZodDto(
  pageQuery(['createdAt', 'code', 'uses'] as const).extend({ status: statusOrAll(PROMO_STATUSES) }),
) {}

export interface AppliedPromo {
  id: string;
  code: string;
  /** Who pays for it: the shop (item prices drop) or Pikzu (platform discount). */
  fundedBy: 'seller' | 'platform';
  discountPaisa: number;
}

/**
 * Promo codes (the table's "Promo": a code that unlocks a reduction, often private, with
 * expiry and usage limits). Shops create codes for their own items; admins create platform
 * codes like NEW100 that Pikzu pays for. Checkout validates and prices them on the server.
 */
/**
 * Orders that count as "having ordered" for first-order codes: everything except cancelled ones
 * and online-payment orders still waiting to be paid (those expire). COD orders count at once.
 */
function countedOrders(userId: string): Prisma.OrderWhereInput {
  return {
    buyerUserId: userId,
    state: { not: 'CANCELLED' },
    NOT: { state: { in: ['CREATED', 'PAYMENT_PENDING'] }, paymentMethod: { not: 'cod' } },
  };
}

@Injectable()
export class PromoService {
  constructor(private readonly db: PrismaClient) {}

  /**
   * Applies [rawCode] to an order's item prices (today's prices, one shop). Seller codes lower
   * the eligible items' prices; platform codes leave them and return a platform discount.
   */
  async apply(
    buyer: AuthUser,
    sellerId: string,
    items: { listingId: string; pricePaisa: number }[],
    rawCode: string | undefined,
  ): Promise<{ prices: number[]; platformDiscountPaisa: number; promo: AppliedPromo | null }> {
    const prices = items.map((i) => i.pricePaisa);
    if (!rawCode?.trim()) return { prices, platformDiscountPaisa: 0, promo: null };
    const promo = await this.db.promoCode.findUnique({ where: { code: normalizeCode(rawCode) } });
    if (!promo) throw this.refuse('PROMO_INVALID');
    const [buyerOrders, buyerUses] = await Promise.all([
      this.db.order.count({ where: countedOrders(buyer.id) }),
      this.db.promoRedemption.count({ where: { promoCodeId: promo.id, userId: buyer.id } }),
    ]);
    const verdict = evalPromo(
      { ...promo, kind: promo.kind as 'percent' | 'amount' },
      { now: new Date(), sellerId, items, buyerOrders, buyerUses },
    );
    if (!verdict.ok) throw this.refuse(verdict.reason);
    const applied: AppliedPromo = {
      id: promo.id,
      code: promo.code,
      fundedBy: promo.sellerId ? 'seller' : 'platform',
      discountPaisa: verdict.discountPaisa,
    };
    if (!promo.sellerId) return { prices, platformDiscountPaisa: verdict.discountPaisa, promo: applied };
    // Seller-funded: spread the discount over the eligible items (largest remainder).
    const idx = items
      .map((it, i) => (verdict.eligible.includes(it.listingId) ? i : -1))
      .filter((i) => i >= 0);
    const eligiblePrices = idx.map((i) => prices[i]!);
    const total = eligiblePrices.reduce((a, b) => a + b, 0);
    const reduced = allocateProportionally(total - verdict.discountPaisa, eligiblePrices);
    idx.forEach((i, k) => (prices[i] = reduced[k]!));
    return { prices, platformDiscountPaisa: 0, promo: applied };
  }

  /**
   * Inside the order transaction: count the use (respecting maxUses) and record it. The UPDATE
   * locks the code's row, so parallel checkouts with the same code queue here; the per-buyer
   * rules are then checked again with everything committed meanwhile, so racing several orders
   * can't use a code more often than allowed.
   */
  async redeem(tx: Prisma.TransactionClient, promo: AppliedPromo, userId: string, orderId: string) {
    const used = await tx.$executeRaw`
      UPDATE promo_codes SET uses = uses + 1
      WHERE id = ${promo.id}::uuid AND active AND (max_uses IS NULL OR uses < max_uses)`;
    if (used !== 1) throw this.refuse('PROMO_USED_UP');
    const rules = await tx.promoCode.findUniqueOrThrow({
      where: { id: promo.id },
      select: { perUserLimit: true, firstOrderOnly: true },
    });
    const mine = await tx.promoRedemption.count({ where: { promoCodeId: promo.id, userId } });
    if (mine >= rules.perUserLimit) throw this.refuse('PROMO_ALREADY_USED');
    if (rules.firstOrderOnly) {
      const others = await tx.order.count({ where: { ...countedOrders(userId), id: { not: orderId } } });
      if (others > 0) throw this.refuse('PROMO_FIRST_ORDER');
    }
    await tx.promoRedemption.create({
      data: { promoCodeId: promo.id, userId, orderId, discountPaisa: promo.discountPaisa },
    });
  }

  private refuse(reason: keyof typeof PROMO_MESSAGES) {
    return new UnprocessableEntityException({ message: PROMO_MESSAGES[reason], code: reason });
  }

  // ---- management -------------------------------------------------------------------

  async list(sellerId: string | null) {
    const rows = await this.db.promoCode.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return this.withGiven(rows);
  }

  /**
   * Platform codes, paged. active = switched on and not past its end; inactive = switched off;
   * expired = switched on but past its end.
   */
  async listPlatform(
    q: PageInput<'createdAt' | 'code' | 'uses'> & { status?: PromoStatus | 'all' | undefined },
  ) {
    const now = new Date();
    const term = q.q?.trim();
    const base: Prisma.PromoCodeWhereInput = {
      sellerId: null,
      ...(term ? { code: { contains: term.toUpperCase() } } : {}),
    };
    const byStatus: Record<PromoStatus | 'all', Prisma.PromoCodeWhereInput> = {
      all: {},
      active: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      inactive: { active: false },
      expired: { active: true, endsAt: { lte: now } },
    };
    const where: Prisma.PromoCodeWhereInput = { AND: [base, byStatus[q.status ?? 'all']] };
    const [page, ...badges] = await Promise.all([
      paged(
        this.db.promoCode.findMany({
          where,
          orderBy: [sortBy(q.sort ?? 'createdAt', q.dir), { id: q.dir }],
          take: q.limit,
          skip: q.offset,
        }),
        this.db.promoCode.count({ where }),
      ),
      ...(['all', ...PROMO_STATUSES] as const).map((k) =>
        this.db.promoCode.count({ where: { AND: [base, byStatus[k]] } }),
      ),
    ]);
    const [all = 0, active = 0, inactive = 0, expired = 0] = badges as number[];
    return {
      total: page.total,
      items: await this.withGiven(page.items),
      counts: { all, active, inactive, expired },
    };
  }

  private async withGiven(rows: PromoCode[]) {
    const sums = await this.db.promoRedemption.groupBy({
      by: ['promoCodeId'],
      where: { promoCodeId: { in: rows.map((r) => r.id) } },
      _sum: { discountPaisa: true },
    });
    const given = new Map(sums.map((s) => [s.promoCodeId, s._sum.discountPaisa ?? 0]));
    return rows.map((r) => ({ ...r, discountGivenPaisa: given.get(r.id) ?? 0 }));
  }

  async create(sellerId: string | null, dto: PromoDto): Promise<PromoCode> {
    if (dto.listingId && sellerId) {
      const own = await this.db.listing.count({ where: { id: dto.listingId, sellerId } });
      if (!own) throw new NotFoundException();
    }
    try {
      return await this.db.promoCode.create({
        data: {
          code: normalizeCode(dto.code),
          sellerId,
          listingId: sellerId ? (dto.listingId ?? null) : null,
          kind: dto.kind,
          value: dto.value,
          maxDiscountPaisa: dto.maxDiscountPaisa ?? null,
          minOrderPaisa: dto.minOrderPaisa,
          firstOrderOnly: dto.firstOrderOnly,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          maxUses: dto.maxUses ?? null,
          perUserLimit: dto.perUserLimit,
          public: dto.public,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new UnprocessableEntityException({
          message: 'That code is taken. Try another.',
          code: 'PROMO_CODE_TAKEN',
        });
      }
      throw e;
    }
  }

  async setActive(sellerId: string | null, id: string, active: boolean) {
    const { count } = await this.db.promoCode.updateMany({ where: { id, sellerId }, data: { active } });
    if (!count) throw new NotFoundException();
  }

  async sellerOf(user: AuthUser): Promise<string> {
    const seller = await this.db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!seller)
      throw new ForbiddenException({ message: 'Create a seller profile first', code: 'NOT_A_SELLER' });
    return seller.id;
  }
}

@ApiTags('promos')
@Controller()
export class PromoController {
  constructor(private readonly promos: PromoService) {}

  @Get('sellers/me/promos')
  async mine(@CurrentUser() user: AuthUser) {
    return this.promos.list(await this.promos.sellerOf(user));
  }

  @Post('sellers/me/promos')
  async createMine(@CurrentUser() user: AuthUser, @Body() dto: PromoDto) {
    return this.promos.create(await this.promos.sellerOf(user), dto);
  }

  @Patch('sellers/me/promos/:id')
  @HttpCode(204)
  async setMine(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PromoStateDto,
  ) {
    return this.promos.setActive(await this.promos.sellerOf(user), id, dto.active);
  }

  @Roles('admin')
  @Get('admin/promos')
  platform(@Query() q: PromoListQuery) {
    return this.promos.listPlatform(q);
  }

  @Roles('admin')
  @Post('admin/promos')
  createPlatform(@Body() dto: PromoDto) {
    return this.promos.create(null, dto);
  }

  @Roles('admin')
  @Patch('admin/promos/:id')
  @HttpCode(204)
  setPlatform(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PromoStateDto) {
    return this.promos.setActive(null, id, dto.active);
  }
}
