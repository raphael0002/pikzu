import { ListingModal } from '@/components/watch/listing-modal';
import { loadListing } from '@/lib/listing-loader';

/**
 * Opening an item from a grid or the feed shows it over the current page (sheet on phones,
 * centred overlay on desktop); a refresh or a shared link opens the full page instead.
 */
export default async function InterceptedListing({
  params,
}: {
  params: Promise<{ handle: string; slug: string }>;
}) {
  const listing = await loadListing(params);
  if (!listing) return null;
  return <ListingModal listing={listing} />;
}
