import 'server-only';
import { serverApi } from './server-api';
import type { ListingCard } from './types';

/** /@handle/slug → listing card (null when the URL is not a shop item). */
export async function loadListing(
  params: Promise<{ handle: string; slug: string }>,
): Promise<ListingCard | null> {
  const { handle, slug } = await params;
  const value = decodeURIComponent(handle);
  if (!value.startsWith('@')) return null;
  return serverApi<ListingCard>(`/shops/${value.slice(1)}/listings/${encodeURIComponent(slug)}`);
}
