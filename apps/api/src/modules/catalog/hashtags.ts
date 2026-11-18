/**
 * Hashtags engine, pure parts: extraction from what sellers write and suggestions while they sell.
 * Storage, trending and per-tag feeds live in HashtagService (catalog module).
 */

const TAG = /#([\p{L}\p{M}\p{N}_]{1,40})/gu;
const MAX_TAGS = 10;
const MAX_LEN = 30;

/** Tags in order of first appearance: NFKC + lowercase, de-duplicated, no numbers-only tags, ≤10. */
export function extractHashtags(...texts: string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    for (const m of text.normalize('NFKC').matchAll(TAG)) {
      const tag = m[1]!.toLowerCase();
      if (tag.length > MAX_LEN || /^\d+$/.test(tag) || out.includes(tag)) continue;
      out.push(tag);
      if (out.length === MAX_TAGS) return out;
    }
  }
  return out;
}

const STOP = new Set([
  'the',
  'and',
  'for',
  'with',
  'new',
  'used',
  'size',
  'free',
  'original',
  'brand',
  'like',
  'good',
  'sale',
]);
const COLOURS = new Set([
  'red',
  'blue',
  'black',
  'white',
  'green',
  'yellow',
  'pink',
  'purple',
  'brown',
  'grey',
  'gray',
  'orange',
  'beige',
  'navy',
]);
const BRAND_WORDS = new Set([
  'nike',
  'adidas',
  'puma',
  'levis',
  'zara',
  'apple',
  'iphone',
  'samsung',
  'xiaomi',
  'redmi',
  'sony',
  'jbl',
  'dell',
  'hp',
  'lenovo',
  'casio',
  'vans',
  'converse',
  'goldstar',
]);

const CATEGORY_TAGS: Record<string, string[]> = {
  'thrift-ethnic': ['fashion', 'ootd', 'ethnicwear'],
  'sneakers-streetwear': ['sneakers', 'streetwear', 'kicks'],
  'phones-laptops': ['phones', 'gadgets', 'tech'],
  'electronics-gadgets': ['gadgets', 'tech', 'electronics'],
  'home-living': ['homedecor', 'home'],
  'beauty-personal-care': ['beauty', 'skincare'],
  'bags-accessories': ['accessories', 'bags'],
  'sports-outdoors': ['sports', 'fitness'],
  'kids-toys': ['kids', 'toys'],
  'books-exam': ['books', 'study'],
};

/**
 * Tags to offer while listing: the brand and the product name from the title, the category's
 * common tags, then tags that are popular right now. No repeats, at most 8.
 */
export function suggestHashtags(
  title: string,
  categorySlug: string | undefined,
  popular: string[] = [],
): string[] {
  const words = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const brand = words.filter((w) => BRAND_WORDS.has(w));
  const rest = words.filter((w) => !BRAND_WORDS.has(w) && !COLOURS.has(w) && !STOP.has(w));
  const out: string[] = [...brand];
  if (rest.length >= 2 && rest.length <= 4) out.push(rest.join(''));
  out.push(...rest.filter((w) => w.length >= 4 && !/^\d+$/.test(w)));
  out.push(...(categorySlug ? (CATEGORY_TAGS[categorySlug] ?? []) : []));
  out.push(...popular);
  return [...new Set(out)].filter((t) => t.length <= MAX_LEN).slice(0, 8);
}
