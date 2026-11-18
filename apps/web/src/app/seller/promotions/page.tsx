'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Page } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

interface Promo {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  minOrderPaisa: number;
  maxUses: number | null;
  uses: number;
  active: boolean;
  public: boolean;
  endsAt: string | null;
  discountGivenPaisa: number;
}
interface Boost {
  id: string;
  status: string;
  tier: string;
  amountPaisa: number;
  impressions: number;
  endsAt: string | null;
  listing?: { title: string };
}

/** Promo codes (create, pause, see what they gave) and the shop's ads, like the app's Promotions. */
export default function PromotionsPage() {
  const client = useQueryClient();
  const [tab, setTab] = useState<'codes' | 'ads'>('codes');
  const promos = useQuery({ queryKey: ['promos'], queryFn: () => api<Promo[]>('/sellers/me/promos') });
  const boosts = useQuery({
    queryKey: ['boosts'],
    queryFn: () => api<Boost[]>('/sellers/me/boosts'),
    enabled: tab === 'ads',
  });
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('/sellers/me/promos', { method: 'POST', json: body }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['promos'] }),
  });
  const toggle = useMutation({
    mutationFn: (p: Promo) =>
      api(`/sellers/me/promos/${p.id}`, { method: 'PATCH', json: { active: !p.active } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['promos'] }),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = Number(f.get('value'));
    const min = Number(f.get('min') || 0);
    const maxUses = Number(f.get('maxUses') || 0);
    create.mutate({
      code: String(f.get('code')).trim().toUpperCase(),
      kind,
      value: kind === 'percent' ? value : value * 100,
      minOrderPaisa: min * 100,
      ...(maxUses ? { maxUses } : {}),
      public: f.get('public') === 'on',
    });
    e.currentTarget.reset();
  };
  return (
    <Page title="Promotions">
      <nav className="flex gap-2">
        {(['codes', 'ads'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`tap rounded-full px-4 text-sm ${tab === t ? 'bg-text text-bg' : 'bg-surface text-muted'}`}
          >
            {t === 'codes' ? 'Promo codes' : 'Ads'}
          </button>
        ))}
      </nav>
      {tab === 'codes' ? (
        <>
          <Card>
            <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-sm font-medium">Code</span>
                <input
                  name="code"
                  required
                  pattern="[A-Za-z0-9]{3,20}"
                  placeholder="DASHAIN10"
                  className="tap w-full rounded-card border border-border bg-bg px-3 uppercase"
                />
              </label>
              <div className="space-y-1">
                <span className="text-sm font-medium">Discount</span>
                <div className="flex gap-2">
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as 'percent' | 'amount')}
                    className="tap rounded-card border border-border bg-bg px-2"
                  >
                    <option value="percent">% off</option>
                    <option value="amount">Rs off</option>
                  </select>
                  <input
                    name="value"
                    required
                    type="number"
                    min={1}
                    max={kind === 'percent' ? 90 : 1_000_000}
                    className="tap w-full rounded-card border border-border bg-bg px-3"
                  />
                </div>
              </div>
              <label className="space-y-1">
                <span className="text-sm font-medium">Minimum order (Rs, optional)</span>
                <input
                  name="min"
                  type="number"
                  min={0}
                  className="tap w-full rounded-card border border-border bg-bg px-3"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-medium">Total uses (optional)</span>
                <input
                  name="maxUses"
                  type="number"
                  min={1}
                  className="tap w-full rounded-card border border-border bg-bg px-3"
                />
              </label>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="public" /> Show it on my items (feed and item page)
              </label>
              {create.isError && (
                <div className="sm:col-span-2">
                  <Alert tone="error">{errorMessage(create.error)}</Alert>
                </div>
              )}
              <Button type="submit" disabled={create.isPending} className="sm:col-span-2">
                Create code
              </Button>
            </form>
          </Card>
          <ul className="space-y-2">
            {promos.data?.map((p) => (
              <li key={p.id}>
                <Card className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold">{p.code}</p>
                    <p className="text-sm text-muted">
                      {p.kind === 'percent' ? `${p.value}% off` : `${formatNpr(p.value)} off`}
                      {p.minOrderPaisa ? ` · over ${formatNpr(p.minOrderPaisa)}` : ''} · used {p.uses}
                      {p.maxUses ? `/${p.maxUses}` : ''} · gave {formatNpr(p.discountGivenPaisa)}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => toggle.mutate(p)}>
                    {p.active ? 'Pause' : 'Resume'}
                  </Button>
                </Card>
              </li>
            ))}
            {promos.data?.length === 0 && <p className="text-muted">No codes yet.</p>}
          </ul>
        </>
      ) : (
        <ul className="space-y-2">
          <p className="text-sm text-muted">
            Boost an item from the app (item menu → Boost). Ads are reviewed before they run.
          </p>
          {boosts.data?.map((b) => (
            <li key={b.id}>
              <Card className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{b.listing?.title ?? 'Item'}</p>
                  <p className="text-sm text-muted">
                    {b.status.replace(/_/g, ' ')} · {b.impressions} views · {formatNpr(b.amountPaisa)}
                    {b.endsAt ? ` · until ${new Date(b.endsAt).toLocaleDateString('en-GB')}` : ''}
                  </p>
                </div>
              </Card>
            </li>
          ))}
          {boosts.data?.length === 0 && <p className="text-muted">No ads yet.</p>}
        </ul>
      )}
    </Page>
  );
}
