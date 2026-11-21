const KEY = 'pz:recentSearches';

/** Last 8 searches on this device (Search → Recent, with Clear). */
export function recentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(q: string) {
  const t = q.trim();
  if (!t) return;
  const next = [t, ...recentSearches().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
  localStorage.setItem(KEY, JSON.stringify(next));
}

export function clearSearches() {
  localStorage.removeItem(KEY);
}
