'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Boost {
  id: string;
  tier: string;
  hours: number;
  amountPaisa: number;
  impressions: number;
  createdAt: string;
  listing: { id: string; title: string; seller: { handle: string } };
}

interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string;
  sponsor: string | null;
  active: boolean;
  sort: number;
  impressions: number;
  clicks: number;
  endsAt: string | null;
}

const ctr = (b: Banner) => (b.impressions ? `${((b.clicks / b.impressions) * 100).toFixed(1)}%` : '—');

/** Paid boosts waiting for review, and the sponsor/promo banners shown on Explore. */
export default function AdsPage() {
  const { list, act } = useQueue<Boost>('ads', '/admin/ads/boosts?status=pending_review');
  const live = useQuery({
    queryKey: ['ads-live'],
    queryFn: () => api<Boost[]>('/admin/ads/boosts?status=active'),
  });
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h1 className="text-2xl font-bold">Ads to review</h1>
        <p className="text-sm text-muted">
          Sellers have paid. Approving starts the boost now; it shows as Sponsored in feeds.
        </p>
        {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
        {list.data?.length === 0 && <p className="text-muted">Nothing waiting.</p>}
        {list.data?.map((b) => (
          <Card key={b.id} className="flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{b.listing.title}</p>
              <p className="text-sm text-muted">
                @{b.listing.seller.handle} · {b.hours} h · paid {formatNpr(b.amountPaisa)}
              </p>
            </div>
            <Button onClick={() => act.mutate({ url: `/admin/ads/boosts/${b.id}/approve` })}>Approve</Button>
            <Button
              variant="danger"
              onClick={() => {
                const note = askNote('Why is this ad rejected? (finance refunds the seller)');
                if (note) act.mutate({ url: `/admin/ads/boosts/${b.id}/reject`, body: { note } });
              }}
            >
              Reject
            </Button>
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Running now</h2>
        {live.data?.length === 0 && <p className="text-muted">No boosts running.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {live.data?.map((b) => (
            <Card key={b.id}>
              <p className="font-semibold">{b.listing.title}</p>
              <p className="text-sm text-muted">
                @{b.listing.seller.handle} · {b.impressions} impressions
              </p>
            </Card>
          ))}
        </div>
      </section>

      <Banners />
    </div>
  );
}

function Banners() {
  const client = useQueryClient();
  const banners = useQuery({ queryKey: ['banners'], queryFn: () => api<Banner[]>('/admin/banners') });
  const refresh = () => void client.invalidateQueries({ queryKey: ['banners'] });
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('/admin/banners', { method: 'POST', json: body }),
    onSuccess: refresh,
  });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/admin/banners/${id}`, { method: 'PATCH', json: body }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/banners/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  const [form, setForm] = useState({ title: '', imageUrl: '', linkUrl: '', sponsor: '', days: '' });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const days = Number(form.days);
    save.mutate(
      {
        title: form.title,
        imageUrl: form.imageUrl,
        linkUrl: form.linkUrl,
        sponsor: form.sponsor || null,
        endsAt: days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
      },
      { onSuccess: () => setForm({ title: '', imageUrl: '', linkUrl: '', sponsor: '', days: '' }) },
    );
  };

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold">Explore banners</h2>
      <Card>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Title"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <Field
            label="Image URL"
            hint="Wide image (about 16:7), e.g. a Cloudinary link"
            required
            type="url"
            value={form.imageUrl}
            onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
          />
          <Field
            label="Opens"
            hint="#tag, category:<slug>, @shop or https://…"
            required
            value={form.linkUrl}
            onChange={(e) => setForm({ ...form, linkUrl: e.target.value })}
          />
          <Field
            label="Sponsor"
            hint="Shown as “Sponsored · name”; empty for Pikzu promos"
            value={form.sponsor}
            onChange={(e) => setForm({ ...form, sponsor: e.target.value })}
          />
          <Field
            label="Run for (days)"
            hint="Empty = until turned off"
            type="number"
            min={1}
            value={form.days}
            onChange={(e) => setForm({ ...form, days: e.target.value })}
          />
          <div className="flex items-end">
            <Button type="submit" disabled={save.isPending}>
              Add banner
            </Button>
          </div>
        </form>
        {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
      </Card>
      {banners.data?.map((b) => (
        <Card key={b.id} className="flex flex-wrap items-center gap-4">
          <img src={b.imageUrl} alt="" className="h-16 w-36 rounded-card object-cover" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {b.title} {!b.active && <span className="text-sm text-muted">(off)</span>}
            </p>
            <p className="text-sm text-muted">
              {b.linkUrl} · {b.sponsor ?? 'Pikzu'} · {b.impressions} views · {b.clicks} taps · CTR {ctr(b)}
              {b.endsAt ? ` · ends ${b.endsAt.slice(0, 10)}` : ''}
            </p>
          </div>
          <Button variant="secondary" onClick={() => patch.mutate({ id: b.id, body: { active: !b.active } })}>
            {b.active ? 'Turn off' : 'Turn on'}
          </Button>
          <Button
            variant="danger"
            onClick={() => window.confirm('Delete this banner?') && remove.mutate(b.id)}
          >
            Delete
          </Button>
        </Card>
      ))}
    </section>
  );
}
