import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PayoutStatus, PrismaClient, type PayoutMethod, type Prisma } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { sortBy, tally, type PageInput } from '../../platform/http/paging.js';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { SellerService } from '../catalog/seller.service.js';
import type { AuthUser } from '../identity/decorators.js';
import { ACCOUNT, payoutSent } from '../orders/ledger-postings.js';
import { LedgerService } from '../orders/ledger.service.js';

export interface PayoutDetails {
  method: PayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName?: string | undefined;
}

/** Wallet-to-wallet transfers are capped at NPR 50,000/day; larger payouts go to banks. */
const WALLET_DAILY_CAP_PAISA = 5_000_000;
const MIN_PAYOUT_PAISA = 10_000;
const DETAILS_CONTEXT = 'sellers.payout_details';
export const PAYOUT_STATUSES = Object.values(PayoutStatus);

const PAYOUT_CHANGE_HOLD_MS = 24 * 3_600_000;

@Injectable()
export class PayoutService {
  private readonly logger = new Logger(PayoutService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly ledger: LedgerService,
    private readonly cipher: FieldCipher,
    private readonly sellers: SellerService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Sets where payouts go. Changing an existing destination holds payouts for 24 hours and
   * tells the seller, so a stolen session can't quietly redirect the next payout.
   */
  async setMethod(user: AuthUser, details: PayoutDetails) {
    const seller = await this.sellers.requireSeller(user);
    const before = seller.payoutDetailsEnc
      ? this.cipher.decryptJson<PayoutDetails>(seller.payoutDetailsEnc, DETAILS_CONTEXT)
      : null;
    const changed = before !== null && JSON.stringify(before) !== JSON.stringify(details);
    await this.db.$transaction(async (tx) => {
      await tx.seller.update({
        where: { id: seller.id },
        data: {
          payoutMethod: details.method,
          payoutDetailsEnc: this.cipher.encryptJson(details, DETAILS_CONTEXT),
          ...(changed ? { payoutMethodChangedAt: new Date() } : {}),
        },
      });
      if (changed) {
        await tx.notification.create({
          data: {
            userId: user.id,
            type: 'payout_method_changed',
            title: 'Payout account changed',
            body: 'Payouts now go to your new account, starting in 24 hours. If this was not you, contact support right away.',
            data: {},
          },
        });
      }
    });
    if (changed) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'payout.method_changed',
        targetType: 'seller',
        targetId: seller.id,
      });
    }
    return this.present(details);
  }

  /**
   * Seller money and shop numbers for the Seller hub: held (buyers paid, not yet released),
   * available (released, waiting for the next payout), paid out, recent payouts, and stats.
   */
  async earnings(user: AuthUser) {
    const seller = await this.sellers.requireSeller(user);
    const held = await this.db.orderItem.aggregate({
      where: {
        consignorId: null,
        order: {
          sellerId: seller.id,
          OR: [
            {
              state: { in: ['PAID_HELD', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'DISPUTED'] },
              paymentMethod: { not: 'cod' },
            },
            // Cash on delivery is only held once the courier has collected it.
            { state: { in: ['DELIVERED', 'DISPUTED'] }, paymentMethod: 'cod' },
          ],
        },
      },
      _sum: { pricePaisa: true },
    });
    const payouts = await this.db.payout.findMany({
      where: { payeeType: 'seller', payeeId: seller.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, amountPaisa: true, method: true, status: true, batchDate: true, paidAt: true },
    });
    const paidOut = await this.db.payout.aggregate({
      where: { payeeType: 'seller', payeeId: seller.id, status: 'paid' },
      _sum: { amountPaisa: true },
    });
    const listings = await this.db.listing.aggregate({
      where: { sellerId: seller.id },
      _sum: { viewCount: true, saveCount: true },
    });
    const [liveListings, ordersToShip] = await Promise.all([
      this.db.listing.count({ where: { sellerId: seller.id, status: 'active' } }),
      this.db.order.count({ where: { sellerId: seller.id, state: 'PAID_HELD' } }),
    ]);
    // Last 14 days (Nepal time), oldest first: unique-ish views from the event log, orders placed
    // and their item value (paid or COD; cancelled and refunded orders excluded).
    const series = await this.db.$queryRaw<
      { day: string; views: number; orders: number; salesPaisa: number }[]
    >`
      WITH days AS (
        SELECT generate_series(
          (now() AT TIME ZONE 'Asia/Kathmandu')::date - 13,
          (now() AT TIME ZONE 'Asia/Kathmandu')::date,
          interval '1 day')::date AS day)
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
        (SELECT count(*)::int FROM feed_events e JOIN listings l ON l.id = e.listing_id
          WHERE l.seller_id = ${seller.id}::uuid AND e.event IN ('view', 'complete')
            AND (e.created_at AT TIME ZONE 'Asia/Kathmandu')::date = d.day) AS views,
        (SELECT count(*)::int FROM orders o
          WHERE o.seller_id = ${seller.id}::uuid AND o.state NOT IN ('CREATED', 'PAYMENT_PENDING', 'CANCELLED', 'REFUNDED')
            AND (o.created_at AT TIME ZONE 'Asia/Kathmandu')::date = d.day) AS orders,
        (SELECT COALESCE(sum(o.item_paisa), 0)::int FROM orders o
          WHERE o.seller_id = ${seller.id}::uuid AND o.state NOT IN ('CREATED', 'PAYMENT_PENDING', 'CANCELLED', 'REFUNDED')
            AND (o.created_at AT TIME ZONE 'Asia/Kathmandu')::date = d.day) AS "salesPaisa"
      FROM days d ORDER BY d.day`;
    return {
      series,
      // ponytail: consignment items are left out of held (their split is settled at release).
      heldPaisa: held._sum.pricePaisa ?? 0,
      availablePaisa: Number(-(await this.ledger.balance(ACCOUNT.sellerPayable, seller.id))),
      paidOutPaisa: Number(paidOut._sum.amountPaisa ?? 0n),
      payouts: payouts.map((p) => ({ ...p, amountPaisa: Number(p.amountPaisa) })),
      stats: {
        views: listings._sum.viewCount ?? 0,
        saves: listings._sum.saveCount ?? 0,
        liveListings,
        ordersToShip,
        completedOrders: seller.completedOrders,
      },
    };
  }

  async getMethod(user: AuthUser) {
    const seller = await this.sellers.requireSeller(user);
    if (!seller.payoutDetailsEnc) return null;
    return this.present(this.cipher.decryptJson<PayoutDetails>(seller.payoutDetailsEnc, DETAILS_CONTEXT));
  }

  /**
   * Daily batch: for each seller with released money older than their hold period and a
   * payout method, create one pending payout instruction (idempotent per seller per day).
   * The ledger moves only when finance confirms the transfer (`markPaid`).
   */
  async runDailyBatch(day: Date): Promise<number> {
    const batchDate = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
    const accounts = await this.db.ledgerAccount.findMany({ where: { code: ACCOUNT.sellerPayable } });
    let created = 0;

    for (const account of accounts) {
      const seller = await this.db.seller.findUnique({ where: { id: account.ownerId } });
      if (!seller?.payoutMethod || !seller.payoutDetailsEnc || seller.suspendedAt) continue;
      // A destination changed in the last 24 hours waits (see setMethod).
      if (
        seller.payoutMethodChangedAt &&
        Date.now() - seller.payoutMethodChangedAt.getTime() < PAYOUT_CHANGE_HOLD_MS
      )
        continue;

      const available = await this.available(account.id, seller.payoutHoldDays);
      const amount = seller.payoutMethod === 'bank' ? available : Math.min(available, WALLET_DAILY_CAP_PAISA);
      if (amount < MIN_PAYOUT_PAISA) continue;

      const { count } = await this.db.payout.createMany({
        data: [
          {
            ledgerAccountId: account.id,
            payeeType: 'seller',
            payeeId: seller.id,
            amountPaisa: BigInt(amount),
            method: seller.payoutMethod,
            destinationEnc: seller.payoutDetailsEnc,
            batchDate,
          },
        ],
        skipDuplicates: true,
      });
      created += count;
    }
    if (created) this.logger.log(`payout batch ${batchDate.toISOString().slice(0, 10)}: ${created} payouts`);
    return created;
  }

  /**
   * Payable now = credit balance − credits younger than the hold period
   * − payouts already instructed but not yet confirmed.
   */
  private async available(accountId: string, holdDays: number): Promise<number> {
    const [row] = await this.db.$queryRaw<
      [{ balance: bigint | null; held: bigint | null; pending: bigint | null }]
    >`
      SELECT
        (SELECT -COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id = ${accountId}::uuid)::bigint AS balance,
        (SELECT -COALESCE(SUM(amount), 0) FROM ledger_entries
           WHERE account_id = ${accountId}::uuid AND amount < 0
             AND created_at > now() - make_interval(days => ${holdDays}))::bigint AS held,
        (SELECT COALESCE(SUM(amount_paisa), 0) FROM payouts
           WHERE ledger_account_id = ${accountId}::uuid AND status IN ('pending', 'processing'))::bigint AS pending`;
    return Math.max(0, Number((row.balance ?? 0n) - (row.held ?? 0n) - (row.pending ?? 0n)));
  }

  /** Every payout by default (pending first). `q` matches the shop handle/name or the gateway reference. */
  async list(q: PageInput<'createdAt' | 'amountPaisa'> & { status?: PayoutStatus | 'all' | undefined }) {
    const term = q.q?.trim();
    let base: Prisma.PayoutWhereInput = {};
    if (term) {
      const sellers = await this.db.seller.findMany({
        where: {
          OR: [
            { handle: { contains: term.replace(/^@/, '').toLowerCase() } },
            { displayName: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 200,
      });
      base = { OR: [{ payeeId: { in: sellers.map((s) => s.id) } }, { gatewayRef: term }] };
    }
    const where: Prisma.PayoutWhereInput =
      q.status && q.status !== 'all' ? { ...base, status: q.status } : base;
    const [payouts, total, groups] = await Promise.all([
      this.db.payout.findMany({
        where,
        orderBy: q.sort
          ? [sortBy(q.sort, q.dir), { id: q.dir }]
          : [{ status: 'asc' }, { batchDate: 'asc' }, { id: 'asc' }],
        take: q.limit,
        skip: q.offset,
      }),
      this.db.payout.count({ where }),
      this.db.payout.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    const items = payouts.map((p) => ({
      id: p.id,
      payeeType: p.payeeType,
      payeeId: p.payeeId,
      amountPaisa: Number(p.amountPaisa),
      method: p.method,
      destination: this.present(this.cipher.decryptJson<PayoutDetails>(p.destinationEnc, DETAILS_CONTEXT)),
      status: p.status,
      batchDate: p.batchDate,
      gatewayRef: p.gatewayRef,
      paidAt: p.paidAt,
    }));
    return { total, items, counts: tally(groups, 'status', PAYOUT_STATUSES) };
  }

  /** Finance confirms the bank/wallet transfer went through; the ledger moves now. */
  async markPaid(staff: AuthUser, payoutId: string, gatewayRef: string, ip?: string) {
    return this.db.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({ where: { id: payoutId } });
      if (!payout) throw new NotFoundException();
      if (payout.status === 'paid')
        throw new ConflictException({ message: 'Already paid', code: 'PAYOUT_PAID' });
      const account = await tx.ledgerAccount.findUniqueOrThrow({ where: { id: payout.ledgerAccountId } });
      await this.ledger.post(tx, {
        kind: 'payout',
        idempotencyKey: `payout:${payout.id}`,
        lines: payoutSent({
          payee: { code: account.code, ownerId: account.ownerId },
          amountPaisa: Number(payout.amountPaisa),
        }),
      });
      const updated = await tx.payout.update({
        where: { id: payoutId },
        data: { status: 'paid', gatewayRef, paidAt: new Date() },
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'payout.paid',
          targetType: 'payout',
          targetId: payoutId,
          metadata: { gatewayRef },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }

  async markFailed(staff: AuthUser, payoutId: string, reason: string, ip?: string) {
    const payout = await this.db.payout.findUnique({ where: { id: payoutId } });
    if (!payout) throw new NotFoundException();
    if (payout.status === 'paid')
      throw new ConflictException({ message: 'Already paid', code: 'PAYOUT_PAID' });
    await this.db.payout.update({
      where: { id: payoutId },
      data: { status: 'failed', failureReason: reason },
    });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'payout.failed',
      targetType: 'payout',
      targetId: payoutId,
      metadata: { reason },
      ...(ip ? { ip } : {}),
    });
    return { id: payoutId, status: 'failed' };
  }

  private present(details: PayoutDetails) {
    const visible = details.accountNumber.slice(-4);
    return {
      method: details.method,
      accountName: details.accountName,
      accountNumberMasked: `${'*'.repeat(Math.max(0, details.accountNumber.length - 4))}${visible}`,
      ...(details.bankName ? { bankName: details.bankName } : {}),
    };
  }
}
