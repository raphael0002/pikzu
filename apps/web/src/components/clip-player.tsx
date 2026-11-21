'use client';

import clsx from 'clsx';
import { Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { usePlayback } from '@/app/providers';
import { currentNetwork, pickRendition, shouldPreload } from '@/lib/media';
import type { ListingCard } from '@/lib/types';
import { Img, useBlurhash } from './ui/img';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface ClipGestures {
  /** Single tap (after the double-tap window). Default: toggle pause. */
  onTap?: () => void;
  /** Double tap with the point inside the player, for the heart burst. */
  onDoubleTap?: (x: number, y: number) => void;
  /** Press and hold ~500 ms (right-click with a mouse). */
  onLongPress?: () => void;
}

/**
 * One clip. `mode`: play (visible), preload (next two: fetch the start), poster (far away:
 * no <video>, which keeps memory and data low on budget phones). Paused state is controlled
 * by the parent so keyboard shortcuts and taps agree; a seek bar with a time bubble shows
 * while paused. Photo listings get a swipeable pager with dots.
 */
export function ClipPlayer({
  listing,
  mode,
  onWatched,
  paused = false,
  onPausedChange,
  rate = 1,
  fit = 'cover',
  gestures,
  seekOffset = 'feed',
}: {
  listing: ListingCard;
  mode: 'play' | 'preload' | 'poster';
  onWatched?: (watchedMs: number, completed: boolean) => void;
  paused?: boolean;
  onPausedChange?: (paused: boolean) => void;
  rate?: number;
  fit?: 'cover' | 'contain';
  gestures?: ClipGestures;
  /** Where the seek bar sits: above the feed's product card, or at the bottom. */
  seekOffset?: 'feed' | 'bottom';
}) {
  const { dataSaver, hd, muted } = usePlayback();
  const video = useRef<HTMLVideoElement>(null);
  const placeholder = useBlurhash(listing.media?.blurhash, 32, 57);
  const net = useMemo(() => currentNetwork(), []);
  const src = useMemo(
    () => (listing.media ? pickRendition(listing.media, { dataSaver, hd, connection: net }) : null),
    [listing.media, dataSaver, hd, net],
  );
  const preload = shouldPreload({ dataSaver, connection: net });
  const watchedFrom = useRef<number | null>(null);
  const watched = useRef(0);
  const completed = useRef(false);
  const report = useRef(onWatched);
  report.current = onWatched;
  const pausedChange = useRef(onPausedChange);
  pausedChange.current = onPausedChange;
  const [time, setTime] = useState({ t: 0, d: 0 });

  // Play / pause with mode, the parent's paused flag and tab visibility.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const sync = () => {
      if (mode === 'play' && !paused && !document.hidden) {
        void el.play().catch(() => pausedChange.current?.(true));
        watchedFrom.current ??= performance.now();
      } else {
        el.pause();
        if (watchedFrom.current !== null) {
          watched.current += performance.now() - watchedFrom.current;
          watchedFrom.current = null;
        }
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [mode, paused, src]);

  // Report the view (watchedMs + completed at 90 %) when the clip stops being the active one.
  useEffect(() => {
    if (mode !== 'play') return;
    watched.current = 0;
    completed.current = false;
    if (video.current) video.current.currentTime = 0;
    return () => {
      if (watchedFrom.current !== null) watched.current += performance.now() - watchedFrom.current;
      watchedFrom.current = null;
      report.current?.(Math.round(watched.current), completed.current);
    };
  }, [mode]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, src]);

  const g = useGestures(gestures, () => pausedChange.current?.(!paused));
  const poster = listing.media?.poster ?? listing.cover ?? undefined;
  const photos = !listing.media && (listing.images?.length ?? 0) > 0;
  const objectFit = fit === 'cover' ? 'object-cover' : 'object-contain';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-black"
      style={placeholder ? { backgroundImage: `url(${placeholder})`, backgroundSize: 'cover' } : undefined}
    >
      {photos ? (
        <PhotoPager images={listing.images!} title={listing.title} fit={fit} />
      ) : mode === 'poster' || !src || (mode === 'preload' && !preload) ? (
        poster && (
          <Img src={poster} alt="" fill sizes="(min-width:1024px) 40vw, 100vw" className={objectFit} />
        )
      ) : (
        <video
          ref={video}
          src={src}
          poster={poster}
          className={clsx('h-full w-full', objectFit)}
          playsInline
          loop
          muted={muted}
          preload={mode === 'play' ? 'auto' : 'metadata'}
          onLoadedMetadata={(e) => setTime({ t: 0, d: e.currentTarget.duration || 0 })}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration && el.currentTime / el.duration >= 0.9) completed.current = true;
          }}
          onPause={(e) => setTime({ t: e.currentTarget.currentTime, d: e.currentTarget.duration || 0 })}
          aria-label={`Proof video for ${listing.title}`}
        />
      )}

      {/* Gesture layer: tap pauses, double tap saves, hold (or right-click) opens the clip menu. */}
      {!photos && mode === 'play' && (
        <div
          className="absolute inset-0 touch-pan-y select-none"
          onPointerDown={g.down}
          onPointerMove={g.move}
          onPointerUp={g.up}
          onPointerCancel={g.cancel}
          onContextMenu={(e) => {
            if (!gestures?.onLongPress) return;
            e.preventDefault();
            gestures.onLongPress();
          }}
          aria-hidden
        />
      )}

      {mode === 'play' && paused && src && !photos && (
        <>
          <span className="glass pointer-events-none absolute left-1/2 top-1/2 flex size-[72px] -translate-x-1/2 -translate-y-1/2 animate-scale-in items-center justify-center rounded-full">
            <Play size={34} className="ml-1 fill-white text-white" aria-hidden />
          </span>
          <Scrubber
            className={
              seekOffset === 'feed'
                ? 'bottom-[calc(200px+env(safe-area-inset-bottom))] lg:bottom-28'
                : 'bottom-3'
            }
            time={time.t}
            duration={time.d}
            onSeek={(t) => {
              if (video.current) video.current.currentTime = t;
              setTime((x) => ({ ...x, t }));
            }}
          />
        </>
      )}
    </div>
  );
}

