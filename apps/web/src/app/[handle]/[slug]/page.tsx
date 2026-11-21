import { formatNpr } from '@pikzu/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WatchView } from '@/components/watch/watch-view';
import { priceNow } from '@/lib/price';
import { loadListing as load } from '@/lib/listing-loader';

type Params = Promise<{ handle: string; slug: string }>;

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
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description: listing.description || undefined,
    image: [listing.cover ?? listing.media?.poster].filter(Boolean),
    category: listing.categorySlug,
    itemCondition: 'https://schema.org/UsedCondition',
    brand: { '@type': 'Brand', name: listing.seller.displayName },
    offers: {
      '@type': 'Offer',
      url: `${site}/@${listing.seller.handle}/${listing.slug}`,
      priceCurrency: 'NPR',
      price: (priceNow(listing) / 100).toFixed(2),
      availability: listing.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
      seller: { '@type': 'Organization', name: listing.seller.displayName },
    },
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <WatchView listing={listing} />
    </>
  );
}
