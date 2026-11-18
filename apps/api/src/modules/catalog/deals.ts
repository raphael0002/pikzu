/**
 * Deals on a listing: a sale price (optionally until a date) and an optional promo code for a
 * percentage off. Prices stay integer paisa; checkout computes them here, never from the client.
 */
export interface DealFields {
  pricePaisa: number;
  salePricePaisa: number | null;
  saleEndsAt: Date | null;
}

const MIN_PRICE_PAISA = 100;

export function saleActive(
  l: Pick<DealFields, 'pricePaisa' | 'salePricePaisa' | 'saleEndsAt'>,
  now = new Date(),
) {
  return (
    l.salePricePaisa !== null && l.salePricePaisa < l.pricePaisa && (!l.saleEndsAt || l.saleEndsAt > now)
  );
}

/** What the item costs right now, before any promo code. */
export function priceNow(
  l: Pick<DealFields, 'pricePaisa' | 'salePricePaisa' | 'saleEndsAt'>,
  now = new Date(),
) {
  return saleActive(l, now) ? l.salePricePaisa! : l.pricePaisa;
}

export const normalizeCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, '');

/** A sale ending within this window is a Deal: featured on Explore with a countdown. */
export const DEAL_WINDOW_MS = 3 * 86_400_000;

export function isDeal(
  l: Pick<DealFields, 'pricePaisa' | 'salePricePaisa' | 'saleEndsAt'>,
  now = new Date(),
) {
  return (
    saleActive(l, now) && l.saleEndsAt !== null && l.saleEndsAt.getTime() - now.getTime() <= DEAL_WINDOW_MS
  );
}

export interface PromoRule {
  /** null: platform-funded (any shop); otherwise only this shop's items. */
  sellerId: string | null;
  /** Optional: only this listing. */
  listingId: string | null;
  kind: 'percent' | 'amount';
  /** Percent (1-90) or paisa off. */
  value: number;
  maxDiscountPaisa: number | null;
  minOrderPaisa: number;
  firstOrderOnly: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  perUserLimit: number;
  uses: number;
  active: boolean;
}

export type PromoReason =
  | 'PROMO_INVALID'
  | 'PROMO_NOT_STARTED'
  | 'PROMO_EXPIRED'
  | 'PROMO_USED_UP'
  | 'PROMO_ALREADY_USED'
  | 'PROMO_MIN_ORDER'
  | 'PROMO_FIRST_ORDER'
  | 'PROMO_NOT_FOR_ITEMS';

/** "10% off (up to Rs 300) on orders over Rs 1,000 · first order" for an offer chip. */
export function offerLabel(p: {
  kind: string;
  value: number;
  maxDiscountPaisa: number | null;
  minOrderPaisa: number;
  firstOrderOnly: boolean;
}): string {
  const rs = (paisa: number) => `Rs ${(paisa / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const off =
    p.kind === 'percent'
      ? `${p.value}% off${p.maxDiscountPaisa ? ` (up to ${rs(p.maxDiscountPaisa)})` : ''}`
      : `${rs(p.value)} off`;
  return [
    off + (p.minOrderPaisa > 0 ? ` on orders over ${rs(p.minOrderPaisa)}` : ''),
    p.firstOrderOnly ? 'first order' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const PROMO_MESSAGES: Record<PromoReason, string> = {
  PROMO_INVALID: 'This promo code is not valid',
  PROMO_NOT_STARTED: 'This promo code is not active yet',
  PROMO_EXPIRED: 'This promo code has expired',
  PROMO_USED_UP: 'This promo code has been fully used',
  PROMO_ALREADY_USED: "You've already used this promo code",
  PROMO_MIN_ORDER: 'Your order is below the minimum for this code',
  PROMO_FIRST_ORDER: 'This code is for your first order only',
  PROMO_NOT_FOR_ITEMS: "This code doesn't apply to these items",
};

/**
 * How much a promo takes off this order, or why it doesn't apply. [items] are the order's
 * items at today's price; the discount never makes any item cost less than Rs 1.
 */
export function evalPromo(
  promo: PromoRule,
  ctx: {
    now: Date;
    sellerId: string;
    items: { listingId: string; pricePaisa: number }[];
    buyerOrders: number;
    buyerUses: number;
  },
): { ok: true; discountPaisa: number; eligible: string[] } | { ok: false; reason: PromoReason } {
  if (!promo.active) return { ok: false, reason: 'PROMO_INVALID' };
  if (promo.startsAt && promo.startsAt > ctx.now) return { ok: false, reason: 'PROMO_NOT_STARTED' };
  if (promo.endsAt && promo.endsAt <= ctx.now) return { ok: false, reason: 'PROMO_EXPIRED' };
  if (promo.maxUses !== null && promo.uses >= promo.maxUses) return { ok: false, reason: 'PROMO_USED_UP' };
  if (ctx.buyerUses >= promo.perUserLimit) return { ok: false, reason: 'PROMO_ALREADY_USED' };
  if (promo.firstOrderOnly && ctx.buyerOrders > 0) return { ok: false, reason: 'PROMO_FIRST_ORDER' };
  if (promo.sellerId && promo.sellerId !== ctx.sellerId) return { ok: false, reason: 'PROMO_NOT_FOR_ITEMS' };
  const eligible = ctx.items.filter((i) => !promo.listingId || i.listingId === promo.listingId);
  if (!eligible.length) return { ok: false, reason: 'PROMO_NOT_FOR_ITEMS' };
  const subtotal = eligible.reduce((s, i) => s + i.pricePaisa, 0);
  if (subtotal < promo.minOrderPaisa) return { ok: false, reason: 'PROMO_MIN_ORDER' };
  let off = promo.kind === 'percent' ? Math.round((subtotal * promo.value) / 100) : promo.value;
  if (promo.maxDiscountPaisa !== null) off = Math.min(off, promo.maxDiscountPaisa);
  off = Math.min(off, subtotal - eligible.length * MIN_PRICE_PAISA);
  return { ok: true, discountPaisa: Math.max(0, off), eligible: eligible.map((i) => i.listingId) };
}

/** A seller-facing problem with the deal fields, or null. */
export function saleProblem(l: { pricePaisa: number; salePricePaisa?: number | null }): string | null {
  if (l.salePricePaisa !== null && l.salePricePaisa !== undefined && l.salePricePaisa >= l.pricePaisa)
    return 'The sale price must be lower than the price';
  return null;
}
