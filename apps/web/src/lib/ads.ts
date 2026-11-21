import type { ListingCard } from './types';

export interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string;
  sponsor: string | null;
}

/** Where a banner tap goes: #tag a tag page, category: a catalogue, @handle a shop, https a site. */
export function bannerHref(link: string): string {
  if (link.startsWith('#')) return `/tag/${encodeURIComponent(link.slice(1))}`;
  if (link.startsWith('category:')) return `/c/${encodeURIComponent(link.slice(9))}`;
  if (link.startsWith('@')) return `/${link}`;
  return link.startsWith('https://') ? link : '/';
}

/** Grid and search banners are cropped to 4:5 (1080 × 1350) and shown at exactly that. */
export const BANNER_TILE_RATIO = 4 / 5;

/** A sponsored slot in a grid: a boosted listing (native tile) or a banner shaped as a tile. */
export type GridAd =
  | { type: 'boost'; id: string; boostId: string; listing: ListingCard }
  | { type: 'banner'; id: string; banner: Banner };

export type Slot = { ad: GridAd; item?: undefined } | { item: ListingCard; ad?: undefined };

const FIRST = 4;
const EVERY = 12;

/**
 * Ad frequency rules (§7): position 5, then every 12th, so never adjacent and at most one per
 * two rows at any column count up to 6. A `lead` ad (search, relevant to the query) takes the
 * first row (position 2) and the rest follow 12 apart. Ads only go between real items (never
 * trailing), and a boosted listing already in the results isn't shown twice.
 */
export function placeAds(items: ListingCard[], ads: GridAd[], lead?: GridAd): Slot[] {
  const have = new Set(items.map((i) => i.id));
  const queue = [lead, ...ads].filter(
    (a): a is GridAd => !!a && !(a.type === 'boost' && have.has(a.listing.id)),
  );
  const out: Slot[] = [];
  let next = lead && queue[0] === lead ? 1 : FIRST;
  let i = 0;
  while (i < items.length) {
    if (out.length === next && queue.length) {
      out.push({ ad: queue.shift()! });
      next += EVERY;
      continue;
    }
    out.push({ item: items[i++]! });
  }
  return out;
}

const pending = { banners: new Set<string>(), boosts: new Set<string>() };
const sent = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  const body = { banners: [...pending.banners], boosts: [...pending.boosts] };
  pending.banners.clear();
  pending.boosts.clear();
  if (!body.banners.length && !body.boosts.length) return;
  void fetch('/v1/ads/impressions', {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

/** Queues one viewable impression (once per page load); sent in batches every 3 s and on hide. */
export function reportImpression(ad: GridAd) {
  const key = ad.type === 'boost' ? `x:${ad.boostId}` : `b:${ad.banner.id}`;
  if (sent.has(key)) return;
  sent.add(key);
  if (ad.type === 'boost') pending.boosts.add(ad.boostId);
  else pending.banners.add(ad.banner.id);
  if (pending.banners.size + pending.boosts.size >= 20) flush();
  else timer ??= setTimeout(flush, 3000);
}

if (typeof window !== 'undefined') {
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());
}

export const boostAds = (items: (ListingCard & { boostId?: string })[]): GridAd[] =>
  items
    .filter((l) => l.boostId)
    .map((l) => ({ type: 'boost', id: `boost-${l.id}`, boostId: l.boostId!, listing: l }));

export const bannerAd = (b: Banner): GridAd => ({ type: 'banner', id: `banner-${b.id}`, banner: b });
