'use client';

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { BANNER_TILE_RATIO, placeAds, type GridAd } from '@/lib/ads';
import { tileRatio } from '@/lib/categories';
import { BREAKPOINTS, containerHeight, placeTiles, tileCss } from '@/lib/masonry';
import type { ListingCard } from '@/lib/types';
import { AdTile } from './ads';
import { ListingTile, TILE_TEXT_H, TileSkeleton } from './listing-tile';

/**
 * Pinterest masonry of ListingTiles (§6.3): zero layout shift (positions are final in the
 * server render), DOM order = reading order, infinite scroll with a sentinel 1.5 viewports
 * ahead, skeleton tiles while loading and "You're all caught up" at the end.
 */
export function Masonry({
  items,
  hasMore = false,
  loading = false,
  onLoadMore,
  end = "You're all caught up",
  footer,
  priorityCount = 4,
  ads,
  lead,
}: {
  /** Sponsored slots (§7): only on discovery grids, never Saved, Orders or Account. */
  ads?: GridAd[];
  /** A search ad for the first row. */
  lead?: GridAd;
  items: ListingCard[];
  hasMore?: boolean;
  loading?: boolean;
  onLoadMore?: () => void;
  end?: ReactNode;
  footer?: (item: ListingCard) => ReactNode;
  priorityCount?: number;
}) {
  const slots = useMemo(() => placeAds(items, ads ?? [], lead), [items, ads, lead]);
  const ratios = useMemo(
    () =>
      slots.map((s) =>
        s.item
          ? tileRatio(s.item.id)
          : s.ad.type === 'boost'
            ? tileRatio(s.ad.listing.id)
            : BANNER_TILE_RATIO,
      ),
    [slots],
  );
  const layouts = useMemo(
    () => BREAKPOINTS.map((b) => placeTiles(ratios, b.cols, b.gap, TILE_TEXT_H)),
    [ratios],
  );
  // Tiles present at first paint cascade in; tiles appended later only fade.
  const initial = useRef<number | null>(null);
  if (initial.current === null && slots.length) initial.current = slots.length;

  const sentinel = useRef<HTMLDivElement>(null);
  const more = useRef(onLoadMore);
  more.current = onLoadMore;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && more.current?.(), {
      rootMargin: '150% 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, slots.length]);

  const containerStyle = Object.fromEntries(
    layouts.map((l, b) => [`--h${b}`, containerHeight(l, TILE_TEXT_H)]),
  ) as CSSProperties;

  return (
    <div className="masonry-wrap">
      <div className="masonry" style={containerStyle}>
        {slots.map((slot, i) => {
          const vars: Record<string, string> = {};
          layouts.forEach((l, b) => {
            const css = tileCss(l.items[i]!, l.cols, l.gap, TILE_TEXT_H);
            vars[`--l${b}`] = css.left;
            vars[`--t${b}`] = css.top;
            vars[`--w${b}`] = css.width;
          });
          const cascade = i < (initial.current ?? 0);
          return (
            <div
              key={slot.item ? slot.item.id : slot.ad.id}
              className={cascade ? 'masonry-item animate-rise-in' : 'masonry-item animate-fade-in'}
              style={
                {
                  ...vars,
                  animationDelay: cascade ? `${Math.min(i, 12) * 35}ms` : undefined,
                } as CSSProperties
              }
            >
              {slot.item ? (
                <ListingTile
                  listing={slot.item}
                  ratio={ratios[i]}
                  priority={i < priorityCount}
                  morph
                  footer={footer?.(slot.item)}
                />
              ) : (
                <AdTile ad={slot.ad} ratio={ratios[i]!} priority={i < priorityCount} />
              )}
            </div>
          );
        })}
      </div>
      {loading && (
        <div
          aria-busy
          aria-label="Loading more"
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4 xl:grid-cols-5 2xl:grid-cols-6"
        >
          {[0.75, 0.8, 0.667, 1, 0.75, 0.833].map((r, i) => (
            <div key={i} className={i >= 2 ? 'hidden sm:block' : undefined}>
              <TileSkeleton ratio={r} />
            </div>
          ))}
        </div>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
      {!hasMore && !loading && items.length > 0 && end && (
        <p className="py-10 text-center text-body-m text-muted">{end}</p>
      )}
    </div>
  );
}
