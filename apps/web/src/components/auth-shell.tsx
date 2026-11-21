'use client';

import { BadgeCheck, ShieldCheck, Video } from 'lucide-react';
import type { ReactNode } from 'react';
import { authClient } from '@/lib/auth-client';
import { Logo } from './shell/logo';
import { Button } from './ui';

const POINTS = [
  { icon: Video, title: 'A real video of every item', body: 'See the actual thing, not a stock photo.' },
  { icon: ShieldCheck, title: 'Buyer Protection', body: 'Your money is held until you confirm the item.' },
  { icon: BadgeCheck, title: 'Verified shops', body: 'ID-checked sellers carry a badge.' },
];

/**
 * Sign in / sign up / reset (§6.17): a brand panel beside the form on desktop, a compact
 * card on phones. Keeps the logic in each page; this is only the frame.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 pb-12 pt-5 sm:px-6 lg:grid-cols-[1fr_minmax(0,460px)] lg:items-stretch lg:pt-10">
      <aside className="prism relative hidden animate-rise-in flex-col justify-between overflow-hidden rounded-card p-9 text-ink lg:flex">
        <span className="cookie absolute -right-16 -top-16 size-64 bg-white/25" aria-hidden />
        <span className="clover absolute -bottom-20 -left-12 size-56 bg-white/20" aria-hidden />
        <div className="relative">
          <Logo />
        </div>
        <div className="relative space-y-6">
          <h2 className="max-w-sm text-display-m">Real videos. Real items. Real Nepal.</h2>
          <ul className="stagger space-y-4">
            {POINTS.map(({ icon: Icon, title: t, body }, i) => (
              <li key={t} className="flex gap-3" style={{ ['--i' as string]: i }}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/55">
                  <Icon size={19} aria-hidden />
                </span>
                <span>
                  <span className="block text-title-m">{t}</span>
                  <span className="block text-body-m opacity-75">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <section className="animate-rise-in rounded-card bg-surface p-5 shadow-e2 sm:p-8 [animation-delay:60ms]">
        <div className="mb-6 space-y-1.5">
          <h1 className="text-headline-l">{title}</h1>
          {subtitle && <p className="text-body-m text-muted">{subtitle}</p>}
        </div>
        <div className="space-y-5">{children}</div>
      </section>
    </div>
  );
}

/** "or" rule between the form and Google sign-in. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-body-s text-muted" role="separator">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function GoogleButton({ callbackURL }: { callbackURL: string }) {
  return (
    <Button
      variant="tonal"
      className="w-full"
      icon={
        <svg viewBox="0 0 48 48" width={18} height={18} aria-hidden>
          <path
            fill="#FFC107"
            d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
          />
          <path
            fill="#FF3D00"
            d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
          />
          <path
            fill="#4CAF50"
            d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
          />
          <path
            fill="#1976D2"
            d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
          />
        </svg>
      }
      onClick={() => authClient.signIn.social({ provider: 'google', callbackURL })}
    >
      Continue with Google
    </Button>
  );
}
