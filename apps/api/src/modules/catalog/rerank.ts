/**
 * Re-rank stage (blueprint "Recommendation › The funnel", stage 4): after scoring, enforce
 * diversity and exploration without dropping anything.
 *  - At most 2 items per seller and 3 per category in any window of 10 (MMR-style caps).
 *  - Every 5th slot goes to a fresh listing when one is waiting (exploration for new items:
 *    they earn a test audience, then rise or fall on their own engagement).
 *  - An item that can't fit now is deferred, never removed; order is otherwise the score order.
 */

export interface Candidate {
  id: string;
  sellerId: string;
  category: string;
  /** Published recently with little exposure yet. */
  fresh: boolean;
}

const WINDOW = 10;
const PER_SELLER = 2;
const PER_CATEGORY = 3;
const EXPLORE_EVERY = 5;

export function rerank<T extends Candidate>(scored: T[]): T[] {
  const out: T[] = [];
  const pending = [...scored];
  const fits = (x: T) => {
    const recent = out.slice(-(WINDOW - 1));
    return (
      recent.filter((r) => r.sellerId === x.sellerId).length < PER_SELLER &&
      recent.filter((r) => r.category === x.category).length < PER_CATEGORY
    );
  };
  while (pending.length) {
    const exploreSlot = out.length % EXPLORE_EVERY === EXPLORE_EVERY - 1;
    let i = exploreSlot ? pending.findIndex((x) => x.fresh && fits(x)) : -1;
    if (i < 0) i = pending.findIndex(fits);
    if (i < 0) i = 0;
    out.push(pending.splice(i, 1)[0]!);
  }
  return out;
}

/** Where a sponsored item sits on a feed page: 7th (about one ad per page of 10), never twice. */
export const AD_SLOT = 6;

export function placeAd(ids: string[], ad: string | undefined): string[] {
  if (!ad) return ids;
  const rest = ids.filter((id) => id !== ad);
  return [...rest.slice(0, AD_SLOT), ad, ...rest.slice(AD_SLOT)];
}
