'use client';

import { formatNpr } from '@pikzu/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayback } from '@/app/providers';
import { api } from '@/lib/api';
import type { FeedPage, ListingCard } from '@/lib/types';
import { ClipPlayer } from './clip-player';
import { ListingActions } from './listing-actions';
import { PriceBreakdown, ProtectedChip, TrustBadge } from './trust';

type Tab = 'for_you' | 'nearby' | 'following';

/**
 * TikTok-style vertical feed: CSS scroll snapping, one clip per screen, the visible clip
 * plays and the next two preload. Arrow keys / wheel / swipe move one clip.
 * Desktop shows a 9:16 player with the listing panel on the right.
 */
export function Feed({
  tab,
  category,
  location,
}: {
  tab: Tab;
  category?: string;
  location?: { lat: number; lng: number };
}) {
  const query = useInfiniteQuery({
    queryKey: ['feed', tab, category, location?.lat, location?.lng],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ tab, limit: '8' });
      if (pageParam) params.set('cursor', pageParam);
      if (category) params.set('category', category);
      if (location) {
        params.set('lat', String(location.lat));
        params.set('lng', String(location.lng));
      }
      return api<FeedPage>(`/feed?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const [active, setActive] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  // Track the slide in view.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items.length]);

  // Fetch more before the end.
  useEffect(() => {
    if (active >= items.length - 3 && query.hasNextPage && !query.isFetchingNextPage)
      void query.fetchNextPage();
  }, [active, items.length, query]);

  // Keyboard navigation (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      e.preventDefault();
      const next = Math.max(0, Math.min(items.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      scroller.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ behavior: 'smooth' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, items.length]);

  const recordView = useCallback((listingId: string, watchedMs: number, completed: boolean) => {
    if (watchedMs < 1500) return;
    void api(`/listings/${listingId}/views`, {
      method: 'POST',
      json: { watchedMs: Math.min(watchedMs, 600_000), completed },
    }).catch(() => undefined);
  }, []);

  if (query.isPending) return <FeedSkeleton />;
  if (query.isError)
    return <EmptyState title="Couldn't load the feed" body="Check your connection and pull to refresh." />;
  if (items.length === 0) {
    return tab === 'following' ? (
      <EmptyState title="Follow shops you like" body="Their new drops will show up here." />
    ) : (
      <EmptyState title="Nothing here yet" body="New clips are added every day. Check back soon." />
    );
  }

  const current = items[active] ?? items[0]!;
  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 lg:px-6">
      <div
        ref={scroller}
        className="scrollbar-none h-[calc(100dvh-64px-env(safe-area-inset-bottom))] snap-y snap-mandatory overflow-y-scroll lg:h-dvh"
      >
        {items.map((item, index) => (
          <section
            key={item.id}
            data-index={index}
            className="relative flex h-full snap-start snap-always items-center justify-center lg:py-4"
          >
            <div className="relative h-full w-full lg:aspect-[9/16] lg:w-auto lg:overflow-hidden lg:rounded-card">
              <ClipPlayer
                listing={item}
                mode={
                  index === active ? 'play' : index > active && index <= active + 2 ? 'preload' : 'poster'
                }
                onWatched={(ms, done) => recordView(item.id, ms, done)}
              />
              <SlideOverlay item={item} />
            </div>
          </section>
        ))}
      </div>
      <ListingPanel item={current} />
    </div>
  );
}

function SlideOverlay({ item }: { item: ListingCard }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-4 pt-24">
      <div className="pointer-events-auto space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-text px-3 py-1 text-sm font-bold text-bg tabular-nums">
            {formatNpr(item.totalFromPaisa)}
          </span>
          <ProtectedChip />
          {item.distanceKm !== undefined && (
            <span className="text-xs text-muted">{item.distanceKm} km away</span>
          )}
        </div>
        <Link
          href={`/@${item.seller.handle}/${item.slug}`}
          className="block text-lg font-semibold leading-tight"
        >
          {item.title}
        </Link>
        <Link href={`/@${item.seller.handle}`} className="flex items-center gap-2 text-sm">
          <span className="font-medium">@{item.seller.handle}</span>
          <TrustBadge badge={item.seller.badge} verified={item.seller.verified} />
          {item.sponsored && (
            <span className="rounded-full bg-black/40 px-2 py-0.5 text-xs text-white/90 backdrop-blur">
              Sponsored
            </span>
          )}
        </Link>
        <div className="lg:hidden">
          <ListingActions listing={item} compact />
        </div>
      </div>
    </div>
  );
}

function ListingPanel({ item }: { item: ListingCard }) {
  const { dataSaver, setDataSaver, hd, setHd } = usePlayback();
  const specs = Object.entries(item.specs).filter(([, v]) => typeof v === 'string' || typeof v === 'number');
  return (
    <aside className="hidden h-dvh flex-col gap-5 overflow-y-auto py-6 lg:flex">
      <div className="space-y-1">
        <p className="text-sm text-muted">{item.city ?? 'Nepal'}</p>
        <h2 className="text-xl font-semibold">{item.title}</h2>
        <Link href={`/@${item.seller.handle}`} className="flex items-center gap-2 text-sm">
          @{item.seller.handle} <TrustBadge badge={item.seller.badge} verified={item.seller.verified} />
        </Link>
      </div>
      <div className="rounded-card bg-surface p-4">
        <PriceBreakdown
          itemPaisa={item.pricePaisa}
          protectionFeePaisa={item.protectionFeePaisa}
          deliveryPaisa={item.deliveryFromPaisa}
        />
      </div>
      <ListingActions listing={item} />
      {specs.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {specs.map(([k, v]) => (
            <div key={k} className="rounded-card bg-surface p-3">
              <dt className="text-xs capitalize text-muted">{k.replace(/([A-Z])/g, ' $1')}</dt>
              <dd className="font-medium capitalize">{String(v).replace(/_/g, ' ')}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-auto flex gap-2 text-sm">
        <button
          type="button"
          onClick={() => setDataSaver(!dataSaver)}
          aria-pressed={dataSaver}
          className="tap flex items-center gap-2 rounded-card bg-surface px-3"
        >
          <Gauge size={16} aria-hidden /> Data saver {dataSaver ? 'on' : 'off'}
        </button>
        <button
          type="button"
          onClick={() => setHd(!hd)}
          aria-pressed={hd}
          className="tap rounded-card bg-surface px-3"
        >
          HD {hd ? 'on' : 'off'}
        </button>
      </div>
    </aside>
  );
}

export function FeedSkeleton() {
  return (
    <div className="flex h-[calc(100dvh-64px)] items-center justify-center lg:h-dvh">
      <div className="aspect-[9/16] h-full max-h-[90dvh] animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-[70dvh] flex-col items-center justify-center gap-2 px-6 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-sm text-muted">{body}</p>
    </div>
  );
}
