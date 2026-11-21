'use client';

import { formatNpr } from '@pikzu/contracts';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Keyboard,
  Map,
  MapPin,
  MoreHorizontal,
  Search,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import { useMedia, useStartChat, pushSignIn } from '@/lib/hooks';
import { priceNow } from '@/lib/price';
import type { FeedPage, ListingCard } from '@/lib/types';
import { ClipPlayer } from '../clip-player';
import { OfferSheet } from '../offer-sheet';
import { Button, ButtonLink, EmptyState, Popover, ShareSheet, Sheet, TabsUnderline, useToast } from '../ui';
import { ClipMenu, type NotInterestedReason } from './clip-menu';
import { ActionRail, ClipInfo, ProductCard, RailButton } from './overlay';
import { ProductPanel } from './product-panel';
import { OnboardingGate } from '../onboarding/onboarding-gate';

export type FeedTab = 'for_you' | 'nearby' | 'following';
const TAB_PATH: Record<FeedTab, string> = { for_you: '/', following: '/following', nearby: '/nearby' };
const LOCATION_KEY = 'pz:nearbyLocation';

interface Burst {
  id: number;
  x: number;
  y: number;
  r: number;
}

/**
 * The home feed (§6.1). Phones: full-screen vertical snap feed, always dark, tabs on top,
 * ClipInfo + glass ProductCard + right rail, tap / double-tap / hold gestures, clip menu,
 * pull to refresh. Desktop: Boontar three-column stage with the product panel, chevrons and
 * keyboard shortcuts scoped to the feed. The active clip plays, the next two preload.
 */
