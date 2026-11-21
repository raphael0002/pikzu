import { z } from 'zod';

/**
 * Admin list paging: `?q&limit&offset&sort&dir` → `{ total, items }`.
 * `sort` is restricted to the keys the endpoint maps to an index-friendly orderBy.
 */
export const pageFields = {
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  dir: z.enum(['asc', 'desc']).default('desc'),
};

export function pageQuery<S extends readonly [string, ...string[]]>(sorts: S) {
  return z.object({ ...pageFields, sort: z.enum(sorts).optional() });
}

export type Dir = 'asc' | 'desc';

/** `{ total, items }` from a findMany/count pair run in parallel. */
export async function paged<T>(
  rows: Promise<T[]>,
  count: Promise<number>,
): Promise<{ total: number; items: T[] }> {
  const [items, total] = await Promise.all([rows, count]);
  return { total, items };
}

/** Case-insensitive `contains` for Prisma string filters. */
export const ilike = (term: string) => ({ contains: term, mode: 'insensitive' as const });

/** `?status=` over an enum plus `all`. Undefined keeps the endpoint's default (often the open queue). */
export const statusOrAll = <S extends string>(values: readonly S[]) =>
  z.enum([...values, 'all'] as (S | 'all')[]).optional();

/** Tab badges `{ all, <value>: n }` from a Prisma `groupBy({ by: [field], _count: true })`; every value present. */
export function tally<S extends string>(
  groups: readonly { _count: number }[],
  field: string,
  values: readonly S[],
): Record<S | 'all', number> {
  const out = Object.fromEntries([...values, 'all'].map((v) => [v, 0])) as Record<S | 'all', number>;
  for (const g of groups) {
    const key = String((g as unknown as Record<string, unknown>)[field]) as S;
    out[key] = (out[key] ?? 0) + g._count;
    out.all += g._count;
  }
  return out;
}

/** `{ [key]: dir }` typed so Prisma accepts it as an orderBy for any of the allowed keys. */
export const sortBy = <K extends string>(key: K, dir: Dir) => ({ [key]: dir }) as Record<K, Dir>;

/** What services take from a `pageQuery` DTO (keeps DTO classes in the controllers). */
export interface PageInput<S extends string = never> {
  q?: string | undefined;
  sort?: S | undefined;
  dir: Dir;
  limit: number;
  offset: number;
}
