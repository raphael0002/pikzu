'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { askNote } from '@/lib/hooks';

interface Row {
  id: string;
  title: string;
  status: string;
  moderationStatus: string;
  pricePaisa: number;
  viewCount: number;
  createdAt: string;
  images: string[];
  seller: { handle: string };
}

interface Tag {
  tag: string;
  count: number;
}

/** Find any listing by title or @shop and take it down; clean up spammy hashtags. */
export default function ListingsPage() {
  const client = useQueryClient();
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: ['admin-listings', q],
    queryFn: () => api<Row[]>(`/admin/listings?q=${encodeURIComponent(q)}`),
  });
  const tags = useQuery({ queryKey: ['admin-tags'], queryFn: () => api<Tag[]>('/admin/hashtags') });
  const down = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api(`/admin/listings/${id}/take-down`, { method: 'POST', json: { reason } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin-listings'] }),
  });
  const dropTag = useMutation({
    mutationFn: (tag: string) => api(`/admin/hashtags/${encodeURIComponent(tag)}`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin-tags'] }),
  });

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h1 className="text-2xl font-bold">Listings</h1>
        <Field label="Search" placeholder="Title or @shop" value={q} onChange={(e) => setQ(e.target.value)} />
        {down.isError && <Alert tone="error">{errorMessage(down.error)}</Alert>}
        {list.data?.length === 0 && <p className="text-muted">No listings found.</p>}
        {list.data?.map((l) => (
          <Card key={l.id} className="flex flex-wrap items-center gap-4">
            {l.images[0] ? (
              <img src={l.images[0]} alt="" className="h-14 w-14 rounded-card object-cover" />
            ) : (
              <div className="h-14 w-14 rounded-card bg-surface-2" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{l.title}</p>
              <p className="text-sm text-muted">
                @{l.seller.handle} · {formatNpr(l.pricePaisa)} · {l.status} · {l.moderationStatus} ·{' '}
                {l.viewCount} views · {l.createdAt.slice(0, 10)}
              </p>
            </div>
            {['active', 'pending_review'].includes(l.status) && (
              <Button
                variant="danger"
                onClick={() => {
                  const reason = askNote('Why is this listing taken down? (shown to the seller, audited)');
                  if (reason) down.mutate({ id: l.id, reason });
                }}
              >
                Take down
              </Button>
            )}
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Hashtags</h2>
        <p className="text-sm text-muted">Most used first. Removing a tag takes it off every listing.</p>
        <div className="flex flex-wrap gap-2">
          {tags.data?.map((t) => (
            <span
              key={t.tag}
              className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-sm"
            >
              #{t.tag} <span className="text-muted">{t.count}</span>
              <button
                type="button"
                aria-label={`Remove #${t.tag}`}
                className="text-danger"
                onClick={() =>
                  window.confirm(`Remove #${t.tag} from ${t.count} listings?`) && dropTag.mutate(t.tag)
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
