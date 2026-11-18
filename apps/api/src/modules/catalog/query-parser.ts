/**
 * Query understanding (blueprint "Search › Query pipeline", steps 1–5), as a pure function so it is
 * fast (no I/O) and fully unit-tested. Before anything is retrieved, a shopper's words become:
 * structured filters (price, size, colour, brand, condition), an intent (product / @shop / #tag),
 * a soft category hint, and expansions that bridge English, Romanized Nepali and Devanagari.
 * Retrieval then searches the leftover keywords plus the expansions; filters narrow, hints boost.
 */

export type QueryIntent = 'product' | 'shop' | 'hashtag';

export interface ParsedQuery {
  raw: string;
  /** Keywords left after filters were lifted out (what the text index should match). */
  text: string;
  intent: QueryIntent;
  handle?: string;
  hashtag?: string;
  minPricePaisa?: number;
  maxPricePaisa?: number;
  size?: string;
  color?: string;
  brand?: string;
  condition?: 'new' | 'new_with_tags' | 'like_new' | 'good' | 'fair';
  /** Extra words that mean the same thing (jutta → shoes); added to retrieval, never shown. */
  expansions: string[];
  /** Most likely category; used to boost ranking, not to filter (avoids zero-result traps). */
  categoryHint?: string;
}

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

/** Same lexicon, as Meilisearch synonyms (one-way: what buyers type → what sellers write). */
export function searchSynonyms(): Record<string, string[]> {
  return { ...LEXICON };
}

/** Romanized and Devanagari Nepali (and common spellings) → words sellers actually write. */
const LEXICON: Record<string, string[]> = {
  jutta: ['shoes', 'sneakers'],
  jutto: ['shoes', 'sneakers'],
  जुत्ता: ['shoes', 'sneakers'],
  chappal: ['sandals', 'slippers'],
  चप्पल: ['sandals', 'slippers'],
  kapada: ['clothes'],
  luga: ['clothes'],
  लुगा: ['clothes'],
  jhola: ['bag', 'backpack'],
  झोला: ['bag', 'backpack'],
  ghadi: ['watch'],
  घडी: ['watch'],
  mobile: ['phone', 'smartphone'],
  मोबाइल: ['phone', 'smartphone'],
  sari: ['saree'],
  साडी: ['saree'],
  कुर्ता: ['kurta'],
  chashma: ['sunglasses', 'glasses'],
  topi: ['cap', 'hat'],
  kitab: ['book'],
  किताब: ['book'],
  khelauna: ['toy'],
  sneaker: ['sneakers'],
  tee: ['tshirt', 't-shirt'],
  tshirt: ['t-shirt', 'tee'],
  hoodie: ['hoody', 'sweatshirt'],
  earphone: ['earbuds', 'headphones'],
  earphones: ['earbuds', 'headphones'],
  laptop: ['notebook'],
};

/** Word → category slug (soft hint for ranking). */
const CATEGORY_WORDS: Record<string, string> = {};
const hint = (slug: string, words: string[]) => words.forEach((w) => (CATEGORY_WORDS[w] = slug));
hint('sneakers-streetwear', [
  'shoes',
  'shoe',
  'sneakers',
  'sneaker',
  'jutta',
  'jutto',
  'जुत्ता',
  'chappal',
  'sandals',
  'boots',
  'hoodie',
  'streetwear',
  'cap',
]);
hint('thrift-ethnic', [
  'kurta',
  'kurti',
  'saree',
  'sari',
  'lehenga',
  'dress',
  'jacket',
  'jeans',
  'skirt',
  'top',
  'clothes',
  'kapada',
  'luga',
  'cardigan',
  'sweater',
  'shirt',
]);
hint('phones-laptops', [
  'phone',
  'mobile',
  'smartphone',
  'iphone',
  'samsung',
  'redmi',
  'laptop',
  'macbook',
  'ipad',
  'tablet',
  'pc',
  'gpu',
  'ssd',
  'मोबाइल',
]);
hint('electronics-gadgets', [
  'earbuds',
  'airpods',
  'headphones',
  'headphone',
  'earphone',
  'speaker',
  'smartwatch',
  'camera',
  'ps5',
  'playstation',
  'xbox',
  'tv',
]);
hint('home-living', ['sofa', 'chair', 'table', 'bed', 'lamp', 'curtain', 'kitchen', 'fridge', 'decor']);
hint('beauty-personal-care', ['skincare', 'makeup', 'lipstick', 'perfume', 'serum', 'sunscreen', 'trimmer']);
hint('bags-accessories', [
  'bag',
  'handbag',
  'backpack',
  'jhola',
  'wallet',
  'watch',
  'ghadi',
  'sunglasses',
  'belt',
  'jewellery',
]);
hint('sports-outdoors', [
  'cycle',
  'bicycle',
  'football',
  'cricket',
  'bat',
  'racket',
  'tent',
  'trekking',
  'dumbbell',
]);
hint('kids-toys', ['toy', 'toys', 'khelauna', 'stroller', 'baby']);
hint('books-exam', ['book', 'books', 'kitab', 'novel', 'notes']);

