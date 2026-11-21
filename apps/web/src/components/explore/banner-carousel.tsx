'use client';

import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDragScroll } from '@/lib/drag-scroll';
import { api } from '@/lib/api';
import { bannerAd, bannerHref, type Banner } from '@/lib/ads';
import { useReducedMotion } from '@/lib/hooks';
import { useImpression, useInView } from '../ads';
import { Img } from '../ui/img';
import { Popover } from '../ui/popover';

export type { Banner };

/**
 * Sponsored banner carousel (§6.5, §7): 16:7, auto-advance every 5 s, paused on hover, focus,
 * reduced motion and a hidden tab; swipe / drag, dots that stretch into a pill, prev / next.
 * Each banner is labelled and has a "Why am I seeing this?" note. Clicks are counted.
 */
export function BannerCarousel({ banners }: { banners: Banner[] }) {
  const [index, setIndex] = useState(0);
  const [hold, setHold] = useState(false);
  const reduced = useReducedMotion();
  const strip = useRef<HTMLDivElement>(null);
  const n = banners.length;
  const [view, visible] = useInView<HTMLElement>();
  const shown = banners[index];
  const ad = useMemo(() => (shown ? bannerAd(shown) : null), [shown]);
  useImpression(ad, visible);

  const go = useCallback(
    (i: number) => {
      const el = strip.current;
      if (!el) return;
      const next = (i + n) % n;
      el.scrollTo({ left: next * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    },
    [n, reduced],
  );
  // Mouse press-and-drag; on release settle on the nearest slide.
  const drag = useDragScroll<HTMLDivElement>((el) => go(Math.round(el.scrollLeft / el.clientWidth)));
  const setStrip = useCallback(
    (node: HTMLDivElement | null) => {
      strip.current = node;
      drag(node);
    },
    [drag],
  );

  useEffect(() => {
    if (n < 2 || hold || reduced) return;
    const t = setInterval(() => {
      if (!document.hidden) go(index + 1);
    }, 5000);
    return () => clearInterval(t);
  }, [n, hold, reduced, index, go]);

  const current = banners[index];
  return (
    <section
      ref={view}
      aria-roledescription="carousel"
      aria-label="Featured"
      className="group relative h-full overflow-hidden rounded-card bg-surface-2"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
    >
      <div
        ref={setStrip}
        className="scrollbar-none flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain lg:cursor-grab"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {banners.map((b, i) => {
          const href = bannerHref(b.linkUrl);
          const external = href.startsWith('https://');
          return (
            <div
              key={b.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}`}
              className="relative h-full w-full shrink-0 snap-center"
            >
              <Link
                href={href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer sponsored' : undefined}
                onClick={() => void api(`/banners/${b.id}/click`, { method: 'POST' }).catch(() => undefined)}
                className="block h-full"
              >
                <Img
                  src={b.imageUrl}
                  alt=""
                  fill
                  priority={i === 0}
                  sizes="(min-width:1024px) 60vw, 100vw"
                  draggable={false}
                  className="object-cover"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 space-y-1 p-5 pr-24 text-white sm:p-7 sm:pr-28">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-white/80">
                    {b.sponsor ? `Sponsored · ${b.sponsor}` : 'Promoted'}
                  </span>
                  <span className="block max-w-xl truncate text-title-m sm:text-title-l lg:text-headline-s [text-shadow:0_2px_16px_rgb(0_0_0/0.4)]">
                    {b.title}
                  </span>
                </span>
              </Link>
            </div>
          );
        })}
      </div>

      <div className="absolute right-3 top-3">
        <Popover
          label="Why am I seeing this?"
          className="w-72 p-3"
          trigger={({ toggle, open: _open, ...aria }) => (
            <button
              type="button"
              onClick={toggle}
              {...aria}
              aria-label="Why am I seeing this?"
              className="glass press flex size-9 items-center justify-center rounded-full"
            >
              <Info size={16} aria-hidden />
            </button>
          )}
        >
          {() => (
            <p className="text-body-s">
              <b className="block text-title-s">Why am I seeing this?</b>
              {current?.sponsor ? `Promoted by ${current.sponsor}. ` : 'Promoted by Pikzu. '}
              Sponsored placements are reviewed by Pikzu before they run.
            </p>
          )}
        </Popover>
      </div>

      {n > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous banner"
            onClick={() => go(index - 1)}
            className="glass press absolute left-3 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 lg:flex"
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Next banner"
            onClick={() => go(index + 1)}
            className="glass press absolute right-3 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 lg:flex"
          >
            <ChevronRight size={20} aria-hidden />
          </button>
          <div className="absolute bottom-4 right-5 flex gap-1.5 sm:bottom-6 sm:right-7">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Show banner ${i + 1}`}
                aria-current={i === index}
                onClick={() => go(i)}
                className="flex size-6 items-center justify-center"
              >
                <span
                  className={clsx(
                    'block h-1.5 rounded-full bg-white transition-all duration-300 ease-enter',
                    i === index ? 'w-6' : 'w-1.5 opacity-60',
                  )}
                />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
