'use client';

import clsx from 'clsx';
import {
  ArrowLeft,
  ShieldCheck,
  Bell,
  CircleHelp,
  Compass,
  Heart,
  Home,
  Inbox,
  LogOut,
  MessageCircle,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShoppingBag,
  Store,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Badge, ButtonLink, IconButton, MenuDivider, MenuItem, Popover } from '@/components/ui';
import { authClient } from '@/lib/auth-client';
import { countInAppView, useBack, useBadges, useMe } from '@/lib/hooks';
import { disablePush } from '@/lib/push';
import { Announcements } from './announcements';
import { SignInPrompt } from './sign-in-prompt';
import { Logo } from './logo';
import { RAIL, isActive, isDeepRoute, isFeedRoute, isTopLevel, needsBackBar, parentOf } from './nav-config';
import { NotificationsPopover } from './notifications-popover';
import { SearchBox } from './search-box';

/**
 * Responsive shell (§5.1).
 * Desktop ≥1024: sticky acrylic header (logo, global search, Sell, Inbox, bell, avatar menu)
 * and a collapsible left rail. Phones/tablets: floating acrylic pill nav with the Marigold
 * Sell cookie, hidden on scroll down and on deep routes, plus a compact top bar on browse
 * pages. The feed is always dark and full height.
 */
/**
 * Soft navigation to these opens an overlay (@modal intercepts) over the current page, so the
 * shell must keep showing that page's chrome. Loaded directly, they are full pages.
 */
const OVERLAY_ROUTE = /^\/(sign-in|(@|%40)[^/]+\/[^/]+)\/?$/;

function useShellPath(pathname: string): string {
  const base = useRef<string | null>(null);
  if (base.current === null || !OVERLAY_ROUTE.test(pathname)) base.current = pathname;
  return base.current;
}

export function AppShell({ children }: { children: ReactNode }) {
  // The page under any overlay: feed stays dark, top bar and bottom nav don't change.
  const pathname = useShellPath(usePathname());
  const feed = isFeedRoute(pathname);
  const deep = isDeepRoute(pathname);
  const me = useMe();
  const signedIn = Boolean(me.data);
  const badges = useBadges(signedIn);
  const router = useRouter();
  // Signed out: warm the sign-in sheet (route code + data) while idle, so the first tap on a
  // members-only action opens it without a compile hitch.
  const signedOut = me.data === null;
  useEffect(() => {
    if (!signedOut) return;
    const warm = () => router.prefetch('/sign-in');
    const id =
      'requestIdleCallback' in window ? requestIdleCallback(warm, { timeout: 3000 }) : setTimeout(warm, 1500);
    return () =>
      'cancelIdleCallback' in window ? cancelIdleCallback(id as number) : clearTimeout(id as number);
  }, [signedOut, router]);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => setCollapsed(localStorage.getItem('pz:rail') === 'collapsed'), []);
  // Move focus to the new page for screen readers (not on first load).
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    countInAppView();
    // Leave focus alone if the new page already focused a field (e.g. the search box).
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const toggleRail = () => {
    setCollapsed((c) => {
      localStorage.setItem('pz:rail', c ? 'open' : 'collapsed');
      return !c;
    });
  };

  return (
    <>
      <a
        href="#main"
        className="fixed left-3 top-3 z-80 -translate-y-20 rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink focus:translate-y-0"
      >
        Skip to content
      </a>

      <DesktopHeader
        searchHidden={pathname === '/search'}
        signedIn={signedIn}
        me={me.data ?? null}
        badges={badges}
        loading={me.isPending}
      />
      <Announcements />
      <span data-sign-in-prompt hidden />
      <SignInPrompt />
      {deep
        ? needsBackBar(pathname) && <PhoneTopBar pathname={pathname} minimal notifications={0} />
        : // Explore and Search carry their own search field: no second search bar on phones.
          !feed &&
          pathname !== '/explore' &&
          pathname !== '/search' && (
            <PhoneTopBar pathname={pathname} notifications={signedIn ? badges.notifications : 0} />
          )}

      <div
        className={clsx(
          'lg:grid',
          collapsed ? 'lg:grid-cols-[76px_minmax(0,1fr)]' : 'lg:grid-cols-[232px_minmax(0,1fr)]',
        )}
      >
        <Rail collapsed={collapsed} onToggle={toggleRail} pathname={pathname} />
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className={clsx(
            'min-w-0 outline-none',
            feed ? 'force-dark' : !deep && 'pb-[calc(104px+env(safe-area-inset-bottom))] lg:pb-0',
          )}
        >
          {children}
        </main>
      </div>

      {!deep && <PillNav pathname={pathname} inbox={badges.inbox} dark={feed} signedIn={signedIn} />}
    </>
  );
}

