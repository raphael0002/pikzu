import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

async function request<T>(path: string, revalidate: number, isPublic: boolean): Promise<T | null> {
  // Public data (banners, categories) never reads cookies: the route stays cacheable and the
  // fetch is shared between visitors. Viewer-specific data forwards the session uncached.
  const cookieHeader = isPublic ? '' : (await cookies()).toString();
  const response = await fetch(`${API_ORIGIN}/v1${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
    ...(cookieHeader ? { cache: 'no-store' } : { next: { revalidate } }),
  });
  if (response.status === 404 || response.status === 401) return null;
  if (!response.ok) throw new Error(`API ${path} failed with ${response.status}`);
  return (await response.json()) as T;
}

/** Deduped per request: generateMetadata and the page share one call. */
const cached = cache(request);

/**
 * Server Components: call the API directly. Forwards the visitor's session cookie unless
 * `public` is set (then the response is cached for `revalidate` seconds, default 30).
 */
export function serverApi<T>(
  path: string,
  init: { revalidate?: number; public?: boolean } = {},
): Promise<T | null> {
  return cached(path, init.revalidate ?? 30, init.public ?? false) as Promise<T | null>;
}
