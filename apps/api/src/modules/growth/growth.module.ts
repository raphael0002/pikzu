import { SettingsService } from '../../platform/settings/settings.service.js';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Post,
  type OnModuleInit,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdsController, AdsService } from './ads.js';
import { AnnouncementsController, AnnouncementsService } from './announcements.js';
import { PrismaClient, type PaymentAttempt, type Prisma } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SellerService } from '../catalog/seller.service.js';
import { CurrentUser, Public, type AuthUser } from '../identity/decorators.js';
import { ACCOUNT } from '../orders/ledger-postings.js';
import { LedgerService } from '../orders/ledger.service.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentService } from '../payments/payment.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { returnTo } from '../payments/payments.controller.js';

/** Drop Boost tiers (plan: NPR 50–150). */
export const BOOST_TIERS = [
  { tier: 'quick', hours: 6, pricePaisa: 5_000 },
  { tier: 'standard', hours: 24, pricePaisa: 10_000 },
  { tier: 'max', hours: 72, pricePaisa: 15_000 },
] as const;
export const PRO_MONTHLY_PAISA = 99_900;
const PRO_DAYS = 30;

const gateway = z.enum(['esewa', 'khalti', 'connectips']);
class BoostDto extends createZodDto(
  z.object({ listingId: z.uuid(), tier: z.enum(['quick', 'standard', 'max']), gateway, returnTo }),
) {}
class ProDto extends createZodDto(z.object({ gateway, returnTo })) {}
class ConsignorDto extends createZodDto(
  z.object({
    name: z.string().trim().min(2).max(80),
    phone: z
      .string()
      .regex(/^9[678]\d{8}$/)
      .optional(),
    defaultShareBps: z.number().int().min(0).max(10_000).default(6_000),
  }),
) {}

@Injectable()
export class GrowthService implements OnModuleInit {
  constructor(
    private readonly db: PrismaClient,
    private readonly payments: PaymentService,
    private readonly settings: SettingsService,
    private readonly sellers: SellerService,
    private readonly ledger: LedgerService,
    private readonly cipher: FieldCipher,
    private readonly outbox: Outbox,
  ) {}

  onModuleInit(): void {
    this.payments.onCapture('boost', (tx, attempt) => this.activateBoost(tx, attempt));
    this.payments.onCapture('pro_subscription', (tx, attempt) => this.activatePro(tx, attempt));
  }

  // ---- Drop Boosts -------------------------------------------------------------
  async buyBoost(user: AuthUser, dto: BoostDto) {
    await this.settings.assertOn('boosts');
    const seller = await this.sellers.requireSeller(user);
    const listing = await this.db.listing.findFirst({
      where: { id: dto.listingId, sellerId: seller.id, status: 'active' },
    });
    if (!listing) throw new NotFoundException();
    const tier = BOOST_TIERS.find((t) => t.tier === dto.tier)!;
    const boost = await this.db.boost.create({
      data: {
        listingId: listing.id,
        sellerId: seller.id,
        tier: tier.tier,
        amountPaisa: tier.pricePaisa,
        hours: tier.hours,
      },
    });
    const checkout = await this.payments.initiatePurchase({
      purpose: 'boost',
      referenceId: boost.id,
      amountPaisa: tier.pricePaisa,
      gateway: dto.gateway,
      label: `Drop Boost ${tier.hours}h`,
      returnTo: dto.returnTo,
    });
    return { boostId: boost.id, ...checkout };
  }

  private async activateBoost(tx: Prisma.TransactionClient, attempt: PaymentAttempt): Promise<void> {
    const boost = await tx.boost.findUniqueOrThrow({
      where: { id: attempt.referenceId },
      include: { listing: true },
    });
    if (boost.status !== 'pending_payment') return;
    // Paid: an admin reviews the ad before it runs (AdsService.approve starts the clock).
    await tx.boost.update({ where: { id: boost.id }, data: { status: 'pending_review' } });
    await this.bookRevenue(tx, attempt, 'boost');
  }

