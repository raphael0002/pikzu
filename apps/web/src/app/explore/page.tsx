'use client';

import { useQuery } from '@tanstack/react-query';
import { MapPin, Search } from 'lucide-react';
import Link from 'next/link';
import { ListingGrid } from '@/components/listing-grid';
import { api } from '@/lib/api';
import type { ListingCard } from '@/lib/types';

interface Category {
  slug: string;
  name: { en: string };
  liveCount: number;
  covers: string[];
}
interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string;
  sponsor: string | null;
}

/** Where a banner tap goes: #tag and category: open search, @handle a shop, https a site. */
function bannerHref(link: string): string {
  if (link.startsWith('#')) return `/search?q=${encodeURIComponent(link)}`;
  if (link.startsWith('category:')) return `/search?category=${encodeURIComponent(link.slice(9))}`;
  if (link.startsWith('@')) return `/${link}`;
  return link.startsWith('https://') ? link : '/';
}

/** Explore, like the app: sponsored banners, every category with its count, and fresh items. */
export default function ExplorePage() {
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const banners = useQuery({
    queryKey: ['banners'],
    queryFn: () => api<Banner[]>('/banners?placement=explore'),
  });
  const fresh = useQuery({
    queryKey: ['fresh'],
    queryFn: () => api<{ items: ListingCard[] }>('/search?q=&sort=newest&limit=24'),
  });
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">Explore</h1>
        <Link href="/search" className="flex items-center gap-2 rounded-card bg-surface px-4 py-3 text-muted">
          <Search size={18} aria-hidden /> Search items, shops, @usernames, #hashtags
        </Link>
      </header>

      {!!banners.data?.length && (
        <section
          aria-label="Sponsored"
          className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4"
        >
          {banners.data.map((b) => (
            <Link
              key={b.id}
              href={bannerHref(b.linkUrl)}
              onClick={() => void api(`/banners/${b.id}/click`, { method: 'POST' }).catch(() => undefined)}
              className="relative block aspect-[16/9] w-[85%] shrink-0 snap-start overflow-hidden rounded-card bg-surface sm:w-[420px]"
            >
              <img src={b.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
              <span className="absolute bottom-3 left-4 right-4 text-white">
                <span className="block text-xs opacity-80">
                  {b.sponsor ? `Sponsored · @${b.sponsor}` : 'Promoted'}
                </span>
                <span className="block text-lg font-semibold leading-tight">{b.title}</span>
              </span>
            </Link>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Categories</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <li>
            <Link
              href="/nearby"
              className="flex h-full items-center gap-3 rounded-card bg-accent p-3 text-accent-ink"
            >
              <MapPin size={22} className="ml-2 shrink-0" aria-hidden />
              <span>
                <span className="block text-sm font-semibold">Near you</span>
                <span className="block text-xs opacity-80">Items on a map</span>
              </span>
            </Link>
          </li>
          {categories.data?.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/search?category=${c.slug}`}
                className="flex h-full items-center gap-3 rounded-card bg-surface p-3 transition hover:bg-surface-2"
              >
                <span className="flex -space-x-3">
                  {c.covers.slice(0, 2).map((url) => (
                    <img
                      key={url}
                      src={url}
                      alt=""
                      className="size-11 rounded-full border-2 border-surface object-cover"
                    />
                  ))}
                  {c.covers.length === 0 && <span className="size-11 rounded-full bg-surface-2" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{c.name.en}</span>
                  <span className="block text-xs text-muted">
                    {c.liveCount === 0
                      ? 'Be the first to sell'
                      : `${c.liveCount} item${c.liveCount === 1 ? '' : 's'}`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Fresh drops</h2>
        {fresh.data && <ListingGrid items={fresh.data.items} />}
      </section>
    </div>
  );
}