function Scrubber({
  time,
  duration,
  onSeek,
  className,
}: {
  time: number;
  duration: number;
  onSeek(t: number): void;
  className?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const pct = duration ? (time / duration) * 100 : 0;
  return (
    <div className={clsx('absolute inset-x-4 z-10 animate-fade-in', className)}>
      {dragging && (
        <span
          className="glass absolute -top-10 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-label tabular-nums"
          style={{ left: `${pct}%` }}
        >
          {fmt(time)} / {fmt(duration)}
        </span>
      )}
      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.05}
        value={time}
        aria-label="Seek"
        aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
        onChange={(e) => onSeek(Number(e.target.value))}
        onPointerDown={() => setDragging(true)}
        onPointerUp={() => setDragging(false)}
        onBlur={() => setDragging(false)}
        className="h-6 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-white/35 [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
        style={{
          background: `linear-gradient(to right, white ${pct}%, transparent ${pct}%) no-repeat center / 100% 4px`,
        }}
      />
    </div>
  );
}

/** Tap / double tap / long press on one element without blocking vertical scroll. */
function useGestures(g: ClipGestures | undefined, togglePause: () => void) {
  const s = useRef({
    x: 0,
    y: 0,
    hold: null as ReturnType<typeof setTimeout> | null,
    held: false,
    lastTap: 0,
    single: null as ReturnType<typeof setTimeout> | null,
  });
  const clearHold = () => {
    if (s.current.hold) clearTimeout(s.current.hold);
    s.current.hold = null;
  };
  useEffect(
    () => () => {
      clearHold();
      if (s.current.single) clearTimeout(s.current.single);
    },
    [],
  );
  return {
    down(e: RPointerEvent<HTMLDivElement>) {
      const st = s.current;
      st.x = e.clientX;
      st.y = e.clientY;
      st.held = false;
      clearHold();
      if (g?.onLongPress && e.pointerType !== 'mouse') {
        st.hold = setTimeout(() => {
          st.held = true;
          navigator.vibrate?.(12);
          g.onLongPress?.();
        }, 500);
      }
    },
    move(e: RPointerEvent<HTMLDivElement>) {
      if (Math.hypot(e.clientX - s.current.x, e.clientY - s.current.y) > 10) clearHold();
    },
    up(e: RPointerEvent<HTMLDivElement>) {
      const st = s.current;
      clearHold();
      if (e.button === 2 || st.held || Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) return;
      const now = performance.now();
      if (now - st.lastTap < 280) {
        if (st.single) clearTimeout(st.single);
        st.single = null;
        st.lastTap = 0;
        const box = e.currentTarget.getBoundingClientRect();
        g?.onDoubleTap?.(e.clientX - box.left, e.clientY - box.top);
        return;
      }
      st.lastTap = now;
      st.single = setTimeout(() => {
        st.single = null;
        (g?.onTap ?? togglePause)();
      }, 280);
    },
    cancel: clearHold,
  };
}

/** Swipeable photo pager with dots (photo-only listings). */
export function PhotoPager({
  images,
  title,
  fit = 'cover',
  onOpen,
}: {
  images: string[];
  title: string;
  fit?: 'cover' | 'contain';
  onOpen?: (index: number) => void;
}) {
  const [index, setIndex] = useState(0);
  return (
    <div className="relative h-full w-full">
      <div
        className="scrollbar-none flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {images.map((src, i) => (
          <button
            key={src}
            type="button"
            onClick={() => onOpen?.(i)}
            tabIndex={onOpen ? 0 : -1}
            aria-label={onOpen ? `Open photo ${i + 1} of ${images.length}` : undefined}
            className="relative h-full w-full shrink-0 snap-center"
          >
            <Img
              src={src}
              alt={i === 0 ? title : `${title}, photo ${i + 1}`}
              fill
              sizes="(min-width:1024px) 40vw, 100vw"
              priority={i === 0}
              className={fit === 'cover' ? 'object-cover' : 'object-contain'}
            />
          </button>
        ))}
      </div>
      {images.length > 1 && (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center gap-1.5" aria-hidden>
          {images.map((src, i) => (
            <span
              key={src}
              className={clsx(
                'h-1.5 rounded-full bg-white transition-all duration-300 ease-enter',
                i === index ? 'w-5 opacity-100' : 'w-1.5 opacity-55',
              )}
            />
          ))}
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        Photo {index + 1} of {images.length}
      </span>
    </div>
  );
}
