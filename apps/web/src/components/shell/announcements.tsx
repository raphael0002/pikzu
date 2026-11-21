'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, Megaphone, PartyPopper, Sparkles, Tag, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { announcementHref, isAnnouncementDue } from '@/lib/announcements';

export interface Announcement {
  id: string;
  kind: 'notice' | 'promo' | 'deal' | 'celebration' | 'update';
  title: string | null;
  body: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  linkUrl: string | null;
  theme: 'accent' | 'violet' | 'sky' | 'pink' | 'green' | 'dark';
  autoCloseSeconds: number;
  frequency: 'once' | 'session' | 'daily' | 'always';
  dismissible: boolean;
  updatedAt: string;
}

const THEME: Record<Announcement['theme'], { bg: string; ink: string; cta: string }> = {
  accent: { bg: '#FFC929', ink: '#141416', cta: 'bg-[#141416] text-white' },
  violet: { bg: '#6E56CF', ink: '#FFFFFF', cta: 'bg-white text-[#141416]' },
  sky: { bg: '#9FD3FF', ink: '#141416', cta: 'bg-[#141416] text-white' },
  pink: { bg: '#FFB3D9', ink: '#141416', cta: 'bg-[#141416] text-white' },
  green: { bg: '#12B76A', ink: '#FFFFFF', cta: 'bg-white text-[#141416]' },
  dark: { bg: '#141416', ink: '#FFFFFF', cta: 'bg-[#FFC929] text-[#141416]' },
};
const KIND = {
  notice: { icon: Bell, label: 'Notice' },
  promo: { icon: Megaphone, label: 'Promo' },
  deal: { icon: Tag, label: 'Deal' },
  celebration: { icon: PartyPopper, label: 'Celebration' },
  update: { icon: Sparkles, label: "What's new" },
} as const;

/** Flows where a popup would get in the way. */
const QUIET = [
  /^\/checkout/,
  /^\/sign-(in|up)/,
  /^\/sell/,
  /^\/orders\/[^/]+\/pay/,
  /^\/(reset|forgot)-password/,
  // Reading pages (often opened from the app): legal, help and about.
  /^\/(terms|privacy|about|help|support|platform|welcome)(\/|$)/,
];

const SEEN_KEY = 'pz:ann-seen';
const shownThisLoad = new Set<string>();

function isDue(a: Announcement): boolean {
  const key = `${a.id}:${a.updatedAt}`;
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
    return isAnnouncementDue(a.frequency, {
      lastSeen: seen[key],
      sessionSeen: Boolean(sessionStorage.getItem(`${SEEN_KEY}:${key}`)),
      loadSeen: shownThisLoad.has(key),
    });
  } catch {
    return !shownThisLoad.has(key);
  }
}

function markSeen(a: Announcement) {
  const key = `${a.id}:${a.updatedAt}`;
  shownThisLoad.add(key);
  try {
    if (a.frequency === 'session') sessionStorage.setItem(`${SEEN_KEY}:${key}`, '1');
    else {
      const seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
      seen[key] = Date.now();
      // Keep the map small: drop entries older than 60 days.
      for (const [k, t] of Object.entries(seen)) if (Date.now() - t > 60 * 86_400_000) delete seen[k];
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    }
  } catch {
    /* storage blocked: still shown once per load */
  }
}

const track = (id: string, type: 'view' | 'click' | 'dismiss') =>
  void api(`/announcements/${id}/events`, { method: 'POST', json: { type } }).catch(() => undefined);

/**
 * Admin announcements (notices, promos, deals, celebrations) as a centred deck over a blurred
 * scrim. Several due at once form a stack: the next cards peek behind, the deck advances by itself
 * when the countdown ring under it runs out, and people can swipe or tap the dots to move. Close
 * dismisses the whole deck.
 */
export function Announcements() {
  const pathname = usePathname();
  const quiet = QUIET.some((r) => r.test(pathname));
  const { data } = useQuery({
    queryKey: ['announcements'],
    queryFn: () => api<Announcement[]>('/announcements?platform=web'),
    staleTime: 5 * 60_000,
  });
  const [deck, setDeck] = useState<Announcement[] | null>(null);
  const [leaving, setLeaving] = useState(false);

  // Picked once per load, as soon as the first page has painted (no long wait).
  useEffect(() => {
    if (deck || quiet || !data?.length) return;
    const due = data.filter(isDue);
    if (!due.length) return;
    const t = setTimeout(() => {
      for (const a of due) markSeen(a);
      setLeaving(false);
      setDeck(due);
    }, 350);
    return () => clearTimeout(t);
  }, [data, deck, quiet]);

  const close = useCallback(
    (reason: 'dismiss' | 'click' | 'timeout', current?: Announcement) => {
      if (!deck || leaving) return;
      if (reason === 'dismiss' && current) track(current.id, 'dismiss');
      setLeaving(true);
      setTimeout(() => setDeck([]), 220);
    },
    [deck, leaving],
  );

  if (!deck?.length) return null;
  return <AnnouncementDeck deck={deck} leaving={leaving} onClose={close} />;
}

