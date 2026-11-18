'use client';

import { useQuery } from '@tanstack/react-query';
import { Page } from '@/components/ui';
import { ListingGrid } from '@/components/listing-grid';
import { api } from '@/lib/api';
import type { ListingCard } from '@/lib/types';

export default function SavedPage() {
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => api<ListingCard[]>('/listings/saved') });
  return (
    <Page title="Saved" wide>
      {saved.data?.length === 0 && (
        <p className="text-muted">Nothing saved yet. Tap the heart on any item.</p>
      )}
      {saved.data && <ListingGrid items={saved.data} />}
    </Page>
  );
}
