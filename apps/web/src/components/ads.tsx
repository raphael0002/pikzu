'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Info, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api } from '@/lib/api';
import { bannerAd, bannerHref, boostAds, reportImpression, type Banner, type GridAd } from '@/lib/ads';
import type { ListingCard } from '@/lib/types';
import { ListingTile, TILE_TEXT_H } from './listing-tile';
import { Img } from './ui/img';
import { Popover } from './ui/popover';

/** True while at least half of the element is on screen (viewable-impression rule, §7). */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => setVisible(Boolean(e[0]?.isIntersecting)), {
      threshold: 0.5,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}

/** Reports [ad] once it has been at least half visible for 1 s straight. */
export function useImpression(ad: GridAd | null | undefined, visible: boolean) {
  useEffect(() => {
    if (!ad || !visible || document.hidden) return;
    const t = setTimeout(() => reportImpression(ad), 1000);
    return () => clearTimeout(t);
  }, [ad, visible]);
}

const clickBanner = (b: Banner) =>
  void api(`/banners/${b.id}/click`, { method: 'POST' }).catch(() => undefined);

/** The "Sponsored" chip as a button: tapping it explains why the ad is shown (§7). */
export function WhyAd({ ad, className }: { ad: GridAd; className?: string }) {
  const by =
    ad.type === 'boost'
      ? `Promoted by @${ad.listing.seller.handle}. Boosted items are reviewed by Pikzu before they run.`
      : `${ad.banner.sponsor ? `Promoted by ${ad.banner.sponsor}` : 'Promoted by Pikzu'}. Sponsored placements are reviewed by Pikzu before they run.`;
  return (
    <Popover
      label="Why am I seeing this?"
      align="start"
      className="w-64 p-3"
      trigger={({ toggle, open: _open, ...aria }) => (
        <button
          type="button"
          onClick={toggle}
          {...aria}
          aria-label="Sponsored. Why am I seeing this?"
          className={clsx(
            'press inline-flex h-7 items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-label text-white backdrop-blur',
            className,
          )}
        >
          <Megaphone size={11} aria-hidden />
          Sponsored
          <Info size={11} aria-hidden className="opacity-80" />
        </button>
      )}
    >
      {() => (
        <p className="text-body-s">
          <b className="block text-title-s">Why am I seeing this?</b>
          {by}
        </p>
      )}
    </Popover>
  );
}

/** A sponsored grid slot: boosted items look like any tile; banners take the same shape. */
export function AdTile({ ad, ratio, priority }: { ad: GridAd; ratio: number; priority?: boolean }) {
  const [ref, visible] = useInView<HTMLDivElement>();
  useImpression(ad, visible);
  return (
    <div ref={ref} className="relative">
      {ad.type === 'boost' ? (
        <ListingTile listing={ad.listing} ratio={ratio} priority={priority} hideSponsored />
      ) : (
        <BannerTile banner={ad.banner} ratio={ratio} />
      )}
      <div className="absolute left-2 top-2">
        <WhyAd ad={ad} />
      </div>
    </div>
  );
}

function BannerTile({ banner, ratio }: { banner: Banner; ratio: number }) {
  const href = bannerHref(banner.linkUrl);
  const external = href.startsWith('https://');
  return (
    <article className="group">
      <Link
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer sponsored' : undefined}
        onClick={() => clickBanner(banner)}
        className="lift block rounded-tile"
      >
        <div
          className="relative overflow-hidden rounded-tile bg-surface-2"
          style={{ aspectRatio: `${ratio}` }}
        >
          <Img
            src={banner.imageUrl}
            alt=""
            fill
            sizes="(min-width:1024px) 22vw, 50vw"
            draggable={false}
            className="object-cover"
          />
        </div>
        <div className="space-y-px px-0.5 pt-2" style={{ height: TILE_TEXT_H - 8 }}>
          <p className="line-clamp-2 text-title-s leading-snug">{banner.title}</p>
          <p className="truncate text-body-s text-muted">{banner.sponsor ?? 'Pikzu'} · Learn more</p>
        </div>
      </Link>
    </article>
  );
}

/** One wide sponsored banner under a category header (§7, max 1). Reserves its space. */
export function CategoryBanner({ slug, initial }: { slug: string; initial?: Banner[] | null }) {
  const q = useQuery({
    queryKey: ['banners', 'category', slug],
    queryFn: () =>
      api<Banner[]>(`/banners?placement=category&track=client&category=${encodeURIComponent(slug)}`),
    staleTime: 300_000,
    // Server-fetched so the image is in the HTML (it is often the page's LCP).
    initialData: initial ?? undefined,
  });
  const banner = q.data?.[0];
  const ad = useMemo(() => (banner ? bannerAd(banner) : null), [banner]);
  const [ref, visible] = useInView<HTMLDivElement>();
  useImpression(ad, visible);
  // Exactly the 3:1 category banners are cropped to (1500 × 500), so the image fits as is.
  const box: CSSProperties = { aspectRatio: '3 / 1' };
  if (q.isPending) return <div className="skeleton rounded-card" style={box} aria-hidden />;
  if (!banner || !ad) return null;
  const href = bannerHref(banner.linkUrl);
  const external = href.startsWith('https://');
  return (
    <div ref={ref} className="relative animate-fade-in overflow-hidden rounded-card bg-surface-2" style={box}>
      <Link
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer sponsored' : undefined}
        onClick={() => clickBanner(banner)}
        className="group block h-full"
      >
        <Img
          src={banner.imageUrl}
          alt=""
          fill
          sizes="(min-width:1024px) 70vw, 100vw"
          priority
          draggable={false}
          className="object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/20 to-transparent" />
        <span className="absolute inset-y-0 left-0 flex max-w-[70%] flex-col justify-end p-4 text-white sm:p-6">
          <span className="text-title-l [text-shadow:0_2px_12px_rgb(0_0_0/0.4)] sm:text-headline-m">
            {banner.title}
          </span>
        </span>
      </Link>
      <div className="absolute left-3 top-3">
        <WhyAd ad={ad} />
      </div>
    </div>
  );
}

/**
 * Sponsored slots for a masonry grid (§7): boosted items (in the category when given) then
 * grid banners, plus a lead banner in the first row when it is relevant to a search query.
 */
export function useGridAds({
  category,
  q,
  enabled = true,
}: { category?: string; q?: string; enabled?: boolean } = {}) {
  const boosts = useQuery({
    queryKey: ['ads', 'sponsored', category ?? ''],
    queryFn: () =>
      api<{ items: (ListingCard & { boostId?: string })[] }>(
        `/ads/sponsored?limit=3${category ? `&category=${encodeURIComponent(category)}` : ''}`,
      ),
    staleTime: 120_000,
    enabled,
  });
  const grid = useQuery({
    queryKey: ['banners', 'grid'],
    queryFn: () => api<Banner[]>('/banners?placement=grid&track=client'),
    staleTime: 300_000,
    enabled,
  });
  const term = q?.trim() ?? '';
  const search = useQuery({
    queryKey: ['banners', 'search', term],
    queryFn: () => api<Banner[]>(`/banners?placement=search&track=client&q=${encodeURIComponent(term)}`),
    enabled: enabled && term.length >= 2,
    staleTime: 300_000,
  });
  const ads = useMemo<GridAd[]>(
    () => [...boostAds(boosts.data?.items ?? []), ...(grid.data ?? []).map(bannerAd)],
    [boosts.data, grid.data],
  );
  const lead = useMemo(() => (search.data?.[0] ? bannerAd(search.data[0]) : undefined), [search.data]);
  return { ads, lead };
}
