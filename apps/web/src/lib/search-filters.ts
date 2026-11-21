import { formatNpr } from '@pikzu/contracts';

/** Search state that lives in the URL (§6.4): shareable and survives back. */
export type SearchTab = 'top' | 'shops' | 'videos' | 'hashtags';
export type SearchSort = 'relevance' | 'newest' | 'price_asc' | 'price_desc';
export interface SearchState {
  q: string;
  tab: SearchTab;
  category?: string;
  size?: string;
  condition?: string;
  city?: string;
  sort: SearchSort;
  /** Whole rupees. */
  min?: number;
  max?: number;
}

/** Same values as Android SearchScreen. */
export const SORTS: [SearchSort, string][] = [
  ['relevance', 'Best match'],
  ['newest', 'Newest'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
];
export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free size'];
export const CONDITIONS = ['new', 'new_with_tags', 'like_new', 'good', 'fair'];
export const CITIES = [
  'Kathmandu',
  'Lalitpur',
  'Bhaktapur',
  'Pokhara',
  'Chitwan',
  'Butwal',
  'Biratnagar',
  'Dharan',
];
export const PRICE_PRESETS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under Rs 1k', max: 1000 },
  { label: 'Under Rs 2k', max: 2000 },
  { label: 'Rs 2k–5k', min: 2000, max: 5000 },
  { label: 'Rs 5k+', min: 5000 },
];
const TABS: SearchTab[] = ['top', 'shops', 'videos', 'hashtags'];

/** "new_with_tags" → "New with tags". */
export const humanize = (v: string) => v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const int = (v: string | null) => {
  if (v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};

export function parseSearch(params: URLSearchParams): SearchState {
  const tab = params.get('tab') as SearchTab | null;
  const sort = params.get('sort') as SearchSort | null;
  const state: SearchState = {
    q: (params.get('q') ?? '').slice(0, 100),
    tab: tab && TABS.includes(tab) ? tab : 'top',
    sort: sort && SORTS.some(([s]) => s === sort) ? sort : 'relevance',
  };
  for (const key of ['category', 'size', 'condition', 'city'] as const) {
    const v = params.get(key);
    if (v) state[key] = v.slice(0, 60);
  }
  const min = int(params.get('min'));
  const max = int(params.get('max'));
  if (min !== undefined) state.min = min;
  if (max !== undefined) state.max = max;
  return state;
}

/** Only non-default values, in a stable order. */
export function serializeSearch(s: SearchState): string {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.tab !== 'top') p.set('tab', s.tab);
  for (const key of ['category', 'size', 'condition', 'city'] as const) if (s[key]) p.set(key, s[key]!);
  if (s.min !== undefined) p.set('min', String(s.min));
  if (s.max !== undefined) p.set('max', String(s.max));
  if (s.sort !== 'relevance') p.set('sort', s.sort);
  return p.toString();
}

/** API query for GET /search (prices in paisa). */
export function apiSearchParams(s: SearchState, offset: number, limit = 24): URLSearchParams {
  const p = new URLSearchParams({ q: s.q, sort: s.sort, limit: String(limit), offset: String(offset) });
  for (const key of ['category', 'size', 'condition', 'city'] as const) if (s[key]) p.set(key, s[key]!);
  if (s.min !== undefined) p.set('minPrice', String(s.min * 100));
  if (s.max !== undefined) p.set('maxPrice', String(s.max * 100));
  return p;
}

export const filterCount = (s: SearchState) =>
  [
    s.category,
    s.size,
    s.condition,
    s.city,
    s.min ?? s.max,
    s.sort !== 'relevance' ? s.sort : undefined,
  ].filter((v) => v !== undefined).length;

/** "Price", "Under Rs 2,000", "Over Rs 500", "Rs 500–2,000" (Android priceLabel). */
export function priceLabel(min?: number, max?: number): string {
  if (min === undefined && max === undefined) return 'Price';
  if (min === undefined) return `Under ${formatNpr(max! * 100)}`;
  if (max === undefined) return `Over ${formatNpr(min * 100)}`;
  return `${formatNpr(min * 100)}–${formatNpr(max * 100).replace('Rs ', '')}`;
}
