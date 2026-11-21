'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useFollow } from '@/lib/hooks';
import { VerifiedBadge } from '../trust';
import { Avatar, Button, SectionHeader, Skeleton } from '../ui';

interface SuggestedShop {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  city: string | null;
  verified: boolean;
  followers: number;
  liveListings: number;
  following: boolean;
}

/** "Shops to follow" (§6.5 #10, B3): avatar cards with a Follow button; hidden when empty. */
export function ShopsToFollow({ signedIn }: { signedIn: boolean }) {
  const q = useQuery({
    queryKey: ['shops', 'suggested', signedIn],
    queryFn: () => api<{ items: SuggestedShop[] }>('/shops/suggested?limit=12'),
    staleTime: 300_000,
  });
  if (q.isError || (q.data && !q.data.items.length)) return null;
  return (
    <section className="space-y-3">
      <SectionHeader
        title="Shops to follow"
        subtitle={signedIn ? 'Picked from your interests' : 'Popular closets on Pikzu'}
      />
      <ul className="stagger scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:gap-4">
        {q.isPending
          ? Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="w-40 shrink-0">
                <Skeleton className="h-52 rounded-card" />
              </li>
            ))
          : q.data.items.map((s, i) => (
              <li key={s.handle} className="w-40 shrink-0 snap-start" style={{ ['--i' as string]: i }}>
                <ShopCard shop={s} />
              </li>
            ))}
      </ul>
    </section>
  );
}

function ShopCard({ shop }: { shop: SuggestedShop }) {
  const follow = useFollow(shop.handle, shop.following);
  return (
    <div className="lift flex h-full flex-col items-center gap-2 rounded-card bg-surface p-4 text-center shadow-e1">
      <Link href={`/@${shop.handle}`} className="press flex flex-col items-center gap-2">
        <Avatar name={shop.displayName} src={shop.avatarUrl} size={72} ring />
        <span className="flex max-w-full items-center gap-1 text-title-s">
          <span className="truncate">{shop.displayName}</span>
          {shop.verified && <VerifiedBadge size={14} />}
        </span>
      </Link>
      <span className="-mt-1.5 block max-w-full truncate text-body-s text-muted">
        {shop.city ?? `@${shop.handle}`}
      </span>
      <span className="text-label text-muted tabular-nums">
        {shop.followers.toLocaleString('en-IN')} {shop.followers === 1 ? 'follower' : 'followers'} ·{' '}
        {shop.liveListings} live
      </span>
      <Button
        size="sm"
        className="mt-auto w-full"
        variant={follow.following ? 'tonal' : 'primary'}
        onClick={() => void follow.toggle()}
      >
        {follow.following ? 'Following' : 'Follow'}
      </Button>
    </div>
  );
}
