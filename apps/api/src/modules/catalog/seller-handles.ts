/** Shop handles: 3-24 lowercase letters, digits or underscores (same rule as CreateSellerDto). */
export const HANDLE_RE = /^[a-z0-9_]{3,24}$/;

/** Words a shop handle may not contain: they would pass the shop off as Pikzu or its staff. */
const IMPERSONATION = /pikzu|admin|support|official|moderator|helpdesk|verified/;

/** True when [handle] contains a word only Pikzu may use. */
export function impersonates(handle: string): boolean {
  return IMPERSONATION.test(handle.replace(/_/g, ''));
}

/** Short, recognisable city codes for handle suggestions (e.g. thrift_ktm). */
const CITY_CODES: Record<string, string> = {
  kathmandu: 'ktm',
  lalitpur: 'ltp',
  patan: 'ltp',
  bhaktapur: 'bkt',
  pokhara: 'pkr',
  chitwan: 'ctw',
  bharatpur: 'btp',
  biratnagar: 'brt',
  butwal: 'btw',
  dharan: 'drn',
  birgunj: 'bgj',
  nepalgunj: 'npj',
  hetauda: 'htd',
  janakpur: 'jnk',
  dhangadhi: 'dhg',
};

/** "QA Closet!" → "qa_closet"; accents dropped; non-Latin names give "". */
export function slugifyHandle(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 20)
    .replace(/_+$/g, '');
}

/**
 * Professional handle ideas from a shop name, best first: the plain name, then with the city
 * code, "_np", "_store", "_shop", "_official", and finally a short number. Callers filter out
 * taken and reserved ones.
 */
export function handleCandidates(name: string, city?: string, rand: () => number = Math.random): string[] {
  let base = slugifyHandle(name);
  if (base.length < 3) base = base ? `${base}_shop` : 'shop';
  const code = city ? CITY_CODES[city.trim().toLowerCase()] : undefined;
  const fit = (suffix: string) => `${base.slice(0, 24 - suffix.length).replace(/_+$/g, '')}${suffix}`;
  const ideas = [
    base,
    code ? fit(`_${code}`) : null,
    fit('_np'),
    fit('_store'),
    fit('_shop'),
    fit('_np_store'),
    fit(`_${10 + Math.floor(rand() * 90)}`),
    fit(`_${100 + Math.floor(rand() * 900)}`),
  ];
  return [...new Set(ideas.filter((h): h is string => !!h && HANDLE_RE.test(h) && !impersonates(h)))];
}