function DesktopHeader({
  searchHidden,
  signedIn,
  me,
  badges,
  loading,
}: {
  searchHidden: boolean;
  signedIn: boolean;
  me: { name: string; email: string; seller: { handle: string } | null } | null;
  badges: { inbox: number; notifications: number };
  loading: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const signOut = async () => {
    await disablePush().catch(() => undefined);
    await authClient.signOut();
    qc.clear();
    router.push('/');
    router.refresh();
  };
  return (
    <header className="sticky top-0 z-40 hidden h-16 items-center gap-4 border-b border-border bg-bg px-4 lg:flex">
      <div className="w-[208px] shrink-0 pl-1">
        <Logo />
      </div>
      <div className="mx-auto w-full max-w-[560px]">
        {!searchHidden && (
          <Suspense fallback={<div className="h-11 rounded-lg bg-surface-2" />}>
            <SearchBox />
          </Suspense>
        )}
      </div>
      <div className="flex w-[300px] shrink-0 items-center justify-end gap-1.5">
        <ButtonLink href="/sell" size="sm" icon={<Plus size={18} aria-hidden />}>
          Sell
        </ButtonLink>
        {loading ? (
          <span className="size-9 animate-pulse rounded-full bg-surface-2" />
        ) : signedIn && me ? (
          <>
            <Link
              href="/inbox"
              aria-label={`Inbox${badges.inbox ? `, ${badges.inbox} unread` : ''}`}
              className="press relative flex size-10 items-center justify-center rounded-lg hover:bg-surface-2"
            >
              <MessageCircle size={21} aria-hidden />
              <Badge count={badges.inbox} />
            </Link>
            <NotificationsPopover count={badges.notifications} />
            <Popover
              label="Account menu"
              trigger={({ toggle, ...aria }) => (
                <button
                  type="button"
                  onClick={toggle}
                  {...aria}
                  aria-label="Account menu"
                  className="press ml-1 rounded-full"
                >
                  <Avatar name={me.name} size={36} />
                </button>
              )}
            >
              {(close) => (
                <div className="w-64">
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar name={me.name} size={40} />
                    <div className="min-w-0">
                      <p className="truncate text-title-s">{me.name}</p>
                      <p className="truncate text-body-s text-muted">{me.email}</p>
                    </div>
                  </div>
                  <MenuDivider />
                  <MenuItem href="/account" icon={<User />} onClick={close}>
                    Profile
                  </MenuItem>
                  <MenuItem href="/orders" icon={<ShoppingBag />} onClick={close}>
                    Orders
                  </MenuItem>
                  <MenuItem href="/saved" icon={<Heart />} onClick={close}>
                    Saved
                  </MenuItem>
                  <MenuItem href="/seller" icon={<Store />} onClick={close}>
                    {me.seller ? 'Seller hub' : 'Start selling'}
                  </MenuItem>
                  <MenuItem href="/account/settings" icon={<Monitor />} onClick={close}>
                    Display
                  </MenuItem>
                  <MenuItem href="/help" icon={<CircleHelp />} onClick={close}>
                    Help
                  </MenuItem>
                  <MenuDivider />
                  <MenuItem
                    icon={<LogOut />}
                    danger
                    onClick={() => {
                      close();
                      void signOut();
                    }}
                  >
                    Sign out
                  </MenuItem>
                </div>
              )}
            </Popover>
          </>
        ) : (
          <>
            <ButtonLink href="/sign-in" variant="ghost" size="sm">
              Sign in
            </ButtonLink>
            <ButtonLink href="/sign-up" variant="primary" size="sm">
              Join
            </ButtonLink>
          </>
        )}
      </div>
    </header>
  );
}

/** Rail groups: watching first, then your own stuff (TikTok / Instagram desktop layout). */
const RAIL_GROUPS = [
  { label: 'Discover', hrefs: ['/', '/following', '/nearby', '/explore'] },
  { label: 'You', hrefs: ['/saved', '/orders', '/seller'] },
];

function Rail({ collapsed, onToggle, pathname }: { collapsed: boolean; onToggle(): void; pathname: string }) {
  return (
    <nav
      aria-label="Sections"
      className="sticky top-16 hidden h-[calc(100dvh-64px)] flex-col overflow-y-auto overflow-x-hidden border-r border-border bg-bg px-2.5 py-3 lg:flex"
    >
      {RAIL_GROUPS.map((group, gi) => (
        <div key={group.label} className={clsx('space-y-0.5', gi > 0 && 'mt-3 border-t border-border pt-3')}>
          {!collapsed && gi > 0 && (
            <p className="px-3 pb-1 text-label uppercase tracking-wide text-muted animate-fade-in">
              {group.label}
            </p>
          )}
          {RAIL.filter((r) => group.hrefs.includes(r.href)).map(({ href, label, icon: Icon }) => {
            const on = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? 'page' : undefined}
                title={collapsed ? label : undefined}
                className={clsx(
                  'press group flex h-11 shrink-0 items-center rounded-lg text-body-l transition-colors duration-150',
                  // Collapsed: the icon sits dead centre in the rail (no label space, no left padding).
                  collapsed ? 'justify-center' : 'gap-3 px-3',
                  on
                    ? 'bg-surface-2 font-semibold text-text'
                    : 'text-muted hover:bg-surface-2/60 hover:text-text',
                )}
              >
                <Icon
                  size={22}
                  strokeWidth={on ? 2.4 : 1.8}
                  aria-hidden
                  className={clsx('shrink-0 transition-colors', on && 'text-accent')}
                />
                <span
                  className={clsx(
                    'whitespace-nowrap transition-opacity duration-200',
                    collapsed && 'sr-only',
                  )}
                >
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
      <div className="mt-auto pt-4">
        {!collapsed && (
          <p className="mb-2 flex items-start gap-2 px-3 text-body-s text-muted animate-fade-in">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-protected" aria-hidden />
            Buyer Protection: your money is held until you confirm the item.
          </p>
        )}
        <div className={clsx('flex items-center', collapsed ? 'flex-col gap-1' : 'justify-between px-1')}>
          {!collapsed && (
            <div className="flex gap-3 px-2 text-body-s text-muted">
              <Link href="/help" className="hover:text-text">
                Help
              </Link>
              <Link href="/about" className="hover:text-text">
                About
              </Link>
              <Link href="/terms" className="hover:text-text">
                Terms
              </Link>
            </div>
          )}
          <IconButton label={collapsed ? 'Expand menu' : 'Collapse menu'} size="sm" onClick={onToggle}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
          </IconButton>
        </div>
      </div>
    </nav>
  );
}

/**
 * Phone/tablet top bar: Back (off the tab roots), logo, search (a field on tablets, a link
 * to the search page on phones) and the bell. `minimal` is the slim back bar for deep pages.
 */
function PhoneTopBar({
  pathname,
  notifications,
  minimal = false,
}: {
  pathname: string;
  notifications: number;
  minimal?: boolean;
}) {
  const back = useBack(parentOf(pathname));
  const showBack = minimal || !isTopLevel(pathname);
  return (
    <header className="acrylic sticky top-0 z-40 flex h-14 items-center gap-1 border-b border-border px-2 pt-[env(safe-area-inset-top)] lg:hidden">
      {showBack && (
        <IconButton label="Back" onClick={back}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
      )}
      <Logo compact={showBack && !minimal} />
      {!minimal && (
        <>
          <div className="mx-2 hidden flex-1 sm:block">
            <Suspense fallback={null}>
              <SearchBox />
            </Suspense>
          </div>
          <div className="ml-auto flex items-center sm:ml-0">
            <Link
              href="/search"
              aria-label="Search"
              className="press flex size-11 items-center justify-center rounded-full hover:bg-surface-2 sm:hidden"
            >
              <Search size={21} aria-hidden />
            </Link>
            <Link
              href="/notifications"
              aria-label={`Notifications${notifications ? `, ${notifications} unread` : ''}`}
              className="press relative flex size-11 items-center justify-center rounded-full hover:bg-surface-2"
            >
              <Bell size={21} aria-hidden />
              <Badge count={notifications} />
            </Link>
          </div>
        </>
      )}
    </header>
  );
}

const PILL = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/sell', label: 'Sell', icon: Plus, fab: true },
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/account', label: 'You', icon: User },
] as const;

/**
 * Floating acrylic pill nav (phones + tablets). The selected tab grows into a Marigold pill
 * with its label (spring-tab); Sell is the Marigold cookie FAB. Hides while scrolling down.
 */
function PillNav({
  pathname,
  inbox,
  dark,
  signedIn,
}: {
  pathname: string;
  inbox: number;
  dark: boolean;
  signedIn: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (Math.abs(y - last) > 6) setHidden(y > last && y > 120);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => setHidden(false), [pathname]);

  const homeActive = isFeedRoute(pathname);
  return (
    <nav
      aria-label="Main"
      className={clsx(
        'fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(12px+env(safe-area-inset-bottom))] lg:hidden',
        'pointer-events-none transition-transform duration-[260ms] ease-enter will-change-transform',
        hidden && 'translate-y-[140%]',
        dark && 'force-dark !bg-transparent',
      )}
    >
      <div className="pointer-events-auto flex h-16 w-full max-w-md items-center rounded-full border border-border bg-surface px-1.5 shadow-e3">
        {PILL.map((item) => {
          const Icon = item.icon;
          const on = item.href === '/' ? homeActive : isActive(pathname, item.href);
          if ('fab' in item) {
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label="Sell an item"
                aria-current={on ? 'page' : undefined}
                className="press relative mx-1 flex size-13 shrink-0 items-center justify-center"
              >
                <span className="cookie absolute inset-0 bg-accent transition-transform duration-500 ease-enter hover:rotate-45" />
                <Icon size={26} strokeWidth={2.4} className="relative text-accent-ink" aria-hidden />
              </Link>
            );
          }
          const href = item.href === '/account' && !signedIn ? '/sign-in' : item.href;
          return (
            <Link
              key={item.href}
              href={href}
              aria-current={on ? 'page' : undefined}
              aria-label={item.href === '/inbox' && inbox ? `Inbox, ${inbox} unread` : item.label}
              className={clsx(
                'press relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5',
                on ? 'text-text' : 'text-muted hover:text-text',
              )}
            >
              {/* M3 active indicator: grows from the icon (transform + opacity only, no layout). */}
              <span
                aria-hidden
                className={clsx(
                  'absolute top-1.5 h-8 w-14 rounded-full bg-accent',
                  on ? 'scale-100 opacity-100' : 'scale-x-50 opacity-0',
                )}
                style={{
                  transitionProperty: 'transform, opacity',
                  transitionDuration: 'var(--pz-spring-tab-dur)',
                  transitionTimingFunction: 'var(--pz-spring-tab)',
                }}
              />
              <span className={clsx('relative flex h-8 items-center', on && 'text-accent-ink')}>
                <Icon size={22} strokeWidth={on ? 2.3 : 1.9} aria-hidden />
                {item.href === '/inbox' && <Badge count={inbox} className="-right-2 -top-1" />}
              </span>
              <span className={clsx('text-[11px] leading-none', on ? 'font-semibold' : 'font-medium')}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