const COLORS: Record<string, string> = {
  red: 'red',
  blue: 'blue',
  black: 'black',
  white: 'white',
  green: 'green',
  yellow: 'yellow',
  pink: 'pink',
  purple: 'purple',
  brown: 'brown',
  grey: 'grey',
  gray: 'grey',
  orange: 'orange',
  beige: 'beige',
  navy: 'navy',
  maroon: 'maroon',
  cream: 'cream',
  silver: 'silver',
  gold: 'gold',
  rato: 'red',
  nilo: 'blue',
  kalo: 'black',
  seto: 'white',
  hariyo: 'green',
  pahelo: 'yellow',
  gulabi: 'pink',
  रातो: 'red',
  निलो: 'blue',
  कालो: 'black',
  सेतो: 'white',
  हरियो: 'green',
};

/** Brands sellers list most; product names imply their brand (airpods → apple). */
const BRANDS: Record<string, string> = {
  nike: 'nike',
  adidas: 'adidas',
  puma: 'puma',
  reebok: 'reebok',
  'new balance': 'new balance',
  converse: 'converse',
  vans: 'vans',
  levis: 'levis',
  "levi's": 'levis',
  zara: 'zara',
  'h&m': 'h&m',
  uniqlo: 'uniqlo',
  goldstar: 'goldstar',
  caliber: 'caliber',
  apple: 'apple',
  iphone: 'apple',
  airpods: 'apple',
  macbook: 'apple',
  ipad: 'apple',
  samsung: 'samsung',
  galaxy: 'samsung',
  xiaomi: 'xiaomi',
  redmi: 'xiaomi',
  oneplus: 'oneplus',
  realme: 'realme',
  vivo: 'vivo',
  oppo: 'oppo',
  sony: 'sony',
  jbl: 'jbl',
  boat: 'boat',
  dell: 'dell',
  hp: 'hp',
  lenovo: 'lenovo',
  asus: 'asus',
  acer: 'acer',
  canon: 'canon',
  nikon: 'nikon',
  casio: 'casio',
  fossil: 'fossil',
};

const SIZES = new Set(['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', '2xl', '3xl']);

const NUM = String.raw`(\d+(?:\.\d+)?)\s*(k|lakhs?|lac)?`;
const RS = String.raw`(?:rs\.?\s*|npr\s*|रु\.?\s*)?`;

function amount(n: string, unit: string | undefined): number {
  const mult = unit === 'k' ? 1_000 : unit ? 100_000 : 1;
  return Math.round(Number(n) * mult * 100); // rupees → paisa
}

