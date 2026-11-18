import { assertPaisa, type Paisa } from './money.js';

/**
 * Buyer protection fee: base + lowRate% of the first `tierBreak` + highRate% above it, capped.
 * Rates are expressed in basis points to keep the arithmetic in integers.
 * Sellers keep 100% of the item price.
 */
export interface FeePolicy {
  readonly basePaisa: Paisa;
  readonly tierBreakPaisa: Paisa;
  readonly lowRateBps: number;
  readonly highRateBps: number;
  readonly capPaisa: Paisa;
}

export const DEFAULT_FEE_POLICY: FeePolicy = Object.freeze({
  basePaisa: 2_500, // Rs 25
  tierBreakPaisa: 1_000_000, // Rs 10,000
  lowRateBps: 500, // 5%
  highRateBps: 250, // 2.5%
  capPaisa: 200_000, // Rs 2,000
});

/** Orders whose all-in total is below this may use "Check then pay" COD. */
export const COD_MAX_TOTAL_PAISA: Paisa = 500_000; // Rs 5,000

const BPS = 10_000;

export function computeProtectionFee(itemPaisa: Paisa, policy: FeePolicy = DEFAULT_FEE_POLICY): Paisa {
  assertPaisa(itemPaisa, 'itemPaisa');
  if (itemPaisa === 0) throw new RangeError('itemPaisa must be positive');

  const low = Math.min(itemPaisa, policy.tierBreakPaisa);
  const high = Math.max(0, itemPaisa - policy.tierBreakPaisa);
  const numerator = low * policy.lowRateBps + high * policy.highRateBps; // paisa × bps
  const percentagePart = Math.floor((numerator + BPS / 2) / BPS); // round half-up
  return Math.min(policy.basePaisa + percentagePart, policy.capPaisa);
}

export interface OrderQuote {
  itemPaisa: Paisa;
  protectionFeePaisa: Paisa;
  deliveryFeePaisa: Paisa;
  totalPaisa: Paisa;
}

/** The all-in price the buyer sees before any tap; never changes after confirmation. */
export function quoteOrder(
  input: { itemPaisa: Paisa; deliveryPaisa: Paisa },
  policy: FeePolicy = DEFAULT_FEE_POLICY,
): OrderQuote {
  assertPaisa(input.deliveryPaisa, 'deliveryPaisa');
  const protectionFeePaisa = computeProtectionFee(input.itemPaisa, policy);
  return {
    itemPaisa: input.itemPaisa,
    protectionFeePaisa,
    deliveryFeePaisa: input.deliveryPaisa,
    totalPaisa: input.itemPaisa + protectionFeePaisa + input.deliveryPaisa,
  };
}

export function isCodEligible(input: {
  totalPaisa: Paisa;
  categoryCodAllowed: boolean;
  buyerCodEligible: boolean;
}): boolean {
  return input.categoryCodAllowed && input.buyerCodEligible && input.totalPaisa < COD_MAX_TOTAL_PAISA;
}
