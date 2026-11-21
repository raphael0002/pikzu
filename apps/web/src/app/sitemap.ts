import type { MetadataRoute } from 'next';
import type { Category, ListingCard } from '@/lib/types';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
const API = process.env.API_ORIGIN ?? 'http://localhost:4000';

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API}/v1${path}`, { next: { revalidate: 3600 } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Static pages, categories, shops and the newest live items (refreshed hourly). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, fresh] = await Promise.all([
    get<Category[]>('/categories'),
    get<{ items: ListingCard[] }>('/search?q=&sort=newest&limit=50'),
  ]);
  const items = fresh?.items ?? [];
  const shops = [...new Set(items.map((l) => l.seller.handle))];
  const now = new Date();
  return [
    ...['', '/explore', '/search', '/map', '/about', '/help', '/terms', '/privacy'].map((p) => ({
      url: `${SITE}${p}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: p === '' ? 1 : 0.6,
    })),
    ...(categories ?? []).map((c) => ({
      url: `${SITE}/c/${c.slug}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
    ...shops.map((h) => ({
      url: `${SITE}/@${h}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.6,
    })),
    ...items.map((l) => ({
      url: `${SITE}/@${l.seller.handle}/${l.slug}`,
      lastModified: l.publishedAt ? new Date(l.publishedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
