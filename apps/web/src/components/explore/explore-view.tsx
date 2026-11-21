'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Eye, Heart, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import type { Category, FeedPage, ListingCard } from '@/lib/types';
import { usePreview } from '../listing-tile';
import { Price } from '../price';
import { VerifiedBadge } from '../trust';
import { Avatar, EmptyState, ErrorState, Img, Skeleton } from '../ui';
import { BannerCarousel, type Banner } from './banner-carousel';

const PAGE = 24;

type Chip = { key: string; label: string };
const FIXED: Chip[] = [
  { key: 'for_you', label: 'For you' },
  { key: 'new', label: 'New in' },
  { key: 'deals', label: 'Deals' },
];

type Page = { items: ListingCard[]; next: string | number | null };

/** One query per chip: the For you feed (cursor), deals, or search pages (offset). */
function fetchPage(chip: string, param: string | number | null): Promise<Page> {
  if (chip === 'for_you') {
    const cursor = typeof param === 'string' ? `&cursor=${encodeURIComponent(param)}` : '';
    return api<FeedPage>(`/feed?tab=for_you&limit=${PAGE}${cursor}`).then((r) => ({
      items: r.items,
      next: r.nextCursor,
    }));
  }
  if (chip === 'deals')
    return api<{ items: ListingCard[] }>('/deals').then((r) => ({ items: r.items, next: null }));
  const offset = typeof param === 'number' ? param : 0;
  const category = chip === 'new' ? '' : `&category=${encodeURIComponent(chip)}`;
  return api<{ items: ListingCard[]; total: number }>(
    `/search?q=&sort=newest&limit=${PAGE}&offset=${offset}${category}`,
  ).then((r) => ({
    items: r.items,
    next: r.items.length === PAGE && offset + PAGE < r.total && offset + PAGE <= 1000 ? offset + PAGE : null,
  }));
}

/**
 * Explore, TikTok-style: a slim featured strip, one row of category chips, then a dense grid of
 * vertical video cards (hover plays a muted preview) with the price, title and shop under each.
 */