  async myBoosts(user: AuthUser) {
    const seller = await this.sellers.requireSeller(user);
    const rows = await this.db.boost.findMany({
      where: { sellerId: seller.id, status: { not: 'pending_payment' } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { listing: { select: { id: true, title: true } } },
    });
    const now = Date.now();
    return rows.map((b) => {
      const total = b.startsAt && b.endsAt ? b.endsAt.getTime() - b.startsAt.getTime() : 0;
      const done = b.startsAt ? Math.min(Math.max(now - b.startsAt.getTime(), 0), total) : 0;
      return {
        id: b.id,
        listing: b.listing,
        status: b.status === 'active' && b.endsAt && b.endsAt.getTime() <= now ? 'expired' : b.status,
        spendPaisa: b.amountPaisa,
        hours: b.hours,
        impressions: b.impressions,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        /** Share of the run elapsed (pacing), 0-1. */
        progress: total ? Math.round((done / total) * 100) / 100 : 0,
        reviewNote: b.reviewNote,
      };
    });
  }

  // ---- Verified Shop Pro -----------------------------------------------------------
  async buyPro(user: AuthUser, dto: ProDto) {
    const seller = await this.sellers.requireSeller(user);
    if (seller.type !== 'shop') {
      throw new ForbiddenException({ message: 'Pro is for registered shops', code: 'SHOPS_ONLY' });
    }
    return this.payments.initiatePurchase({
      purpose: 'pro_subscription',
      referenceId: seller.id,
      amountPaisa: PRO_MONTHLY_PAISA,
      gateway: dto.gateway,
      label: 'Verified Shop Pro 30 days',
      returnTo: dto.returnTo,
    });
  }

  private async activatePro(tx: Prisma.TransactionClient, attempt: PaymentAttempt): Promise<void> {
    const seller = await tx.seller.findUniqueOrThrow({ where: { id: attempt.referenceId } });
    const now = new Date();
    const from = seller.proUntil && seller.proUntil > now ? seller.proUntil : now;
    await tx.seller.update({
      where: { id: seller.id },
      data: { isPro: true, proUntil: new Date(from.getTime() + PRO_DAYS * 86_400_000) },
    });
    await this.bookRevenue(tx, attempt, 'pro_subscription');
  }

  private async bookRevenue(tx: Prisma.TransactionClient, attempt: PaymentAttempt, kind: string) {
    await this.ledger.post(tx, {
      kind,
      idempotencyKey: `purchase:${attempt.id}`,
      lines: [
        { account: { code: ACCOUNT.pspClearing, ownerId: '' }, amount: BigInt(attempt.amountPaisa) },
        { account: { code: ACCOUNT.platformRevenue, ownerId: '' }, amount: -BigInt(attempt.amountPaisa) },
      ],
    });
  }

  // ---- Consignment ("Sell for me") ------------------------------------------------
  async addConsignor(user: AuthUser, dto: ConsignorDto) {
    const seller = await this.sellers.requireSeller(user);
    if (seller.type !== 'shop') {
      throw new ForbiddenException({ message: 'Consignment is for registered shops', code: 'SHOPS_ONLY' });
    }
    const consignor = await this.db.consignor.create({
      data: {
        sellerId: seller.id,
        nameEnc: this.cipher.encrypt(dto.name, 'consignors.name'),
        phoneEnc: dto.phone ? this.cipher.encrypt(dto.phone, 'consignors.phone') : null,
        defaultShareBps: dto.defaultShareBps,
      },
    });
    return { id: consignor.id, name: dto.name, defaultShareBps: consignor.defaultShareBps };
  }

  async consignors(user: AuthUser) {
    const seller = await this.sellers.requireSeller(user);
    const rows = await this.db.consignor.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((c) => ({
      id: c.id,
      name: this.cipher.decrypt(c.nameEnc, 'consignors.name'),
      phoneMasked: c.phoneEnc
        ? `******${this.cipher.decrypt(c.phoneEnc, 'consignors.phone').slice(-4)}`
        : null,
      defaultShareBps: c.defaultShareBps,
    }));
  }
}

@ApiTags('growth')
@Controller()
export class GrowthController {
  constructor(private readonly growth: GrowthService) {}

  @Public()
  @Get('boosts/tiers')
  tiers() {
    return BOOST_TIERS;
  }

  @Post('boosts')
  boost(@CurrentUser() user: AuthUser, @Body() dto: BoostDto) {
    return this.growth.buyBoost(user, dto);
  }

  /** The seller's ads: spend, status, impressions and how much of the run is left. */
  @Get('sellers/me/boosts')
  myBoosts(@CurrentUser() user: AuthUser) {
    return this.growth.myBoosts(user);
  }

  @Post('sellers/me/pro')
  pro(@CurrentUser() user: AuthUser, @Body() dto: ProDto) {
    return this.growth.buyPro(user, dto);
  }

  @Post('consignors')
  addConsignor(@CurrentUser() user: AuthUser, @Body() dto: ConsignorDto) {
    return this.growth.addConsignor(user, dto);
  }

  @Get('consignors')
  consignors(@CurrentUser() user: AuthUser) {
    return this.growth.consignors(user);
  }
}

@Module({
  imports: [PaymentsModule, CatalogModule, OrdersModule],
  controllers: [GrowthController, AdsController, AnnouncementsController],
  providers: [GrowthService, AdsService, AnnouncementsService],
})
export class GrowthModule {}
