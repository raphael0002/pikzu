import type { ListingCard } from './types';

const KEY = 'pz:recentlyViewed';

/** Last 20 items opened on this device (Explore "Recently viewed"; cleared from Account). */
export function recentlyViewed(): ListingCard[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as ListingCard[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function rememberViewed(card: ListingCard) {
  const slim = { ...card, description: '', specs: {} };
  const next = [slim, ...recentlyViewed().filter((c) => c.id !== card.id)].slice(0, 20);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: not worth surfacing.
  }
}

export function clearViewed() {
  localStorage.removeItem(KEY);
}
