'use client';

import type { ReactNode } from 'react';
import type { ListingCard } from '@/lib/types';
import { Masonry } from './masonry';

/** Item tiles as the shared Pinterest masonry (kept for existing callers). */
export function ListingGrid({
  items,
  footer,
}: {
  items: ListingCard[];
  footer?: (item: ListingCard) => ReactNode;
}) {
  return <Masonry items={items} footer={footer} end={null} />;
}
