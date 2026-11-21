import { OG_SIZE, ogApi, ogCard } from '@/lib/og';
import type { Shop } from '@/lib/types';

export const alt = 'A shop on Pikzu';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const raw = decodeURIComponent((await params).handle);
  const shop = raw.startsWith('@') ? await ogApi<Shop>(`/shops/${encodeURIComponent(raw.slice(1))}`) : null;
  if (!shop) return ogCard({ title: 'Shop not found', subtitle: 'Find pre-loved finds on Pikzu.' });
  const live = shop.listings.filter((l) => l.status === 'active').length;
  return ogCard({
    eyebrow: shop.verified ? 'Verified shop' : shop.city ? `Shop in ${shop.city}` : 'Shop on Pikzu',
    title: shop.displayName,
    subtitle: `@${shop.handle}${shop.bio ? ` · ${shop.bio.slice(0, 90)}` : ''}`,
    avatar: shop.avatarUrl,
    photos: shop.listings.map((l) => l.cover ?? l.images?.[0] ?? l.media?.poster),
    stats: [
      `${shop.followers.toLocaleString('en-IN')} ${shop.followers === 1 ? 'follower' : 'followers'}`,
      `${live} live`,
      ...(shop.completedOrders ? [`${shop.completedOrders} sold`] : []),
    ],
  });
}
