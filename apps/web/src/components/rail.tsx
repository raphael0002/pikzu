'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useDragScroll } from '@/lib/drag-scroll';
import type { ListingCard } from '@/lib/types';
import { ListingTile } from './listing-tile';
import { ErrorState, GridSkeleton, IconButton, SectionHeader } from './ui';

/**
 * A titled horizontal rail of tiles (Explore sections, "More from @shop"). Swipe on touch,
 * prev/next buttons on desktop; each section owns its loading, empty and error state so one
 * failure never blanks the page.
 */
export function Rail({
  title,
  subtitle,
  action,
  items,
  loading = false,
  error = false,
  onRetry,
  empty,
  ratio = 4 / 5,
  renderItem,
  id,
}: {
  /** Anchor for in-page links (e.g. /explore#deals). */
  id?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  items: ListingCard[] | undefined;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Rendered when loaded and empty; omit to hide the whole section. */
  empty?: ReactNode;
  ratio?: number;
  renderItem?: (item: ListingCard, i: number) => ReactNode;
}) {
  const strip = useRef<HTMLUListElement>(null);
  const drag = useDragScroll<HTMLUListElement>();
  const setStrip = useCallback(
    (node: HTMLUListElement | null) => {
      strip.current = node;
      drag(node);
    },
    [drag],
  );
  const [edge, setEdge] = useState({ start: true, end: false });
  if (!loading && !error && !items?.length && !empty) return null;
  const scroll = (d: number) =>
    strip.current?.scrollBy({ left: d * strip.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <SectionHeader
        title={title}
        subtitle={subtitle}
        action={
          <div className="flex items-center gap-1">
            {action}
            {!!items?.length && items.length > 4 && (
              <span className="hidden gap-1 lg:flex">
                <IconButton
                  label="Scroll left"
                  variant="tonal"
                  size="sm"
                  disabled={edge.start}
                  onClick={() => scroll(-1)}
                >
                  <ChevronLeft size={18} aria-hidden />
                </IconButton>
                <IconButton
                  label="Scroll right"
                  variant="tonal"
                  size="sm"
                  disabled={edge.end}
                  onClick={() => scroll(1)}
                >
                  <ChevronRight size={18} aria-hidden />
                </IconButton>
              </span>
            )}
          </div>
        }
      />
      {loading ? (
        <GridSkeleton columns="rail" count={6} />
      ) : error ? (
        <ErrorState compact onRetry={onRetry} />
      ) : !items?.length ? (
        empty
      ) : (
        <ul
          ref={setStrip}
          onScroll={(e) => {
            const el = e.currentTarget;
            setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
          }}
          className="stagger scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:cursor-grab lg:gap-4"
        >
          {items.map((item, i) => (
            <li
              key={item.id}
              className="w-[44vw] max-w-56 shrink-0 snap-start sm:w-48 lg:w-52"
              style={{ ['--i' as string]: i }}
            >
              {renderItem ? renderItem(item, i) : <ListingTile listing={item} ratio={ratio} sizes="220px" />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