function normalise(raw: string): string {
  let s = raw.normalize('NFKC').toLowerCase();
  s = s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  // Keep letters (Latin + Devanagari incl. vowel signs), digits, and the few symbols queries use.
  // eslint-disable-next-line no-misleading-character-class -- the whole Devanagari block, vowel signs included, on purpose
  s = s.replace(/[^a-z0-9\u0900-\u097F#@&'.\-+<>_\s]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function parseQuery(raw: string): ParsedQuery {
  let s = normalise(raw);
  const out: ParsedQuery = { raw, text: '', intent: 'product', expansions: [] };

  if (/^@[a-z0-9_.]{2,30}$/.test(s)) return { ...out, intent: 'shop', handle: s.slice(1), text: s.slice(1) };
  if (/^#[\p{L}\p{N}_]{1,30}$/u.test(s))
    return { ...out, intent: 'hashtag', hashtag: s.slice(1), text: s.slice(1) };

  const take = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    const m = re.exec(s);
    if (m) {
      fn(m);
      s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
    }
  };

  // Price: ranges first, then upper and lower bounds (English, Romanized and Devanagari Nepali).
  take(new RegExp(String.raw`${RS}${NUM}\s*(?:-|to|dekhi)\s*${RS}${NUM}`), (m) => {
    out.minPricePaisa = amount(m[1]!, m[2]);
    out.maxPricePaisa = amount(m[3]!, m[4]);
  });
  take(new RegExp(String.raw`(?:under|below|less than|upto|up to|max|within|<)\s*${RS}${NUM}`), (m) => {
    out.maxPricePaisa = amount(m[1]!, m[2]);
  });
  take(new RegExp(String.raw`${RS}${NUM}\s*(?:bhanda kam|bhanda sasto|भन्दा कम|or less|and below)`), (m) => {
    out.maxPricePaisa = amount(m[1]!, m[2]);
  });
  take(new RegExp(String.raw`(?:above|over|more than|from|min|>)\s*${RS}${NUM}`), (m) => {
    out.minPricePaisa = amount(m[1]!, m[2]);
  });
  take(new RegExp(String.raw`${RS}${NUM}\s*(?:bhanda badi|भन्दा बढी|or more|and above|\+)`), (m) => {
    out.minPricePaisa = amount(m[1]!, m[2]);
  });

  // Condition (before brands: "brand new" is not a brand).
  take(/(?:^|\s)(?:brand new|sealed|bilkul naya)(?=\s|$)/, () => (out.condition = 'new'));
  take(/(?:^|\s)(?:new with tags?|nwt)(?=\s|$)/, () => (out.condition = 'new_with_tags'));
  take(/(?:^|\s)(?:like new|barely used)(?=\s|$)/, () => (out.condition = 'like_new'));

  // Size.
  take(
    /(?:^|\s)size\s+([a-z0-9.]{1,6})(?=\s|$)/,
    (m) => (out.size = /\d/.test(m[1]!) ? m[1]! : m[1]!.toUpperCase()),
  );
  take(/(?:^|\s)(?:eu|uk|us)\s?(\d{1,2}(?:\.5)?)(?=\s|$)/, (m) => (out.size ??= m[1]!));
  take(/(?:^|\s)free size(?=\s|$)/, () => (out.size ??= 'Free size'));

  const tokens = s.split(' ').filter(Boolean);
  const kept: string[] = [];
  for (const tok of tokens) {
    if (!out.size && SIZES.has(tok) && tokens.length > 1) {
      out.size = tok.toUpperCase();
      continue;
    }
    if (!out.color && COLORS[tok]) {
      out.color = COLORS[tok];
      continue;
    }
    kept.push(tok);
  }
  out.text = kept.join(' ');

  const brandKey = Object.keys(BRANDS)
    .sort((a, b) => b.length - a.length)
    .find((b) => ` ${out.text} `.includes(` ${b} `));
  if (brandKey) out.brand = BRANDS[brandKey];

  const expansions = new Set<string>();
  for (const tok of kept) {
    for (const e of LEXICON[tok] ?? []) if (!kept.includes(e)) expansions.add(e);
    if (!out.categoryHint && CATEGORY_WORDS[tok]) out.categoryHint = CATEGORY_WORDS[tok];
  }
  out.expansions = [...expansions];
  return out;
}
