'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Hash } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { ListingCard, TrendingTag } from '@/lib/types';
import { Masonry } from '../masonry';
import { ButtonLink, ChipRow, EmptyState, ErrorState, GridSkeleton, Skeleton } from '../ui';

const PAGE = 20;

/** Hashtag page /tag/[tag]: count, related tags and the item grid (newest first). */
export function TagView({ tag }: { tag: string }) {
  const q = useInfiniteQuery({
    queryKey: ['tag', tag],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<{ items: ListingCard[]; total: number }>(
        `/hashtags/${encodeURIComponent(tag)}/listings?offset=${pageParam}`,
      ),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0);
      return last.items.length === PAGE && loaded < last.total ? loaded : undefined;
    },
  });
  const related = useQuery({
    queryKey: ['hashtags', 'search', tag.slice(0, 3)],
    queryFn: () => api<TrendingTag[]>(`/hashtags/search?q=${encodeURIComponent(tag.slice(0, 3))}`),
    staleTime: 300_000,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total;
  const others = (related.data ?? []).filter((t) => t.tag !== tag).slice(0, 12);

  return (
    <div className="w-full space-y-6 px-4 pb-12 pt-5 sm:px-6 lg:pt-8">
      <header className="flex animate-rise-in items-center gap-4">
        <span className="prism cookie flex size-16 shrink-0 items-center justify-center text-ink sm:size-20">
          <Hash size={30} aria-hidden />
        </span>
        <div>
          <h1 className="text-headline-l">#{tag}</h1>
          {total === undefined ? (
            <Skeleton className="mt-1 h-4 w-24" />
          ) : (
            <p className="text-body-l text-muted tabular-nums">
              {total.toLocaleString('en-IN')} {total === 1 ? 'item' : 'items'}
            </p>
          )}
        </div>
      </header>
      {others.length > 0 && (
        <ChipRow label="Related tags">
          {others.map((t) => (
            <Link
              key={t.tag}
              href={`/tag/${encodeURIComponent(t.tag)}`}
              className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface px-4 text-title-s shadow-e1 hover:bg-surface-2"
            >
              #{t.tag} <span className="text-body-s text-muted tabular-nums">{t.count}</span>
            </Link>
          ))}
        </ChipRow>
      )}
      {q.isPending ? (
        <GridSkeleton count={12} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : items.length ? (
        <Masonry
          items={items}
          hasMore={q.hasNextPage}
          loading={q.isFetchingNextPage}
          onLoadMore={() => void q.fetchNextPage()}
        />
      ) : (
        <EmptyState
          icon={Hash}
          title={`Nothing tagged #${tag} yet`}
          body="Tag your listing with it and it shows up here."
          action={<ButtonLink href="/sell">Sell an item</ButtonLink>}
        />
      )}
    </div>
  );
}
