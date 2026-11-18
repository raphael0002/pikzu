/**
 * Seller trust score (0–100), shown to buyers as a badge rather than a number.
 * Inputs: KYC level, completed orders, dispute rate, on-time pickups, response time,
 * account age (plan: "Trust, safety and moderation").
 */
export interface SellerTrustInput {
  kycVerified: boolean;
  completedOrders: number;
  /** Disputes decided against the seller. */
  disputedOrders: number;
  /** Share of shipments picked up within 48 h of payment (1 when no history). */
  onTimePickupRate: number;
  /** Median chat response time; null when there are no conversations yet. */
  medianResponseMinutes: number | null;
  accountAgeDays: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function computeSellerTrust(input: SellerTrustInput): number {
  const base = 25;
  const kyc = input.kycVerified ? 15 : 0;
  const volume = (Math.min(input.completedOrders, 50) / 50) * 25;
  const disputeRate = input.disputedOrders / Math.max(input.completedOrders, 1);
  const disputePenalty = Math.min(1, disputeRate * 4) * 30;
  const pickups = clamp(input.onTimePickupRate, 0, 1) * 15;
  const minutes = input.medianResponseMinutes;
  const response = minutes === null ? 7 : minutes <= 30 ? 10 : minutes <= 120 ? 7 : minutes <= 720 ? 4 : 0;
  const tenure = (Math.min(input.accountAgeDays, 365) / 365) * 10;
  return Math.round(clamp(base + kyc + volume - disputePenalty + pickups + response + tenure, 0, 100));
}

export interface SellerTier {
  listingLimit: number;
  payoutHoldDays: number;
}

/** New sellers start with listing limits and a payout delay; good history unlocks more. */
export function sellerTier(input: {
  completedOrders: number;
  disputedOrders: number;
  kycVerified: boolean;
}): SellerTier {
  const disputeRate = input.disputedOrders / Math.max(input.completedOrders, 1);
  if (disputeRate > 0.1) return { listingLimit: 10, payoutHoldDays: 7 };
  if (input.completedOrders >= 25 && input.kycVerified) return { listingLimit: 500, payoutHoldDays: 1 };
  if (input.completedOrders >= 5) return { listingLimit: 50, payoutHoldDays: 3 };
  return { listingLimit: 10, payoutHoldDays: 7 };
}

/** Buyer reputation drives COD eligibility. */
export function computeBuyerTrust(input: {
  completedOrders: number;
  claimsCount: number;
  codRefusals: number;
}): number {
  const score = 50 + Math.min(input.completedOrders, 20) * 2 - input.claimsCount * 8 - input.codRefusals * 15;
  return Math.round(clamp(score, 0, 100));
}