export function ExploreView({ banners: initialBanners }: { banners?: Banner[] | null } = {}) {
  const [chip, setChip] = useState('for_you');
  const banners = useQuery({
    queryKey: ['banners', 'explore'],
    queryFn: () => api<Banner[]>('/banners?placement=explore&track=client'),
    staleTime: 120_000,
    initialData: initialBanners ?? undefined,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });
  const grid = useInfiniteQuery({
    queryKey: ['explore', chip],
    initialPageParam: null as string | number | null,
    queryFn: ({ pageParam }) => fetchPage(chip, pageParam),
    getNextPageParam: (last) => last.next ?? undefined,
    staleTime: 60_000,
  });
  // The For you feed can repeat an item across pages: show each once.
  const seen = new Set<string>();
  const items = (grid.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (l) => !seen.has(l.id) && seen.add(l.id),
  );

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = grid;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (e) => {
        if (e[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '1200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const chips: Chip[] = [
    ...FIXED,
    ...(categories.data ?? [])
      .filter((c) => c.liveCount > 0)
      .sort((a, b) => b.liveCount - a.liveCount)
      .map((c) => ({ key: c.slug, label: c.name.en })),
  ];

  return (
    <div className="w-full px-3 pb-16 pt-4 sm:px-5 lg:px-8 lg:pt-6">
      {/* Phones: the page's search (the desktop header has one). */}
      <div className="mb-4 flex items-center gap-2 lg:hidden">
        <Link
          href="/search"
          className="press flex h-11 flex-1 items-center gap-2.5 rounded-full bg-surface px-4 text-body-m text-muted shadow-e1"
        >
          <Search size={18} aria-hidden /> Search items, shops, #tags
        </Link>
        <Link
          href="/search?sort=newest"
          aria-label="Browse with filters"
          className="press flex size-11 shrink-0 items-center justify-center rounded-full bg-surface shadow-e1"
        >
          <SlidersHorizontal size={19} aria-hidden />
        </Link>
      </div>

      {/* Featured: slim on desktop so the grid starts above the fold. */}
      {(banners.isPending || Boolean(banners.data?.length)) && (
        <section
          aria-label="Featured"
          className="mb-5 aspect-[16/7] w-full sm:aspect-[16/5] lg:aspect-[16/4]"
        >
          {banners.isPending ? (
            <Skeleton className="h-full w-full rounded-2xl" />
          ) : (
            <BannerCarousel banners={banners.data!} />
          )}
        </section>
      )}

      {/* Category chips, sticky under the header. */}
      <nav
        aria-label="Explore categories"
        className="sticky top-0 z-20 -mx-3 mb-4 lg:top-16 bg-bg/90 px-3 py-2.5 backdrop-blur-md sm:-mx-5 sm:px-5 lg:-mx-8 lg:px-8"
      >
        <div className="scrollbar-none flex gap-2 overflow-x-auto">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={chip === c.key}
              onClick={() => {
                setChip(c.key);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={clsx(
                'press h-9 shrink-0 rounded-lg px-4 text-title-s transition-colors',
                chip === c.key ? 'bg-text text-bg' : 'bg-surface-2 text-text hover:bg-surface-3',
              )}
            >
              {c.label}
            </button>
          ))}
          {categories.isPending &&
            Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-lg" />
            ))}
          <Link
            href="/map"
            className="press flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-surface-2 px-4 text-title-s hover:bg-surface-3"
          >
            <MapPin size={15} aria-hidden /> Near you
          </Link>
        </div>
      </nav>

      {grid.isError ? (
        <ErrorState onRetry={() => void grid.refetch()} />
      ) : grid.isPending ? (
        <Grid>
          {Array.from({ length: 12 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </Grid>
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing here yet"
          body="New items show up here as sellers post them."
          action={
            <button
              type="button"
              className="text-title-s text-secondary hover:underline"
              onClick={() => setChip('for_you')}
            >
              Back to For you
            </button>
          }
        />
      ) : (
        <Grid>
          {items.map((l, i) => (
            <ExploreCard key={l.id} listing={l} priority={i < 6} />
          ))}
          {isFetchingNextPage && Array.from({ length: 6 }, (_, i) => <CardSkeleton key={`s${i}`} />)}
        </Grid>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {children}
    </div>
  );
}

const compact = (n: number) =>
  Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function ExploreCard({ listing: l, priority }: { listing: ListingCard; priority: boolean }) {
  const preview = usePreview(l);
  const cover = l.media?.poster ?? l.cover ?? l.images?.[0] ?? null;
  return (
    <article className="group min-w-0 animate-fade-in">
      <Link
        href={listingHref(l)}
        onMouseEnter={preview.enter}
        onMouseLeave={preview.leave}
        className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-surface-2"
      >
        {cover && (
          <Img
            src={cover}
            alt={l.title}
            blurhash={l.media?.blurhash ?? undefined}
            fill
            sizes="(min-width:1536px) 16vw, (min-width:1280px) 20vw, (min-width:768px) 25vw, (min-width:640px) 33vw, 50vw"
            priority={priority}
            className="object-cover transition-transform duration-500 ease-enter group-hover:scale-[1.03]"
          />
        )}
        {preview.src && (
          <video
            src={preview.src}
            muted
            autoPlay
            loop
            playsInline
            aria-hidden
            className="absolute inset-0 size-full animate-fade-in object-cover"
          />
        )}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 to-transparent" />
        <span className="absolute bottom-2 left-2.5 flex items-center gap-1 text-[13px] font-semibold text-white drop-shadow">
          <Eye size={14} aria-hidden /> {compact(l.views ?? 0)}
        </span>
        {l.onDeal && (
          <span className="absolute left-2 top-2 rounded-md bg-sale px-1.5 py-0.5 text-[11px] font-bold uppercase text-white">
            Deal
          </span>
        )}
      </Link>
      <div className="mt-2 space-y-1 px-0.5">
        <Link href={listingHref(l)} className="line-clamp-2 text-body-m leading-snug hover:underline">
          {l.title}
        </Link>
        <Price listing={l} size="sm" />
        <div className="flex items-center gap-1.5 text-body-s text-muted">
          <Link href={`/@${l.seller.handle}`} className="flex min-w-0 items-center gap-1.5 hover:text-text">
            <Avatar
              name={l.seller.displayName}
              src={l.seller.avatarUrl ?? undefined}
              size={20}
              shape="circle"
            />
            <span className="truncate">{l.seller.handle}</span>
            {l.seller.verified && <VerifiedBadge size={13} />}
          </Link>
          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            <Heart size={13} aria-hidden /> {compact(l.saveCount)}
          </span>
        </div>
      </div>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton className="aspect-[3/4] w-full rounded-xl" />
      <Skeleton className="mt-2 h-4 w-4/5 rounded-md" />
      <Skeleton className="mt-1.5 h-4 w-1/3 rounded-md" />
      <Skeleton className="mt-1.5 h-3 w-1/2 rounded-md" />
    </div>
  );
}