export function Feed({ tab }: { tab: FeedTab }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const desktop = useMedia('(min-width: 1024px)');
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const needsLocation = tab === 'nearby' && !location;

  useEffect(() => {
    if (tab !== 'nearby') return;
    const saved = sessionStorage.getItem(LOCATION_KEY);
    if (saved) setLocation(JSON.parse(saved));
  }, [tab]);

  const queryKey = useMemo(() => ['feed', tab, location?.lat, location?.lng], [tab, location]);
  const query = useInfiniteQuery({
    queryKey,
    enabled: !needsLocation,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ tab, limit: '8' });
      if (pageParam) params.set('cursor', pageParam);
      if (location) {
        params.set('lat', String(location.lat));
        params.set('lng', String(location.lng));
      }
      return api<FeedPage>(`/feed?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const [hidden, setHidden] = useState<{ ids: Set<string>; sellers: Set<string>; cats: Set<string> }>(() => ({
    ids: new Set(),
    sellers: new Set(),
    cats: new Set(),
  }));
  const [active, setActive] = useState(0);
  const all = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  // "Not interested" drops matching upcoming clips at once (never the one being watched).
  const items = useMemo(
    () =>
      all.filter(
        (l, i) =>
          i <= active ||
          !(hidden.ids.has(l.id) || hidden.sellers.has(l.seller.id) || hidden.cats.has(l.categorySlug)),
      ),
    [all, hidden, active],
  );

  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(1);
  const [clear, setClear] = useState(false);
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  const [offer, setOffer] = useState(false);
  const [keys, setKeys] = useState(false);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const region = useRef<HTMLElement>(null);
  const chat = useStartChat();

  // Track the slide in view.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll('[data-index]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items.length]);

  useEffect(() => {
    setPaused(false);
    setRate(1);
  }, [active]);

  // Pause while an item overlay (intercepted watch page) is open on top of the feed.
  useEffect(() => {
    const on = (e: Event) => setPaused((e as CustomEvent<boolean>).detail);
    window.addEventListener('pz:overlay', on);
    return () => window.removeEventListener('pz:overlay', on);
  }, []);

  // Fetch more before the end.
  useEffect(() => {
    if (active >= items.length - 3 && query.hasNextPage && !query.isFetchingNextPage)
      void query.fetchNextPage();
  }, [active, items.length, query]);

  // Keyboard focus lives in the feed region so shortcuts work right away (desktop).
  useEffect(() => {
    if (desktop) region.current?.focus({ preventScroll: true });
  }, [desktop, items.length > 0]);

  const current = items[active] ?? items[0];

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(items.length - 1, to));
      const el = scroller.current?.querySelector<HTMLElement>(`[data-index="${next}"]`);
      el?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    },
    [items.length],
  );

  const recordView = useCallback((listingId: string, watchedMs: number, completed: boolean) => {
    if (watchedMs < 1500) return;
    void api(`/listings/${listingId}/views`, {
      method: 'POST',
      json: { watchedMs: Math.min(watchedMs, 600_000), completed },
    }).catch(() => undefined);
  }, []);

  /** Optimistically flip `saved` on a card inside the cached pages. */
  const patchCard = useCallback(
    (id: string, patch: Partial<ListingCard>) => {
      qc.setQueryData<InfiniteData<FeedPage>>(queryKey, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((p) => ({
                ...p,
                items: p.items.map((l) => (l.id === id ? { ...l, ...patch } : l)),
              })),
            }
          : data,
      );
    },
    [qc, queryKey],
  );

  const toggleSave = useCallback(
    async (card: ListingCard, forceSave = false) => {
      if (forceSave && card.saved) return;
      // Known signed out: ask to sign in straight away (no optimistic flip and rollback,
      // which re-rendered the whole feed twice under the opening sheet).
      if (qc.getQueryData(['me']) === null) {
        pushSignIn(router, TAB_PATH[tab]);
        return;
      }
      const next = !card.saved;
      patchCard(card.id, { saved: next, saveCount: Math.max(0, card.saveCount + (next ? 1 : -1)) });
      try {
        await api(`/listings/${card.id}/save`, { method: next ? 'POST' : 'DELETE' });
      } catch (error) {
        patchCard(card.id, { saved: card.saved, saveCount: card.saveCount });
        if ((error as { status?: number }).status === 401) pushSignIn(router, TAB_PATH[tab]);
      }
    },
    [patchCard, router, tab, qc],
  );

  const notInterested = useCallback(
    (card: ListingCard, reason: NotInterestedReason) => {
      setHidden((h) => ({
        ids: reason === 'item' ? new Set(h.ids).add(card.id) : h.ids,
        sellers: reason === 'seller' ? new Set(h.sellers).add(card.seller.id) : h.sellers,
        cats: reason === 'category' ? new Set(h.cats).add(card.categorySlug) : h.cats,
      }));
      void api('/feed/not-interested', { method: 'POST', json: { listingId: card.id, reason } }).catch(
        () => undefined,
      );
      toast({
        message:
          reason === 'item'
            ? "Got it. You won't see this item again."
            : reason === 'seller'
              ? `Hiding @${card.seller.handle} for a week.`
              : "You'll see fewer like this.",
      });
      setTimeout(() => go(active + 1), 120);
    },
    [toast, go, active],
  );

  const burst = (x: number, y: number) => {
    const b = { id: Date.now() + Math.random(), x, y, r: Math.round(Math.random() * 30 - 15) };
    setBursts((all) => [...all, b]);
    setTimeout(() => setBursts((all) => all.filter((i) => i.id !== b.id)), 800);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, [role=dialog], dialog')) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !current) return;
    const k = e.key.toLowerCase();
    const map: Record<string, () => void> = {
      arrowdown: () => go(active + 1),
      j: () => go(active + 1),
      arrowup: () => go(active - 1),
      k: () => go(active - 1),
      ' ': () => setPaused((p) => !p),
      l: () => void toggleSave(current),
      s: () => setShare(true),
      b: () => current.status === 'active' && router.push(`/checkout/${current.id}`),
      '?': () => setKeys(true),
    };
    if (k === 'm') {
      (
        document.querySelector('[aria-label="Mute"],[aria-label="Unmute"]') as HTMLButtonElement | null
      )?.click();
      e.preventDefault();
      return;
    }
    const fn = map[k] ?? (e.key === '?' ? map['?'] : undefined);
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  // Pull to refresh on the first clip (touch overscroll).
  const pull = useRef<{ y: number; dy: number } | null>(null);
  const [pullDy, setPullDy] = useState(0);

  const tabs = (
    <TabsUnderline<FeedTab>
      label="Feed"
      onDark
      value={tab}
      onChange={(t) => router.replace(TAB_PATH[t], { scroll: false })}
      items={[
        { value: 'for_you', label: 'For you' },
        { value: 'following', label: 'Following' },
        { value: 'nearby', label: 'Nearby' },
      ]}
    />
  );

  return (
    <div className="force-dark relative lg:grid lg:grid-cols-[minmax(0,1fr)_420px]">
      <section
        ref={region}
        tabIndex={-1}
        aria-label="Clips feed. Use up and down arrows to browse, press ? for shortcuts"
        onKeyDown={onKeyDown}
        className="relative h-dvh bg-black outline-none lg:h-[calc(100dvh-64px)]"
      >
        {/* Top bar over the stage. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/55 to-transparent px-2 pb-6 pt-[calc(6px+env(safe-area-inset-top))] lg:h-16 lg:bg-none lg:px-4 lg:pb-0 lg:pt-1">
          <div className="pointer-events-auto w-12">
            {tab === 'nearby' && (
              <Link
                href="/map"
                aria-label="Nearby on a map"
                className="press flex size-12 items-center justify-center text-white"
              >
                <Map size={24} aria-hidden />
              </Link>
            )}
          </div>
          <div className="pointer-events-auto">{tabs}</div>
          <div className="pointer-events-auto w-12">
            <Link
              href="/search"
              aria-label="Search"
              className="press flex size-12 items-center justify-center text-white lg:hidden"
            >
              <Search size={24} aria-hidden />
            </Link>
            <button
              type="button"
              onClick={() => setKeys(true)}
              aria-label="Keyboard shortcuts"
              className="press hidden size-12 items-center justify-center text-white/80 hover:text-white lg:flex"
            >
              <Keyboard size={22} aria-hidden />
            </button>
          </div>
        </div>

        {needsLocation ? (
          <LocationPrimer
            error={locError}
            onLocate={() =>
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  const loc = { lat: +p.coords.latitude.toFixed(3), lng: +p.coords.longitude.toFixed(3) };
                  sessionStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
                  setLocError(null);
                  setLocation(loc);
                },
                () => setLocError('Allow rough location to see items near you.'),
                { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
              )
            }
          />
        ) : query.isPending ? (
          <FeedSkeleton />
        ) : query.isError ? (
          <Centered>
            <EmptyState
              title="Couldn't load clips"
              body="Check your connection and try again."
              action={<Button onClick={() => void query.refetch()}>Try again</Button>}
            />
          </Centered>
        ) : items.length === 0 ? (
          <Centered>
            <EmptyState
              icon={tab === 'following' ? Users : tab === 'nearby' ? MapPin : Compass}
              title={
                tab === 'following'
                  ? 'No drops from your shops yet'
                  : tab === 'nearby'
                    ? 'Nothing listed nearby yet'
                    : 'No clips yet'
              }
              body={
                tab === 'following'
                  ? 'Follow shops you like and their new clips land here first.'
                  : tab === 'nearby'
                    ? 'Items within a short ride of you show up here.'
                    : "New listings appear here the moment they're approved."
              }
              action={<ButtonLink href="/explore">Explore shops</ButtonLink>}
            />
          </Centered>
        ) : (
          <div
            ref={scroller}
            className="scrollbar-none h-full snap-y snap-mandatory overflow-y-scroll overscroll-y-contain"
            onTouchStart={(e) => {
              if (scroller.current?.scrollTop === 0) pull.current = { y: e.touches[0]!.clientY, dy: 0 };
            }}
            onTouchMove={(e) => {
              if (!pull.current) return;
              const dy = Math.max(0, e.touches[0]!.clientY - pull.current.y);
              pull.current.dy = dy;
              setPullDy(Math.min(dy, 120));
            }}
            onTouchEnd={() => {
              if (pull.current && pull.current.dy > 90) void query.refetch();
              pull.current = null;
              setPullDy(0);
            }}
          >
            {(pullDy > 0 || (query.isRefetching && !query.isFetchingNextPage)) && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-label text-ink"
                style={{ opacity: query.isRefetching ? 1 : pullDy / 90 }}
              >
                {query.isRefetching ? 'Refreshing…' : pullDy > 90 ? 'Release to refresh' : 'Pull to refresh'}
              </div>
            )}
            {items.map((item, index) => {
              const mode =
                index === active ? 'play' : index > active && index <= active + 2 ? 'preload' : 'poster';
              return (
                <article
                  key={item.id}
                  data-index={index}
                  aria-label={`${item.title}, ${formatNpr(priceNow(item))}`}
                  aria-current={index === active ? 'true' : undefined}
                  className="relative flex h-full snap-start snap-always items-center justify-center lg:pb-5 lg:pt-16"
                >
                  <div className="relative h-full w-full overflow-hidden lg:aspect-[9/16] lg:w-auto lg:rounded-card">
                    <ClipPlayer
                      listing={item}
                      mode={mode}
                      paused={index === active && paused}
                      onPausedChange={setPaused}
                      rate={index === active ? rate : 1}
                      onWatched={(ms, done) => recordView(item.id, ms, done)}
                      gestures={{
                        onTap: clear ? () => setClear(false) : undefined,
                        onDoubleTap: (x, y) => {
                          burst(x, y);
                          void toggleSave(item, true);
                        },
                        onLongPress: () => setMenu(true),
                      }}
                    />
                    {index === active &&
                      bursts.map((b) => (
                        <span
                          key={b.id}
                          aria-hidden
                          className="pointer-events-none absolute z-10"
                          style={{
                            left: b.x,
                            top: b.y,
                            ['--r' as string]: `${b.r}deg`,
                            animation: 'heart-burst 800ms var(--pz-ease-enter) both',
                          }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="size-24 fill-[var(--pz-color-heart)] drop-shadow-[0_4px_18px_rgb(0_0_0/0.35)]"
                          >
                            <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 2.9 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.8 0 5.8 4 4.3 7.3C19.5 16.4 12 21 12 21z" />
                          </svg>
                        </span>
                      ))}

                    {/* Overlay. */}
                    <div
                      className={clsx(
                        'pointer-events-none absolute inset-0 transition-opacity duration-200',
                        clear && index === active ? 'opacity-0' : 'opacity-100',
                      )}
                    >
                      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                      <div className="pointer-events-auto absolute bottom-[calc(96px+env(safe-area-inset-bottom))] left-3 right-3 space-y-2.5 lg:bottom-5 lg:left-4 lg:right-20">
                        <div className="pr-16 lg:pr-0">
                          <ClipInfo card={item} />
                        </div>
                        <div className="lg:hidden">
                          <ProductCard card={item} onBuy={() => router.push(`/checkout/${item.id}`)} />
                        </div>
                      </div>
                      <ActionRail
                        card={item}
                        className="pointer-events-auto absolute bottom-[calc(170px+env(safe-area-inset-bottom))] right-1.5 lg:bottom-5 lg:right-3"
                        onSaved={(saved) =>
                          patchCard(item.id, {
                            saved,
                            saveCount: Math.max(0, item.saveCount + (saved ? 1 : -1)),
                          })
                        }
                        onAsk={() => chat.mutate(item.id)}
                        onShare={() => setShare(true)}
                        more={
                          desktop ? (
                            <Popover
                              label="Clip options"
                              side="top"
                              className="w-80"
                              trigger={({ toggle, open: _open, ...aria }) => (
                                <RailButton label="More" hideLabel onClick={toggle} {...aria}>
                                  <MoreHorizontal size={28} aria-hidden />
                                </RailButton>
                              )}
                            >
                              {(close) => (
                                <ClipMenu
                                  card={item}
                                  rate={rate}
                                  onRate={setRate}
                                  onClearDisplay={() => setClear(true)}
                                  onSave={() => void toggleSave(item)}
                                  onShare={() => setShare(true)}
                                  onNotInterested={(r) => notInterested(item, r)}
                                  close={close}
                                />
                              )}
                            </Popover>
                          ) : (
                            <RailButton
                              label="More"
                              hideLabel
                              onClick={() => setMenu(true)}
                              aria-haspopup="dialog"
                            >
                              <MoreHorizontal size={28} aria-hidden />
                            </RailButton>
                          )
                        }
                      />
                    </div>
                  </div>
                </article>
              );
            })}
            {query.isFetchingNextPage && (
              <div className="flex h-full snap-start items-center justify-center lg:pb-5 lg:pt-16">
                <div className="skeleton h-full w-full lg:aspect-[9/16] lg:w-auto lg:rounded-card" />
              </div>
            )}
          </div>
        )}

        {/* Desktop chevrons. */}
        {items.length > 0 && !needsLocation && (
          <div className="absolute right-5 top-1/2 z-10 hidden -translate-y-1/2 flex-col gap-3 lg:flex">
            <button
              type="button"
              aria-label="Previous clip"
              disabled={active === 0}
              onClick={() => go(active - 1)}
              className="press flex size-12 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 disabled:opacity-30"
            >
              <ChevronUp size={24} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Next clip"
              disabled={active >= items.length - 1 && !query.hasNextPage}
              onClick={() => go(active + 1)}
              className="press flex size-12 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 disabled:opacity-30"
            >
              <ChevronDown size={24} aria-hidden />
            </button>
          </div>
        )}
      </section>

      {current ? (
        <ProductPanel
          item={current}
          onOffer={() => setOffer(true)}
          onAsk={() => chat.mutate(current.id)}
          asking={chat.isPending}
        />
      ) : (
        <aside className="hidden border-l border-border lg:block" />
      )}

      {current && (
        <>
          <Sheet open={menu} onClose={() => setMenu(false)} title="Clip options" hideTitle placement="bottom">
            <ClipMenu
              card={current}
              rate={rate}
              onRate={setRate}
              onClearDisplay={() => setClear(true)}
              onSave={() => void toggleSave(current)}
              onShare={() => setShare(true)}
              onNotInterested={(r) => notInterested(current, r)}
              close={() => setMenu(false)}
            />
          </Sheet>
          <ShareSheet
            open={share}
            onClose={() => setShare(false)}
            content={{
              title: current.title,
              subtitle: `${formatNpr(priceNow(current))} · @${current.seller.handle}`,
              path: listingHref(current),
              image: current.cover ?? current.media?.poster,
            }}
          />
          <OfferSheet open={offer} onClose={() => setOffer(false)} listing={current} />
        </>
      )}
      <ShortcutsSheet open={keys} onClose={() => setKeys(false)} />
      {tab === 'for_you' && <OnboardingGate />}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center text-white">{children}</div>;
}

function LocationPrimer({ onLocate, error }: { onLocate(): void; error: string | null }) {
  return (
    <Centered>
      <EmptyState
        icon={MapPin}
        title="Find items near you"
        body={
          error ??
          'We use your rough location only to sort clips by distance. It never leaves this device in full.'
        }
        action={
          <>
            <Button onClick={onLocate} icon={<MapPin size={18} aria-hidden />}>
              Use my location
            </Button>
            <ButtonLink href="/map" variant="tonal">
              Open the map
            </ButtonLink>
          </>
        }
      />
    </Centered>
  );
}

export function FeedSkeleton() {
  return (
    <div
      aria-busy
      aria-label="Loading clips"
      className="flex h-full items-center justify-center lg:pb-5 lg:pt-16"
    >
      <div className="relative h-full w-full overflow-hidden lg:aspect-[9/16] lg:w-auto lg:rounded-card">
        <div className="skeleton absolute inset-0 opacity-60" />
        <div className="absolute bottom-[calc(96px+env(safe-area-inset-bottom))] left-3 right-20 space-y-2 lg:bottom-5">
          <div className="skeleton h-4 w-32 rounded-md" />
          <div className="skeleton h-4 w-56 rounded-md" />
          <div className="skeleton h-14 w-full rounded-[20px] lg:hidden" />
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ['↑ / K', 'Previous clip'],
  ['↓ / J', 'Next clip'],
  ['Space', 'Play / pause'],
  ['M', 'Mute / unmute'],
  ['L', 'Save'],
  ['S', 'Share'],
  ['B', 'Buy'],
  ['/', 'Search'],
  ['?', 'This list'],
];

function ShortcutsSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Keyboard shortcuts" size="sm">
      <dl className="divide-y divide-border">
        {SHORTCUTS.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-2.5">
            <dt className="text-body-m">{v}</dt>
            <dd>
              <kbd className="rounded-md border border-border-strong bg-surface-2 px-2 py-0.5 text-label">
                {k}
              </kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
