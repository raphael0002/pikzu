'use client';

import type { ListingCard } from '@/lib/types';
import { ClipPlayer } from './clip-player';

/** Listing page player (server page → client player boundary). */
export function SingleClip({ listing }: { listing: ListingCard }) {
  return <ClipPlayer listing={listing} mode="play" />;
}
