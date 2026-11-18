import { formatNpr } from '@pikzu/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingActions } from '@/components/listing-actions';
import { SingleClip } from '@/components/single-clip';
import { PriceBreakdown, ProtectedChip, TrustBadge } from '@/components/trust';
import { serverApi } from '@/lib/server-api';
import type { ListingCard } from '@/lib/types';
import { Price, priceNow, saleEndsLabel } from '@/components/price';

type Params = Promise<{ handle: string; slug: string }>;

async function load(params: Params): Promise<ListingCard | null> {
  const { handle, slug } = await params;
  const value = decodeURIComponent(handle);
  if (!value.startsWith('@')) return null;
  return serverApi<ListingCard>(`/shops/${value.slice(1)}/listings/${encodeURIComponent(slug)}`);
}

/** Link previews on Instagram, TikTok and Messenger show the poster, price and title. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const listing = await load(params);
  if (!listing) return { title: 'Listing not found' };
  const title = `${listing.title} — ${formatNpr(priceNow(listing))}`;
  const description = `${listing.description || 'See it move in the proof video.'} Buyer Protection included.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'video.other',
      images: listing.media?.poster ? [{ url: listing.media.poster, width: 540, height: 960 }] : [],
      videos: listing.media?.r720
        ? [{ url: listing.media.r720, type: 'video/mp4', width: 720, height: 1280 }]
        : [],
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ListingPage({ params }: { params: Params }) {
  const listing = await load(params);
  if (!listing) notFound();

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 md:grid-cols-[minmax(0,420px)_1fr]">
      <div className="aspect-[9/16] w-full overflow-hidden rounded-card">
        <SingleClip listing={listing} />
      </div>
      <div className="space-y-5">
        <div className="space-y-2">
          <ProtectedChip />
          <h1 className="text-2xl font-bold">{listing.title}</h1>
          <Link href={`/@${listing.seller.handle}`} className="flex items-center gap-2 text-sm">
            @{listing.seller.handle}{' '}
            <TrustBadge badge={listing.seller.badge} verified={listing.seller.verified} />
          </Link>
        </div>
        <div className="space-y-1">
          <Price listing={listing} size="lg" />
          {saleEndsLabel(listing.saleEndsAt) && (
            <p className="text-sm font-medium text-danger">{saleEndsLabel(listing.saleEndsAt)}</p>
          )}
        </div>
        <div className="rounded-card bg-surface p-4">
          <PriceBreakdown
            itemPaisa={priceNow(listing)}
            protectionFeePaisa={listing.protectionFeePaisa}
            deliveryPaisa={listing.deliveryFromPaisa}
          />
        </div>
        <ListingActions listing={listing} />
        {listing.description && <p className="whitespace-pre-line text-muted">{listing.description}</p>}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {Object.entries(listing.specs)
            .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
            .map(([k, v]) => (
              <div key={k} className="rounded-card bg-surface p-3">
                <dt className="text-xs capitalize text-muted">{k.replace(/([A-Z])/g, ' $1')}</dt>
                <dd className="font-medium capitalize">
                  {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).replace(/_/g, ' ')}
                </dd>
              </div>
            ))}
        </dl>
        <p className="text-sm text-muted">
          The video shows the real item, filmed by the seller. If what arrives doesn&apos;t match it, you get
          your money back.
        </p>
      </div>
    </div>
  );
}
