'use client';

import { NEPAL_PROVINCES, formatNpr, provinceOf } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field, Page } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import { stateLabel } from '@/lib/order-states';
import type { CheckoutInstruction, ListingCard } from '@/lib/types';
import { priceNow } from '@/components/price';

interface SellerProfile {
  handle: string;
  kycStatus: string;
  listingLimit: number;
  payoutHoldDays: number;
}
interface SaleSummary {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  totalPaisa: number;
  title: string;
}

function Onboarding({ onDone }: { onDone: () => void }) {
  const [type, setType] = useState<'individual' | 'shop'>('individual');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Kathmandu');
  const [province, setProvince] = useState('Bagmati');
  const currentProvince = NEPAL_PROVINCES.find((p) => p.name === province);
  const [handle, setHandle] = useState('');
  const [edited, setEdited] = useState(false);
  const [debounced, setDebounced] = useState({ name: '', city: '', handle: '' });
  useEffect(() => {
    const id = setTimeout(() => setDebounced({ name: name.trim(), city: city.trim(), handle }), 300);
    return () => clearTimeout(id);
  }, [name, city, handle]);
  // Username ideas from the shop name; the field follows them until the seller edits it.
  const ideas = useQuery({
    queryKey: ['handle-ideas', debounced],
    enabled: debounced.name.length > 0,
    queryFn: () =>
      api<{ available?: boolean; suggestions: string[] }>(
        `/sellers/handles?${new URLSearchParams({ name: debounced.name, city: debounced.city, ...(debounced.handle ? { handle: debounced.handle } : {}) })}`,
      ),
  });
  useEffect(() => {
    const first = ideas.data?.suggestions[0];
    if (!edited && first) setHandle(first);
  }, [ideas.data, edited]);
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('/sellers', { method: 'POST', json: body }),
    onSuccess: onDone,
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    create.mutate({ ...f, type });
  };
  return (
    <Page title="Start selling">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex gap-2">
          {(['individual', 'shop'] as const).map((t) => (
            <Button
              key={t}
              type="button"
              variant={type === t ? 'primary' : 'secondary'}
              onClick={() => setType(t)}
            >
              {t === 'individual' ? 'Individual' : 'Registered shop'}
            </Button>
          ))}
        </div>
        <Field
          label="Shop name"
          name="displayName"
          required
          minLength={2}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-sm font-medium">Province</span>
            <select
              value={province}
              onChange={(e) => {
                setProvince(e.target.value);
                if (provinceOf(city) !== e.target.value) setCity('');
              }}
              className="tap w-full rounded-card border border-border bg-surface px-3"
            >
              {NEPAL_PROVINCES.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} Province
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">City or district</span>
            <select
              name="city"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="tap w-full rounded-card border border-border bg-surface px-3"
            >
              <option value="" disabled>
                Choose…
              </option>
              <optgroup label="Cities">
                {currentProvince?.cities.map((c) => (
                  <option key={`c-${c.name}`} value={c.name}>
                    {c.name} ({c.district})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Districts">
                {currentProvince?.districts.map((d) => (
                  <option key={`d-${d}`} value={d}>
                    {d}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>
        <Field
          label="Username"
          name="handle"
          required
          pattern="[a-z0-9_]{3,24}"
          value={handle}
          onChange={(e) => {
            setEdited(true);
            setHandle(
              e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, '')
                .slice(0, 24),
            );
          }}
          error={
            ideas.data?.available === false ? `@${handle} is taken. Pick a suggestion below.` : undefined
          }
          hint={handle ? `pikzu.com/@${handle} · buyers can search it` : 'We suggest one from your shop name'}
        />
        {!!ideas.data?.suggestions.length && (
          <div className="flex flex-wrap gap-2">
            {ideas.data.suggestions.map((idea) => (
              <Button
                key={idea}
                type="button"
                variant={idea === handle ? 'primary' : 'secondary'}
                onClick={() => {
                  setHandle(idea);
                  setEdited(true);
                }}
              >
                @{idea}
              </Button>
            ))}
          </div>
        )}
        {type === 'shop' && (
          <>
            <Field label="DoCSCP e-commerce listing number" name="ecomListingNo" required />
            <Field label="PAN/VAT (9 digits)" name="panVat" required pattern="\d{9}" />
          </>
        )}
        {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
        <Button type="submit" disabled={create.isPending}>
          Create seller profile
        </Button>
      </form>
    </Page>
  );
}

export default function SellerHub() {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ['seller'],
    queryFn: () => api<SellerProfile>('/sellers/me'),
    retry: false,
  });
  const ready = profile.isSuccess;
  const listings = useQuery({
    queryKey: ['my-listings'],
    enabled: ready,
    queryFn: () => api<ListingCard[]>('/listings/mine'),
  });
  const sales = useQuery({
    queryKey: ['sales'],
    enabled: ready,
    queryFn: () => api<SaleSummary[]>('/orders?role=seller'),
  });
  const payout = useQuery({
    queryKey: ['payout-method'],
    enabled: ready,
    queryFn: () => api<{ method: string; accountNumberMasked: string } | null>('/sellers/me/payout-method'),
  });
  const invalidate = () => queryClient.invalidateQueries();

  const ship = useMutation({
    mutationFn: (orderId: string) =>
      api(`/orders/${orderId}/ship`, { method: 'POST', json: { weightKg: 0.5 } }),
    onSuccess: invalidate,
  });
  const boost = useMutation({
    mutationFn: (listingId: string) =>
      api<CheckoutInstruction>('/boosts', {
        method: 'POST',
        json: { listingId, tier: 'standard', gateway: 'esewa' },
      }),
    onSuccess: continueToWallet,
  });
  const savePayout = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api('/sellers/me/payout-method', { method: 'PUT', json: body }),
    onSuccess: invalidate,
  });

  if (profile.error instanceof ApiError && profile.error.status === 403)
    return <Onboarding onDone={invalidate} />;
  if (!profile.data) {
    return (
      <Page title="Seller hub">
        <p className="text-muted">Loading…</p>
      </Page>
    );
  }

  const toShip = (sales.data ?? []).filter(
    (s) => s.state === 'PAID_HELD' || (s.state === 'CREATED' && s.paymentMethod === 'cod'),
  );
  const others = (sales.data ?? []).filter((s) => !toShip.includes(s)).slice(0, 10);
  return (
    <Page title={`@${profile.data.handle}`} wide>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm text-muted">Verification</p>
          <p className="font-semibold capitalize">{profile.data.kycStatus}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Open listing limit</p>
          <p className="font-semibold">{profile.data.listingLimit}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Payout hold</p>
          <p className="font-semibold">{profile.data.payoutHoldDays} days after release</p>
        </Card>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Orders to pack ({toShip.length})</h2>
        {toShip.map((s) => (
          <Card key={s.id} className="flex items-center justify-between gap-3">
            <span>
              {s.title} ·{' '}
              <span className="text-muted">
                {s.number}
                {s.paymentMethod === 'cod' ? ' · COD' : ''}
              </span>
            </span>
            <Button disabled={ship.isPending} onClick={() => ship.mutate(s.id)}>
              Book pickup
            </Button>
          </Card>
        ))}
        {ship.isError && <Alert tone="error">{errorMessage(ship.error)}</Alert>}
        {others.map((s) => (
          <p key={s.id} className="text-sm text-muted">
            {s.number} · {s.title} · {stateLabel(s.state, s.paymentMethod)} · {formatNpr(s.totalPaisa)}
          </p>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">My listings</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {listings.data?.map((l) => (
            <li key={l.id}>
              <Card className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {l.title} · {formatNpr(priceNow(l))}
                  {l.salePricePaisa !== null && <span className="text-danger"> (on sale)</span>}
                  <br />
                  <span className="text-muted">{l.status === 'pending_review' ? 'In review' : l.status}</span>
                </span>
                {l.status === 'active' && (
                  <Button variant="secondary" disabled={boost.isPending} onClick={() => boost.mutate(l.id)}>
                    Boost 24h · Rs 100
                  </Button>
                )}
              </Card>
            </li>
          ))}
        </ul>
        {boost.isError && <Alert tone="error">{errorMessage(boost.error)}</Alert>}
      </section>

      <Card className="space-y-3">
        <h2 className="font-semibold">Payouts</h2>
        <p className="text-sm text-muted">
          {payout.data
            ? `Paid to ${payout.data.method} ${payout.data.accountNumberMasked}, daily after release.`
            : 'Add where we should send your money.'}
        </p>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            savePayout.mutate({ ...f, bankName: f.method === 'bank' ? f.bankName : undefined });
          }}
        >
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Method</span>
            <select name="method" className="tap w-full rounded-card border border-border bg-surface px-3">
              <option value="esewa">eSewa</option>
              <option value="khalti">Khalti</option>
              <option value="bank">Bank (over Rs 50,000/day)</option>
            </select>
          </label>
          <Field label="Account name" name="accountName" required />
          <Field label="Wallet ID / account number" name="accountNumber" required inputMode="numeric" />
          <Field label="Bank name (bank only)" name="bankName" />
          <Button type="submit" disabled={savePayout.isPending}>
            Save payout method
          </Button>
        </form>
        {savePayout.isError && <Alert tone="error">{errorMessage(savePayout.error)}</Alert>}
      </Card>
    </Page>
  );
}
