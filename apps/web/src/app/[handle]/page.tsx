import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TrustBadge } from '@/components/trust';
import { serverApi } from '@/lib/server-api';
import type { ListingCard, TrustBadge as Badge } from '@/lib/types';
import { Price } from '@/components/price';

interface Shop {
  handle: string;
  displayName: string;
  bio: string | null;
  type: string;
  city: string | null;
  badge: Badge;
  verified: boolean;
  isPro: boolean;
  completedOrders: number;
  followers: number;
  ecomListingNo?: string | null;
  panVat?: string | null;
  listings: ListingCard[];
}

/** URLs are /@handle; anything else at the top level is not a shop. */
function parseHandle(raw: string): string | null {
  const value = decodeURIComponent(raw);
  return value.startsWith('@') ? value.slice(1) : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const handle = parseHandle((await params).handle);
  const shop = handle ? await serverApi<Shop>(`/shops/${handle}`) : null;
  if (!shop) return { title: 'Shop not found' };
  const poster = shop.listings.find((l) => l.media?.poster)?.media?.poster;
  return {
    title: `${shop.displayName} (@${shop.handle})`,
    description:
      shop.bio ?? `Pre-loved finds from @${shop.handle} on Pikzu, with a proof video for every item.`,
    openGraph: { type: 'profile', images: poster ? [{ url: poster }] : [] },
  };
}

export default async function ShopPage({ params }: { params: Promise<{ handle: string }> }) {
  const handle = parseHandle((await params).handle);
  const shop = handle ? await serverApi<Shop>(`/shops/${handle}`) : null;
  if (!shop) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{shop.displayName}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          @{shop.handle} · <TrustBadge badge={shop.badge} verified={shop.verified} /> · {shop.completedOrders}{' '}
          sales · {shop.followers} followers {shop.city ? `· ${shop.city}` : ''}
        </p>
        {shop.bio && <p className="max-w-prose">{shop.bio}</p>}
        {shop.type === 'shop' && (
          <p className="text-xs text-muted">
            Registered shop · E-commerce listing {shop.ecomListingNo} · PAN/VAT {shop.panVat}
          </p>
        )}
      </header>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shop.listings.map((item) => (
          <li key={item.id} className="relative">
            <Link href={`/@${shop.handle}/${item.slug}`} className="block space-y-1">
              <img
                src={item.media?.poster ?? '/icon.svg'}
                alt=""
                className="aspect-[9/16] w-full rounded-card bg-surface object-cover"
                loading="lazy"
              />
              <p className="line-clamp-1 text-sm">{item.title}</p>
              <Price listing={item} />
            </Link>
            {item.status !== 'active' && (
              <span className="absolute left-2 top-2 rounded-full bg-scrim px-2 py-0.5 text-xs uppercase">
                {item.status}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
