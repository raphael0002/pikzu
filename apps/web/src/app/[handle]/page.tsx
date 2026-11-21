import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopView } from '@/components/shop/shop-view';
import { serverApi } from '@/lib/server-api';
import type { Shop } from '@/lib/types';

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
  return {
    title: `${shop.displayName} (@${shop.handle})`,
    description:
      shop.bio ?? `Pre-loved finds from @${shop.handle} on Pikzu, with a proof video for every item.`,
    openGraph: { type: 'profile' },
  };
}

export default async function ShopPage({ params }: { params: Promise<{ handle: string }> }) {
  const handle = parseHandle((await params).handle);
  const shop = handle ? await serverApi<Shop>(`/shops/${handle}`) : null;
  if (!shop) notFound();
  return <ShopView initial={shop} />;
}
