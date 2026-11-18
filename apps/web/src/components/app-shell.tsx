'use client';

import clsx from 'clsx';
import { Compass, Home, Inbox, MapPin, Plus, Search, ShoppingBag, Store, User, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const SIDEBAR = [
  { href: '/', label: 'For You', icon: Home },
  { href: '/nearby', label: 'Nearby', icon: MapPin },
  { href: '/following', label: 'Following', icon: Users },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/sell', label: 'Sell', icon: Plus },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/seller', label: 'Seller hub', icon: Store },
];

const TABS = [
  { href: '/', label: 'For You', icon: Home },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/sell', label: 'Sell', icon: Plus, primary: true },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/account', label: 'Me', icon: User },
];

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname.startsWith(href);

/** Desktop: left sidebar. Phone: full-screen content with a 5-tab bar (Sell in the centre). */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-1 border-r border-border px-3 py-5 lg:flex">
        <Link href="/" className="mb-6 px-3 text-2xl font-extrabold tracking-tight">
          Pikzu<span className="text-accent">.</span>
        </Link>
        {SIDEBAR.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={clsx(
              'tap flex items-center gap-3 rounded-card px-3 font-medium transition-colors',
              isActive(pathname, href)
                ? 'bg-surface-2 text-text'
                : 'text-muted hover:bg-surface hover:text-text',
            )}
          >
            <Icon size={20} aria-hidden />
            {label}
          </Link>
        ))}
        <div className="mt-auto space-y-1 px-3 text-xs text-muted">
          <Link href="/help" className="block hover:text-text">
            Help desk
          </Link>
          <Link href="/about" className="block hover:text-text">
            About Pikzu
          </Link>
          <p>Buyer Protection on every in-app order.</p>
        </div>
      </aside>

      <main className="min-h-dvh pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">{children}</main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {TABS.map(({ href, label, icon: Icon, primary }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? 'page' : undefined}
            className={clsx(
              'tap flex flex-col items-center justify-center gap-0.5 py-2 text-[11px]',
              isActive(pathname, href) ? 'text-text' : 'text-muted',
            )}
          >
            {primary ? (
              <span className="flex h-8 w-12 items-center justify-center rounded-[10px] bg-accent text-accent-ink">
                <Icon size={20} aria-hidden />
              </span>
            ) : (
              <Icon size={22} aria-hidden />
            )}
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