function AnnouncementDeck({
  deck,
  leaving,
  onClose,
}: {
  deck: Announcement[];
  leaving: boolean;
  onClose(reason: 'dismiss' | 'click' | 'timeout', current?: Announcement): void;
}) {
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState<{ x: number; dx: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const current = deck[index]!;
  const viewed = useRef(new Set<string>());

  useEffect(() => {
    if (viewed.current.has(current.id)) return;
    viewed.current.add(current.id);
    track(current.id, 'view');
  }, [current.id]);

  const go = useCallback((to: number) => setIndex(Math.max(0, Math.min(deck.length - 1, to))), [deck.length]);
  const advance = useCallback(() => {
    if (index < deck.length - 1) go(index + 1);
    else onClose('timeout');
  }, [index, deck.length, go, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && current.dismissible) onClose('dismiss', current);
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, index, go, onClose]);

  const timed = current.autoCloseSeconds > 0;
  const theme = THEME[current.theme] ?? THEME.accent;
  const R = 26;
  const C = 2 * Math.PI * R;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center overflow-hidden px-6 py-[max(20px,env(safe-area-inset-top))]"
      role="dialog"
      aria-modal="true"
      aria-roledescription="carousel"
      aria-label={deck.length > 1 ? `Announcements, ${index + 1} of ${deck.length}` : 'Announcement'}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={() => current.dismissible && onClose('dismiss', current)}
        className={clsx(
          'fixed inset-0 cursor-default bg-black/55 backdrop-blur-lg transition-opacity duration-200',
          leaving ? 'opacity-0' : 'animate-fade-in',
        )}
      />
      <div
        data-ann
        className={clsx(
          'relative flex flex-col items-center gap-6',
          'transition-[opacity,transform] duration-200 ease-exit',
          leaving ? 'translate-y-4 scale-95 opacity-0' : 'animate-ann-in',
        )}
        style={{ width: 'min(460px, calc(100vw - 32px), calc((100dvh - 190px) * 0.75))' }}
      >
        <div
          ref={stage}
          className={clsx('relative aspect-[3/4] w-full touch-pan-y select-none', deck.length > 1 && 'mt-8')}
          onPointerDown={(e) => {
            if (deck.length < 2) return;
            setDrag({ x: e.clientX, dx: 0 });
          }}
          onPointerMove={(e) => {
            if (drag)
              setDrag({
                x: drag.x,
                dx: Math.max(
                  index === deck.length - 1 ? -60 : -9999,
                  Math.min(index === 0 ? 60 : 9999, e.clientX - drag.x),
                ),
              });
          }}
          onPointerUp={() => {
            if (!drag) return;
            if (drag.dx < -60) go(index + 1);
            else if (drag.dx > 60) go(index - 1);
            setDrag(null);
          }}
          onPointerLeave={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          // A real swipe must not also follow the card's link.
          onClickCapture={(e) => {
            if (drag && Math.abs(drag.dx) > 8) e.preventDefault();
          }}
        >
          {deck.map((a, i) => {
            // Fractional distance from the front: dragging moves the whole stack continuously.
            const width = stage.current?.offsetWidth || 400;
            const rel = i - (index - (drag?.dx ?? 0) / width);
            const k = i - index;
            if (rel > 3 || rel < -1.2) return null;
            const style =
              rel < 0
                ? {
                    transform: `translateX(${rel * 112}%) rotate(${rel * 7}deg)`,
                    opacity: Math.max(0, 1 + rel),
                    zIndex: 20,
                  }
                : {
                    transform: `translateY(${-Math.min(rel, 3) * 16}px) scale(${1 - Math.min(rel, 3) * 0.055})`,
                    opacity: rel <= 1 ? 1 : Math.max(0, 1 - (rel - 1) * 0.5),
                    zIndex: 10 - k,
                    filter: `brightness(${1 - Math.min(rel, 1) * 0.3})`,
                  };
            return (
              <div
                key={a.id}
                aria-hidden={k !== 0}
                className={clsx(
                  'absolute inset-0 origin-top',
                  !drag &&
                    'transition-[transform,opacity,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  k !== 0 && 'pointer-events-none',
                )}
                style={style}
              >
                <AnnouncementCard a={a} onClick={() => onClose('click', a)} />
              </div>
            );
          })}
        </div>

        {deck.length > 1 && (
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose announcement">
            {deck.map((a, i) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Announcement ${i + 1}`}
                onClick={() => go(i)}
                className={clsx(
                  'h-2 rounded-full transition-all duration-300',
                  i === index ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/70',
                )}
              />
            ))}
          </div>
        )}

        {/* Close sits under the deck; its ring counts down to the next card (or closing). */}
        <button
          type="button"
          autoFocus
          aria-label={timed ? `Close (moves on by itself in ${current.autoCloseSeconds} seconds)` : 'Close'}
          onClick={() => onClose('dismiss', current)}
          className="press relative flex size-14 shrink-0 items-center justify-center rounded-full bg-white/10 text-white outline-none backdrop-blur-md transition hover:bg-white/20 focus-visible:bg-white/25"
        >
          <svg viewBox="0 0 60 60" className="absolute inset-0 size-14 -rotate-90" aria-hidden>
            <circle cx="30" cy="30" r={R} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="3" />
            {timed && !drag && (
              <circle
                key={`${current.id}-${index}`}
                cx="30"
                cy="30"
                r={R}
                fill="none"
                stroke={theme.bg === '#141416' ? '#FFC929' : theme.bg}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={C}
                className="ann-ring"
                style={{
                  ['--ann-dur' as string]: `${current.autoCloseSeconds}s`,
                  ['--ring' as string]: `${C}`,
                }}
                onAnimationEnd={advance}
              />
            )}
          </svg>
          <X size={24} strokeWidth={2.25} aria-hidden className="relative" />
        </button>
      </div>
    </div>
  );
}

/**
 * One card, 4:5: an image fills it with any title, text and button over its bottom-left; a
 * text-only notice is a themed poster with room on every side. Title is optional.
 */
export function AnnouncementCard({ a, onClick }: { a: Announcement; onClick(): void }) {
  const theme = THEME[a.theme] ?? THEME.accent;
  const kind = KIND[a.kind] ?? KIND.notice;
  const Icon = kind.icon;
  const href = announcementHref(a.linkUrl);
  const external = href?.startsWith('https://');
  const image = Boolean(a.imageUrl);
  const ink = image ? '#FFFFFF' : theme.ink;
  const hasText = Boolean(a.title || a.body || (href && a.ctaLabel));
  const linkProps = {
    target: external ? '_blank' : undefined,
    rel: external ? 'noopener noreferrer' : undefined,
    draggable: false,
    onClick: () => {
      track(a.id, 'click');
      onClick();
    },
  };

  const text = hasText && (
    <div className="space-y-2.5">
      {a.title && (
        <h2 className="text-balance text-[28px] font-extrabold leading-[1.08] tracking-tight sm:text-[30px]">
          {a.title}
        </h2>
      )}
      {a.body && <p className="max-w-[34ch] text-[15px] leading-snug opacity-90">{a.body}</p>}
      {href && a.ctaLabel && (
        <Link
          href={href}
          {...linkProps}
          className={clsx(
            'press !mt-4 inline-flex h-12 items-center justify-center rounded-full px-7 text-[15px] font-bold transition hover:opacity-90',
            image ? 'bg-white text-[#141416]' : theme.cta,
          )}
        >
          {a.ctaLabel}
        </Link>
      )}
    </div>
  );

  const card = (
    <div
      className={clsx(
        'relative flex h-full w-full flex-col justify-end overflow-hidden rounded-[30px] shadow-[0_32px_90px_-16px_rgba(0,0,0,0.75)]',
        !image && 'p-8',
      )}
      style={{ background: image ? '#141416' : theme.bg, color: ink }}
    >
      {image ? (
        <>
          <img
            src={a.imageUrl!}
            alt={a.title ?? ''}
            draggable={false}
            className="absolute inset-0 size-full object-cover"
          />
          {hasText && (
            <div className="relative bg-gradient-to-t from-black/85 via-black/45 to-transparent p-7 pt-24">
              {text}
            </div>
          )}
        </>
      ) : (
        <>
          {/* Soft light and a large kind mark give a text-only card some depth. */}
          <span
            aria-hidden
            className="pointer-events-none absolute -right-20 -top-20 size-80 rounded-full opacity-40 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.75), transparent 70%)' }}
          />
          <Icon
            aria-hidden
            strokeWidth={1.25}
            className="pointer-events-none absolute right-7 top-7 size-32 opacity-15"
          />
          <span className="relative mb-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-black/10 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wide">
            <Icon size={14} aria-hidden />
            {kind.label}
          </span>
          <div className="relative">{text}</div>
        </>
      )}
    </div>
  );

  // No button: the whole card opens the link.
  return href && !a.ctaLabel ? (
    <Link href={href} {...linkProps} className="block size-full">
      {card}
    </Link>
  ) : (
    card
  );
}
