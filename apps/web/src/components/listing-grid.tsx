import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ListingCard } from '@/lib/types';
import { Price } from './price';

type Card = ListingCard & { cover?: string | null };

/** Item tiles in a responsive grid (2 columns on phones, up to 4 on desktops). */
export function ListingGrid({
  items,
  footer,
}: {
  items: ListingCard[];
  footer?: (item: ListingCard) => ReactNode;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {(items as Card[]).map((item) => (
        <li key={item.id} className="space-y-1">
          <Link href={`/@${item.seller.handle}/${item.slug}`} className="block space-y-1">
            <img
              src={item.cover ?? item.media?.poster ?? '/icon.svg'}
              alt=""
              className="aspect-[3/4] w-full rounded-card bg-surface object-cover"
              loading="lazy"
            />
            <p className="line-clamp-1 text-sm">{item.title}</p>
            <Price listing={item} />
            <p className="truncate text-xs text-muted">@{item.seller.handle}</p>
          </Link>
          {footer?.(item)}
        </li>
      ))}
    </ul>
  );
}
