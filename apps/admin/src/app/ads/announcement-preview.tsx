'use client';

import clsx from 'clsx';
import { Bell, Megaphone, PartyPopper, Sparkles, Tag, X } from 'lucide-react';

export type AnnouncementTheme = 'accent' | 'violet' | 'sky' | 'pink' | 'green' | 'dark';
export type AnnouncementKind = 'notice' | 'promo' | 'deal' | 'celebration' | 'update';

/** Same palette as the web card (apps/web …/shell/announcements.tsx). */
export const THEMES: Record<AnnouncementTheme, { label: string; bg: string; ink: string; cta: string }> = {
  accent: { label: 'Accent', bg: '#FFC929', ink: '#141416', cta: 'bg-[#141416] text-white' },
  violet: { label: 'Violet', bg: '#6E56CF', ink: '#FFFFFF', cta: 'bg-white text-[#141416]' },
  sky: { label: 'Sky', bg: '#9FD3FF', ink: '#141416', cta: 'bg-[#141416] text-white' },
  pink: { label: 'Pink', bg: '#FFB3D9', ink: '#141416', cta: 'bg-[#141416] text-white' },
  green: { label: 'Green', bg: '#12B76A', ink: '#FFFFFF', cta: 'bg-white text-[#141416]' },
  dark: { label: 'Dark', bg: '#141416', ink: '#FFFFFF', cta: 'bg-[#FFC929] text-[#141416]' },
};

export const KINDS: Record<AnnouncementKind, { icon: typeof Bell; label: string }> = {
  notice: { icon: Bell, label: 'Notice' },
  promo: { icon: Megaphone, label: 'Promo' },
  deal: { icon: Tag, label: 'Deal' },
  celebration: { icon: PartyPopper, label: 'Celebration' },
  update: { icon: Sparkles, label: "What's new" },
};

const R = 26;
const C = 2 * Math.PI * R;

/**
 * The popup as people will see it (same layout as web and Android): centred card over a scrim.
 * An image fills the card width with any text over its bottom-left; a text-only notice is a tall
 * themed poster. The close button sits under the card with a ring counting down
 * `autoCloseSeconds` (looping here so it can be watched).
 */
export function AnnouncementPreview({
  kind,
  title,
  body,
  imageUrl,
  ctaLabel,
  linkUrl,
  theme,
  autoCloseSeconds,
  dismissible,
}: {
  kind: AnnouncementKind;
  title: string;
  body: string;
  imageUrl: string;
  ctaLabel: string;
  linkUrl: string;
  theme: AnnouncementTheme;
  autoCloseSeconds: number;
  dismissible: boolean;
}) {
  const t = THEMES[theme] ?? THEMES.accent;
  const k = KINDS[kind] ?? KINDS.notice;
  const Icon = k.icon;
  const timed = autoCloseSeconds >= 3 && autoCloseSeconds <= 60;
  const image = Boolean(imageUrl);
  const ink = image ? '#FFFFFF' : t.ink;
  const button = Boolean(ctaLabel.trim() && linkUrl);
  const hasText = Boolean(title.trim() || body.trim() || button);
  const ring = theme === 'dark' ? '#FFC929' : t.bg;

  const text = hasText && (
    <div className="space-y-2">
      {title.trim() && (
        <p className="break-words text-[22px] font-extrabold leading-[1.1] tracking-tight">{title}</p>
      )}
      {body.trim() && (
        <p className="whitespace-pre-line break-words text-sm leading-snug opacity-90">{body}</p>
      )}
      {button && (
        <span
          className={clsx(
            'mt-2 inline-flex h-10 items-center justify-center rounded-full px-5 text-sm font-bold',
            image ? 'bg-white text-[#141416]' : t.cta,
          )}
        >
          {ctaLabel}
        </span>
      )}
    </div>
  );

  return (
    <figure className="space-y-2">
      <div
        aria-label="Preview of announcement"
        role="img"
        className="relative flex min-h-[560px] items-center justify-center overflow-hidden rounded-2xl border bg-background p-6"
      >
        {/* A page behind the popup. */}
        <div aria-hidden className="absolute inset-0 space-y-3 p-4">
          <div className="h-6 w-24 rounded-full bg-surface-3" />
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="aspect-[4/5] rounded-xl bg-surface-2" />
            ))}
          </div>
        </div>
        <div aria-hidden className="absolute inset-0 bg-black/65 backdrop-blur-[4px]" />

        <div className="relative flex w-full max-w-[300px] flex-col items-center gap-5">
          <div
            className={clsx(
              'relative w-full overflow-hidden rounded-[24px] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.7)]',
              !image && 'flex aspect-[4/5] flex-col justify-end p-6',
            )}
            style={{ background: image ? '#141416' : t.bg, color: ink }}
          >
            {image ? (
              <>
                <img src={imageUrl} alt="" className="block w-full object-cover" />
                {hasText && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 pt-16">
                    {text}
                  </div>
                )}
              </>
            ) : (
              <>
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full opacity-40 blur-3xl"
                  style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.75), transparent 70%)' }}
                />
                <Icon
                  aria-hidden
                  strokeWidth={1.25}
                  className="pointer-events-none absolute right-5 top-5 size-20 opacity-15"
                />
                <span className="relative mb-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-black/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide">
                  <Icon size={13} aria-hidden />
                  {k.label}
                </span>
                <div className="relative">
                  {text || <p className="text-sm opacity-60">Add an image, a title or some text.</p>}
                </div>
              </>
            )}
          </div>

          <span className="relative flex size-12 items-center justify-center rounded-full bg-white/10 text-white">
            <svg viewBox="0 0 60 60" className="absolute inset-0 size-12 -rotate-90" aria-hidden>
              <circle cx="30" cy="30" r={R} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="3" />
              {timed && (
                <circle
                  key={autoCloseSeconds}
                  cx="30"
                  cy="30"
                  r={R}
                  fill="none"
                  stroke={ring}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={C}
                  strokeDashoffset={0}
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="0"
                    to={String(C)}
                    dur={`${autoCloseSeconds}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              )}
            </svg>
            <X size={22} strokeWidth={2.25} aria-hidden className="relative" />
          </span>
        </div>
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {timed ? `Closes by itself after ${autoCloseSeconds} s.` : 'Stays until closed.'}
        {dismissible ? ' Tapping outside closes it.' : ' Only the close button closes it.'}
      </figcaption>
    </figure>
  );
}
