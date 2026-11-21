'use client';

import clsx from 'clsx';
import { MapPin, Play } from 'lucide-react';
import Link from 'next/link';
import { ViewTransition, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { usePlayback } from '@/app/providers';
import { listingHref, tileRatio } from '@/lib/categories';
import { useMedia } from '@/lib/hooks';
import type { ListingCard } from '@/lib/types';
import { Img } from './ui/img';
import { SaveButton } from './ui/save-button';
import { DealTimer, Price, percentOff } from './price';
import { SponsoredChip, StatusBadge, VerifiedBadge } from './trust';

/** Fixed height of the text block under each tile image (masonry relies on it). */
export const TILE_TEXT_H = 76;

const duration = (ms: number | null | undefined) => {
  if (!ms) return null;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * ListingTile (§6.3): poster with blurhash, Sponsored / Deal / distance chip, save heart,
 * duration on clips, then price, title and shop. Desktop hover lifts the tile and plays a
 * muted preview after 350 ms (off with data saver, reduced motion or the Display setting).
 */
export function ListingTile({
  listing,
  ratio = tileRatio(listing.id),
  sizes = '(min-width:1536px) 16vw, (min-width:1280px) 20vw, (min-width:1024px) 22vw, (min-width:640px) 33vw, 50vw',
  priority = false,
  footer,
  className,
  style,
  morph = false,
  hideSponsored = false,
}: {
  /** The grid's AdTile draws an interactive Sponsored chip instead. */
  hideSponsored?: boolean;
  listing: ListingCard;
  /** Morph this tile into the watch page hero (only where the item appears once). */
  morph?: boolean;
  ratio?: number;
  sizes?: string;
  priority?: boolean;
  footer?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const href = listingHref(listing);
  const cover = listing.cover ?? listing.images?.[0] ?? listing.media?.poster ?? null;
  const preview = usePreview(listing);
  const off = percentOff(listing);

  return (
    <article className={clsx('group relative', className)} style={style}>
      <Link
        href={href}
        className="lift block rounded-tile"
        onPointerEnter={preview.enter}
        onPointerLeave={preview.leave}
        onFocus={preview.enter}
        onBlur={preview.leave}
      >
        <MaybeMorph name={morph ? `listing-${listing.id}` : undefined}>
          <div
            className="relative overflow-hidden rounded-tile bg-surface-2"
            style={{ aspectRatio: `${ratio}` }}
          >
            <Img
              src={cover}
              alt=""
              blurhash={listing.media?.blurhash}
              fill
              sizes={sizes}
              priority={priority}
              className={clsx(
                'object-cover transition-transform duration-500 ease-enter group-hover:scale-[1.03]',
                listing.status === 'sold' && 'grayscale-[.6]',
              )}
            />
            {preview.src && (
              <video
                src={preview.src}
                muted
                playsInline
                loop
                autoPlay
                aria-hidden
                className="absolute inset-0 h-full w-full animate-fade-in object-cover"
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-1.5 p-2 pr-12">
              {listing.sponsored ? (
                hideSponsored ? null : (
                  <SponsoredChip />
                )
              ) : listing.onDeal && listing.saleEndsAt ? (
                <span className="inline-flex items-center rounded-full bg-black/65 px-2 py-0.5 backdrop-blur">
                  <DealTimer endsAt={listing.saleEndsAt} compact className="!text-white" />
                </span>
              ) : listing.distanceKm !== undefined ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-label text-white backdrop-blur">
                  <MapPin size={11} aria-hidden /> {listing.distanceKm} km
                </span>
              ) : null}
              <StatusBadge status={listing.status} solid />
            </div>
            {listing.media && (
              <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/65 text-white backdrop-blur px-2 py-0.5 text-label tabular-nums">
                <Play size={11} className="fill-current" aria-hidden />
                {duration(listing.media.durationMs)}
              </span>
            )}
          </div>
        </MaybeMorph>
        <div className="space-y-px px-0.5 pt-2" style={{ height: TILE_TEXT_H - 8 }}>
          <Price
            listing={listing}
            size="sm"
            className={clsx('!flex-nowrap overflow-hidden', off === null && 'text-text')}
          />
          <p className="truncate text-body-m leading-snug">{listing.title}</p>
          <p className="flex items-center gap-1 truncate text-body-s text-muted">
            <span className="truncate">@{listing.seller.handle}</span>
            {listing.seller.verified && <VerifiedBadge size={13} />}
            {listing.city && <span className="truncate">· {listing.city}</span>}
          </p>
        </div>
      </Link>
      <div className="absolute right-2 top-2">
        <SaveButton listingId={listing.id} saved={listing.saved} count={listing.saveCount} />
      </div>
      {footer}
    </article>
  );
}

function MaybeMorph({ name, children }: { name?: string; children: ReactNode }) {
  return name ? <ViewTransition name={name}>{children}</ViewTransition> : <>{children}</>;
}

/** Hover-to-preview on desktop pointers only, after 350 ms. */
export function usePreview(listing: ListingCard) {
  const { dataSaver, hoverPreview } = usePlayback();
  const hover = useMedia('(hover: hover) and (pointer: fine)');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const [src, setSrc] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clip = listing.media?.r240 ?? listing.media?.r480 ?? null;
  const enabled = Boolean(clip) && hover && !reduced && !dataSaver && hoverPreview;
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return {
    src,
    enter: () => {
      if (!enabled) return;
      timer.current = setTimeout(() => setSrc(clip), 350);
    },
    leave: () => {
      if (timer.current) clearTimeout(timer.current);
      setSrc(null);
    },
  };
}

export function TileSkeleton({ ratio = 0.75 }: { ratio?: number }) {
  return (
    <div aria-hidden>
      <span className="skeleton block rounded-tile" style={{ aspectRatio: `${ratio}` }} />
      <div className="space-y-1.5 pt-2" style={{ height: TILE_TEXT_H - 8 }}>
        <span className="skeleton block h-4 w-1/2 rounded-md" />
        <span className="skeleton block h-4 w-4/5 rounded-md" />
        <span className="skeleton block h-3 w-3/5 rounded-md" />
      </div>
    </div>
  );
}
