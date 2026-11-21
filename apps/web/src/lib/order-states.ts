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

/** The 5-step tracker (Android): Paid → Packed → Shipped → Delivered → Done. */
export const TRACKER = ['Paid', 'Packed', 'Shipped', 'Delivered', 'Done'] as const;

/** Index of the current tracker step, or -1 before payment / for cancelled and refunded. */
export function trackerStep(state: string, paymentMethod?: string): number {
  switch (state) {
    case 'CREATED':
      return paymentMethod === 'cod' ? 0 : -1;
    case 'PAID_HELD':
      return 0;
    case 'READY_FOR_PICKUP':
      return 1;
    case 'IN_TRANSIT':
      return 2;
    case 'DELIVERED':
    case 'DISPUTED':
      return 3;
    case 'RELEASED':
      return 4;
    default:
      return -1;
  }
}

/** Step labels: with COD the first step reads "Confirmed". */
export const trackerLabels = (paymentMethod?: string) =>
  TRACKER.map((l, i) => (i === 0 && paymentMethod === 'cod' ? 'Confirmed' : l));

export type StateTone = 'good' | 'progress' | 'danger' | 'muted';
export function stateTone(state: string): StateTone {
  if (state === 'RELEASED' || state === 'PAID_HELD') return 'good';
  if (state === 'DISPUTED') return 'danger';
  if (state === 'CANCELLED' || state === 'REFUNDED') return 'muted';
  return 'progress';
}

export const isOpenOrder = (state: string) => !['RELEASED', 'REFUNDED', 'CANCELLED'].includes(state);

/** "esewa" → "eSewa" (never the raw value). */
export const paymentName = (m: string) =>
  ({ esewa: 'eSewa', khalti: 'Khalti', connectips: 'ConnectIPS', cod: 'Cash on delivery' })[m] ?? m;

/** Weight presets for Book pickup (kg). */
export const PICKUP_WEIGHTS = [0.5, 1, 2, 5] as const;

const COURIERS: Record<string, string> = {
  pathao: 'Pathao',
  ncm: 'Nepal Can Move (NCM)',
  upaya: 'Upaya City Cargo',
};
/** Display name for a courier code (the API sends `courierName` for couriers ops add later). */
export const courierName = (c: string) =>
  COURIERS[c] ?? c.replace(/[_-]+/g, ' ').replace(/(^|\s)\w/g, (m) => m.toUpperCase());
