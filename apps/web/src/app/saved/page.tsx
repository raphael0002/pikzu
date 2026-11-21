'use client';

import { useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { Masonry } from '@/components/masonry';
import { ButtonLink, EmptyState, ErrorState, GridSkeleton, Page, SignInPrompt } from '@/components/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import type { ListingCard } from '@/lib/types';

/** Saved items as a masonry; signed-out visitors get a sign-in prompt, never a blank 401. */
export default function SavedPage() {
  const me = useMe();
  const saved = useQuery({
    queryKey: ['saved'],
    queryFn: () => api<ListingCard[]>('/listings/saved'),
    enabled: Boolean(me.data),
  });
  if (me.data === null)
    return (
      <SignInPrompt
        icon={Heart}
        title="Sign in to save"
        body="Heart items to keep them here and hear when they drop in price."
        next="/saved"
      />
    );
  return (
    <Page title="Saved" subtitle={saved.data ? `${saved.data.length} items` : undefined} wide>
      {saved.isPending || me.isPending ? (
        <GridSkeleton count={10} />
      ) : saved.isError ? (
        <ErrorState onRetry={() => void saved.refetch()} />
      ) : saved.data.length ? (
        <Masonry items={saved.data} end={null} />
      ) : (
        <EmptyState
          icon={Heart}
          title="Nothing saved yet"
          body="Tap the heart on any item, or double-tap a clip in the feed."
          action={<ButtonLink href="/explore">Explore</ButtonLink>}
        />
      )}
    </Page>
  );
}
