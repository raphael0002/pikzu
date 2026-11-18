/** Buyer-facing wording for order states. Colours: green = done/protected, amber = in progress, red = dispute. */
export const STATE_LABEL: Record<string, string> = {
  CREATED: 'Waiting for payment',
  PAYMENT_PENDING: 'Waiting for payment',
  PAID_HELD: 'Paid — held safely',
  READY_FOR_PICKUP: 'Packed, awaiting pickup',
  IN_TRANSIT: 'On the way',
  DELIVERED: 'Delivered — check your item',
  RELEASED: 'Completed',
  DISPUTED: 'Claim under review',
  REFUNDED: 'Refunded',
  CANCELLED: 'Cancelled',
};

/** Cash on delivery ships straight away (the buyer pays the courier), so CREATED isn't "waiting". */
export function stateLabel(state: string, paymentMethod?: string): string {
  if (state === 'CREATED' && paymentMethod === 'cod') return 'Confirmed — pay on delivery';
  return STATE_LABEL[state] ?? state;
}

export const TIMELINE = ['PAID_HELD', 'IN_TRANSIT', 'DELIVERED', 'RELEASED'] as const;
export const TIMELINE_LABEL: Record<(typeof TIMELINE)[number], string> = {
  PAID_HELD: 'Paid',
  IN_TRANSIT: 'Picked up',
  DELIVERED: 'Delivered',
  RELEASED: 'Released',
};

/** "13h 05m" until the claim window closes, or null when passed. */
export function timeLeft(until: string | null, now = Date.now()): string | null {
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}
