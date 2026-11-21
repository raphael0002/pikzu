import { formatNpr } from '@pikzu/contracts';

/** Same bounds as the API and Android: at least 30 % of asking, at most asking − Rs 1. */
export const MIN_OFFER_RATIO = 0.3;
export const MAX_BUNDLE = 5;

export function offerRange(askingPaisa: number): [number, number] {
  return [Math.ceil(askingPaisa * MIN_OFFER_RATIO), askingPaisa - 100];
}

/** Why an offer can't be sent, in words the buyer can act on; null when it can. */
export function offerProblem(amountPaisa: number | null, askingPaisa: number): string | null {
  const [min] = offerRange(askingPaisa);
  if (amountPaisa === null || !Number.isFinite(amountPaisa) || amountPaisa <= 0) return 'Enter an amount';
  if (amountPaisa >= askingPaisa) return "That's full price — just buy it";
  if (amountPaisa < min) return `Offer at least ${formatNpr(min)}`;
  return null;
}

/** 10 / 15 / 20 % off, rounded to Rs 10, kept only when inside the range. */
export function offerSuggestions(askingPaisa: number): { pct: number; paisa: number }[] {
  const [min, max] = offerRange(askingPaisa);
  return [10, 15, 20]
    .map((pct) => ({ pct, paisa: Math.round((askingPaisa * (1 - pct / 100)) / 1000) * 1000 }))
    .filter((s) => s.paisa >= min && s.paisa <= max);
}
