import {
  Armchair,
  Baby,
  BookOpen,
  Footprints,
  Headphones,
  LayoutGrid,
  Shirt,
  Smartphone,
  Sparkles,
  Trophy,
  Watch,
  type LucideIcon,
} from 'lucide-react';
import type { ListingCard } from './types';

/** Same rules as Android `categoryIcon()` (Components.kt). */
export function categoryIcon(slug: string): LucideIcon {
  const has = (...k: string[]) => k.some((x) => slug.includes(x));
  if (has('thrift', 'ethnic', 'fashion')) return Shirt;
  if (has('sneaker', 'shoe', 'street')) return Footprints;
  if (has('phone', 'laptop')) return Smartphone;
  if (has('electronic', 'gadget')) return Headphones;
  if (has('home')) return Armchair;
  if (has('beauty')) return Sparkles;
  if (has('bag', 'accessor')) return Watch;
  if (has('sport')) return Trophy;
  if (has('kid', 'toy')) return Baby;
  if (has('book')) return BookOpen;
  return LayoutGrid;
}

/** Category tile tints, in Android's order (CATEGORY_TINTS). */
export const CATEGORY_TINTS = ['bg-pink', 'bg-sky', 'bg-accent', 'bg-lilac'] as const;

/** Java String.hashCode, so tile ratios match Android's staggered grid for the same id. */
function javaHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

/** Width / height per listing (Android `tileRatio`): a stable Pinterest rhythm. */
const RATIOS = [3 / 4, 4 / 5, 2 / 3, 1, 3 / 4, 5 / 6];
export const tileRatio = (id: string) => RATIOS[(javaHash(id) & 0x7fffffff) % RATIOS.length]!;

export const listingHref = (l: Pick<ListingCard, 'slug' | 'seller'>) => `/@${l.seller.handle}/${l.slug}`;
