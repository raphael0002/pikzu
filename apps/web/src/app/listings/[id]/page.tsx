import { notFound, redirect } from 'next/navigation';
import { serverApi } from '@/lib/server-api';
import type { ListingCard } from '@/lib/types';

/** Deep links by id (notifications, push, shares from the app) → the canonical /@shop/item URL. */
export default async function ListingById({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const listing = await serverApi<ListingCard>(`/listings/${id}`);
  if (!listing) notFound();
  redirect(`/@${listing.seller.handle}/${listing.slug}`);
}
