'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Page } from '@/components/ui';
import { ListingGrid } from '@/components/listing-grid';
import { api } from '@/lib/api';
import type { ListingCard } from '@/lib/types';

type Archived = ListingCard & { purgeAt: string };

/** Deleted items stay here for 30 days and can be restored. */
export default function ArchivedPage() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['archived'], queryFn: () => api<Archived[]>('/listings/archived') });
  const restore = useMutation({
    mutationFn: (id: string) => api(`/listings/${id}/restore`, { method: 'POST' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['archived'] }),
  });
  const days = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
  return (
    <Page title="Archived items" wide>
      <p className="text-body-m text-muted">
        Deleted items wait here for 30 days. Restore one to put it back on your shop.
      </p>
      {list.data?.length === 0 && <p className="text-muted">Nothing deleted.</p>}
      {list.data && (
        <ListingGrid
          items={list.data}
          footer={(item) => (
            <div className="space-y-1">
              <p className="text-body-s text-muted">
                Deleted for good in {days((item as Archived).purgeAt)} days
              </p>
              <Button
                variant="secondary"
                className="w-full"
                disabled={restore.isPending}
                onClick={() => restore.mutate(item.id)}
              >
                Restore
              </Button>
            </div>
          )}
        />
      )}
    </Page>
  );
}
