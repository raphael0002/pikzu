/**
 * Keyword screen for listing text, aligned with courier prohibited-items rules
 * (Pathao/NCM) and local counterfeit slang. A hit sends the listing to the human
 * moderation queue; it is never an automatic rejection (e.g. "khukuri" can be a
 * legitimate collectible, but couriers restrict it).
 */
const CATEGORIES: Record<string, readonly string[]> = {
  counterfeit: [
    'first copy',
    'master copy',
    'replica',
    '7a',
    'aaa quality',
    'mirror quality',
    'clone',
    'dupe',
  ],
  drugs: [
    'ganja',
    'charas',
    'cannabis',
    'marijuana',
    'weed',
    'hash oil',
    'mdma',
    'cocaine',
    'heroin',
    'brown sugar',
    'गाँजा',
    'गांजा',
    'चरेस',
  ],
  weapons: [
    'gun',
    'pistol',
    'rifle',
    'airsoft',
    'bullet',
    'ammo',
    'ammunition',
    'khukuri',
    'khukri',
    'knife',
    'sword',
    'taser',
    'pepper spray',
    'explosive',
    'firecracker',
  ],
  tobacco_vape: ['vape', 'e cigarette', 'cigarette', 'tobacco', 'hookah', 'nicotine'],
  alcohol: ['whisky', 'whiskey', 'vodka', 'beer', 'wine', 'rum', 'alcohol', 'रक्सी'],
  wildlife: ['ivory', 'rhino horn', 'tiger skin', 'pangolin', 'yarsagumba', 'red panda'],
  medicines: ['prescription', 'tramadol', 'nitrazepam', 'codeine'],
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Unicode-aware word boundaries: JS \b does not understand Devanagari (letters + combining marks).
const MATCHERS = Object.entries(CATEGORIES).map(([category, terms]) => ({
  category,
  pattern: new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${terms.map(escapeRegex).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
    'u',
  ),
}));

export function normaliseText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[_\-–—.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Returns the prohibited categories mentioned, in a stable order, each at most once. */
export function findProhibitedTerms(...texts: string[]): string[] {
  const haystack = normaliseText(texts.join(' \n '));
  return MATCHERS.filter(({ pattern }) => pattern.test(haystack)).map(({ category }) => category);
}
