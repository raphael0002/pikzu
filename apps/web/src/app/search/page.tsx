'use client';

import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Hash, Search } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useState } from 'react';
import { api } from '@/lib/api';
import type { ListingCard } from '@/lib/types';
import { Price } from '@/components/price';

type Tab = 'top' | 'shops' | 'videos' | 'hashtags';
const TABS: { key: Tab; label: string }[] = [
  { key: 'top', label: 'Top' },
  { key: 'shops', label: 'Shops' },
  { key: 'videos', label: 'Videos' },
  { key: 'hashtags', label: 'Hashtags' },
];

interface ShopHit {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  city: string | null;
  verified: boolean;
  followers: number;
  liveListings: number;
}
interface Unified {
  shops: ShopHit[];
  videos: ListingCard[];
  hashtags: { tag: string; count: number }[];
  total: number;
}
interface Category {
  slug: string;
  name: { en: string };
}
type Card = ListingCard & { cover?: string | null };

/** One search box like TikTok: Top (shops and videos), Shops, Videos and Hashtags. */
function SearchInner() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [tab, setTab] = useState<Tab>('top');
  const [category, setCategory] = useState(params.get('category') ?? '');
  const [maxPrice, setMaxPrice] = useState('');
  const deferred = useDeferredValue(q.trim());

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 3_600_000,
  });
  const unified = useQuery({
    queryKey: ['search-all', deferred, tab],
    enabled: deferred.length > 0 && tab !== 'videos',
    queryFn: () =>
      api<Unified>(
        `/search/all?${new URLSearchParams({ q: deferred, tab, limit: tab === 'top' ? '5' : '30' })}`,
      ),
  });
  const videos = useQuery({
    queryKey: ['search', deferred, category, maxPrice],
    enabled: tab === 'top' || tab === 'videos',
    queryFn: () => {
      const params = new URLSearchParams({ q: deferred });
      if (category) params.set('category', category);
      if (maxPrice) params.set('maxPrice', String(Number(maxPrice) * 100));
      return api<{ items: Card[]; total: number }>(`/search?${params}`);
    },
  });
  // A shop's own videos first when the query names a shop (from the unified Top results).
  const items = [
    ...(tab === 'top' ? ((unified.data?.videos ?? []) as Card[]) : []),
    ...(videos.data?.items ?? []),
  ].filter((item, i, all) => all.findIndex((x) => x.id === item.id) === i);

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <label className="flex items-center gap-2 rounded-card bg-surface px-4">
        <Search size={18} className="text-muted" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search items, shops, @usernames, #hashtags"
          className="tap w-full bg-transparent outline-none placeholder:text-muted"
          aria-label="Search"
          enterKeyHint="search"
        />
      </label>

      {(tab === 'top' || tab === 'videos') && (
        <div className="scrollbar-none flex gap-2 overflow-x-auto">
          {[{ slug: '', name: { en: 'All' } }, ...(categories.data ?? [])].map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCategory(c.slug)}
              aria-pressed={category === c.slug}
              className={`tap shrink-0 rounded-full px-4 text-sm ${category === c.slug ? 'bg-text text-bg' : 'bg-surface'}`}
            >
              {c.name.en}
            </button>
          ))}
          <input
            inputMode="numeric"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ''))}
            placeholder="Max Rs"
            className="tap w-28 shrink-0 rounded-full bg-surface px-4 text-sm outline-none"
            aria-label="Maximum price in rupees"
          />
        </div>
      )}

      {deferred && (
        <nav className="grid grid-cols-4 border-b border-border" aria-label="Search results">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-current={tab === t.key ? 'page' : undefined}
              className={`tap -mb-px border-b-2 px-2 text-center text-sm font-medium ${tab === t.key ? 'border-text' : 'border-transparent text-muted'}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      )}

      {(unified.isError || videos.isError) && <p className="text-danger">Search is unavailable right now.</p>}

      {(tab === 'top' || tab === 'shops') && !!unified.data?.shops.length && (
        <section className="space-y-2">
          {tab === 'top' && (
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Shops</h2>
              <button type="button" className="text-sm text-muted" onClick={() => setTab('shops')}>
                See all
              </button>
            </div>
          )}
          <ul className="divide-y divide-border rounded-card bg-surface">
            {unified.data.shops.slice(0, tab === 'top' ? 3 : undefined).map((s) => (
              <li key={s.handle}>
                <Link href={`/@${s.handle}`} className="flex items-center gap-3 p-3">
                  <img
                    src={s.avatarUrl ?? '/icon.svg'}
                    alt=""
                    className="size-12 shrink-0 rounded-full bg-bg object-cover"
                    loading="lazy"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 font-medium">
                      <span className="truncate">{s.displayName}</span>
                      {s.verified && (
                        <BadgeCheck size={16} className="shrink-0 text-accent" aria-label="Verified" />
                      )}
                    </span>
                    <span className="block truncate text-sm text-muted">@{s.handle}</span>
                    <span className="block text-xs text-muted">
                      {[`${s.followers} followers`, `${s.liveListings} items`, s.city]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'shops' && unified.isSuccess && !unified.data.shops.length && (
        <p className="text-muted">No shops found. Try part of the name or username.</p>
      )}

      {tab === 'hashtags' && (
        <ul className="divide-y divide-border rounded-card bg-surface">
          {unified.data?.hashtags.map((h) => (
            <li key={h.tag}>
              <button
                type="button"
                className="flex w-full items-center gap-3 p-3 text-left"
                onClick={() => {
                  setQ(`#${h.tag}`);
                  setTab('videos');
                }}
              >
                <span className="grid size-11 place-items-center rounded-full bg-bg">
                  <Hash size={18} aria-hidden />
                </span>
                <span>
                  <span className="block font-medium">#{h.tag}</span>
                  <span className="block text-sm text-muted">{h.count} items</span>
                </span>
              </button>
            </li>
          ))}
          {unified.isSuccess && !unified.data.hashtags.length && (
            <li className="p-3 text-muted">No hashtags found.</li>
          )}
        </ul>
      )}

      {(tab === 'top' || tab === 'videos') && (
        <section className="space-y-2">
          {tab === 'top' && !!unified.data?.shops.length && items.length > 0 && (
            <h2 className="font-semibold">Videos</h2>
          )}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <li key={item.id}>
                <Link href={`/@${item.seller.handle}/${item.slug}`} className="block space-y-1">
                  <img
                    src={item.cover ?? item.media?.poster ?? '/icon.svg'}
                    alt=""
                    className="aspect-[9/16] w-full rounded-card bg-surface object-cover"
                    loading="lazy"
                  />
                  <p className="line-clamp-1 text-sm">{item.title}</p>
                  <Price listing={item} />
                  <p className="truncate text-xs text-muted">@{item.seller.handle}</p>
                </Link>
              </li>
            ))}
          </ul>
          {videos.isSuccess && items.length === 0 && (
            <p className="text-muted">No matches. Try a shorter word.</p>
          )}
        </section>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}
