import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { Outbox } from '../../platform/outbox/outbox.js';
import { ORDER_STATE_CHANGED } from '../orders/order-state.service.js';
import { DISPUTE_DECIDED } from './dispute.service.js';
import { KYC_DECIDED } from './kyc.service.js';
import { computeBuyerTrust, computeSellerTrust, sellerTier } from './trust-score.js';

const ON_TIME_PICKUP_HOURS = 48;
/** Buyers with two refused COD deliveries, or a very low score, lose COD. */
const MIN_COD_TRUST = 20;

/** Keeps seller/buyer trust scores, tiers and COD eligibility current from events. */
@Injectable()
export class TrustService implements OnModuleInit {
  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
  ) {}

  onModuleInit(): void {
    this.outbox.on(ORDER_STATE_CHANGED, async ({ aggregateId, payload }) => {
      if (!['RELEASED', 'REFUNDED', 'CANCELLED'].includes(String(payload.to))) return;
      const order = await this.db.order.findUnique({
        where: { id: aggregateId },
        select: { sellerId: true, buyerUserId: true },
      });
      if (!order) return;
      await this.recomputeSeller(order.sellerId);
      await this.recomputeBuyer(order.buyerUserId);
    });
    this.outbox.on(DISPUTE_DECIDED, async ({ payload }) => {
      await this.recomputeSeller(String(payload.sellerId));
    });
    this.outbox.on(KYC_DECIDED, async ({ payload }) => {
      await this.recomputeSeller(String(payload.sellerId));
    });
  }

  async recomputeSeller(sellerId: string): Promise<number> {
    const seller = await this.db.seller.findUnique({
      where: { id: sellerId },
      include: { user: { select: { createdAt: true } } },
    });
    if (!seller) return 0;
    const [pickups] = await this.db.$queryRaw<[{ total: bigint; on_time: bigint }]>`
      SELECT COUNT(*)::bigint AS total,
             COUNT(*) FILTER (WHERE s.picked_up_at <= s.created_at + make_interval(hours => ${ON_TIME_PICKUP_HOURS}))::bigint AS on_time
      FROM shipments s JOIN orders o ON o.id = s.order_id
      WHERE o.seller_id = ${sellerId}::uuid AND s.picked_up_at IS NOT NULL`;
    const total = Number(pickups.total);
    const kycVerified = seller.kycStatus === 'verified';
    const score = computeSellerTrust({
      kycVerified,
      completedOrders: seller.completedOrders,
      disputedOrders: seller.disputedOrders,
      onTimePickupRate: total ? Number(pickups.on_time) / total : 1,
      medianResponseMinutes: await this.medianResponseMinutes(seller.id, seller.userId),
      accountAgeDays: (Date.now() - seller.user.createdAt.getTime()) / 86_400_000,
    });
    const tier = sellerTier({
      completedOrders: seller.completedOrders,
      disputedOrders: seller.disputedOrders,
      kycVerified,
    });
    await this.db.seller.update({ where: { id: sellerId }, data: { trustScore: score, ...tier } });
    return score;
  }

  async recomputeBuyer(userId: string): Promise<number> {
    const profile = await this.db.buyerProfile.findUnique({ where: { userId } });
    if (!profile) return 0;
    const score = computeBuyerTrust(profile);
    await this.db.buyerProfile.update({
      where: { userId },
      data: { trustScore: score, codEligible: profile.codRefusals < 2 && score >= MIN_COD_TRUST },
    });
    return score;
  }

  /** Median minutes between a buyer message and the seller's next reply (last 90 days). */
  private async medianResponseMinutes(sellerId: string, sellerUserId: string): Promise<number | null> {
    const [row] = await this.db.$queryRaw<[{ median: number | null }]>`
      WITH ordered AS (
        SELECT m.conversation_id, m.sender_user_id, m.created_at,
               LAG(m.sender_user_id) OVER w AS prev_sender, LAG(m.created_at) OVER w AS prev_at
        FROM messages m JOIN conversations c ON c.id = m.conversation_id
        WHERE c.seller_id = ${sellerId}::uuid AND m.created_at > now() - interval '90 days'
        WINDOW w AS (PARTITION BY m.conversation_id ORDER BY m.created_at)
      )
      SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM created_at - prev_at) / 60.0) AS median
      FROM ordered WHERE sender_user_id = ${sellerUserId} AND prev_sender IS DISTINCT FROM ${sellerUserId} AND prev_at IS NOT NULL`;
    return row.median === null ? null : Number(row.median);
  }
}
