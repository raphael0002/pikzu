/**
 * Reciprocal rank fusion (blueprint "Search › Retrieval and ranking"): merges ranked lists from
 * different retrievers (Meilisearch keywords + Postgres trigram similarity) without comparing
 * their incompatible scores. Each item scores sum(1 / (k + rank)); k = 60 is the usual constant.
 * Ties keep first-seen order, so a single list comes back unchanged.
 */
export function rrf(lists: string[][], k = 60): string[] {
  const score = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, rank) => score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1)));
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
