/** Pure price helpers (shared by components and tests). */
export interface Priced {
  pricePaisa: number;
  salePricePaisa?: number | null;
}

/** What it costs now: the sale price while a sale runs, otherwise the regular price. */
export const priceNow = (l: Priced) => l.salePricePaisa ?? l.pricePaisa;

/** 20 for a sale 20 % below the regular price; null when there is no sale. Matches the app. */
export function percentOff(l: Priced): number | null {
  const sale = l.salePricePaisa;
  if (sale === null || sale === undefined || sale >= l.pricePaisa) return null;
  return Math.round(((l.pricePaisa - sale) * 100) / l.pricePaisa);
}

/** Map pins and stats: "Rs 950", "Rs 1.2k", "Rs 1.5L" (lakh). */
export function compactNpr(paisa: number): string {
  const r = paisa / 100;
  if (r >= 100_000) return `Rs ${(r / 100_000).toFixed(r >= 1_000_000 ? 0 : 1).replace(/\.0$/, '')}L`;
  if (r >= 1_000) return `Rs ${(r / 1_000).toFixed(r >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return `Rs ${Math.round(r)}`;
}

/** Counts: 950, 1.2k, 12k, 1.5M. */
export function compactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return String(n);
}

/** "Sale ends in 5 h" / "in 2 days"; null when the sale is open-ended or over. */
export function saleEndsLabel(endsAt: string | null | undefined, now = Date.now()): string | null {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return null;
  if (ms < 3_600_000) return `Sale ends in ${Math.max(1, Math.floor(ms / 60_000))} min`;
  if (ms < 86_400_000) return `Sale ends in ${Math.floor(ms / 3_600_000)} h`;
  const days = Math.floor(ms / 86_400_000);
  return `Sale ends in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "5h 12m" / "2d 4h" / "12m 05s" for live countdowns. */
export function countdown(ms: number): string {
  if (ms <= 0) return 'Ended';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3_600);
  const m = Math.floor((s % 3_600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}
