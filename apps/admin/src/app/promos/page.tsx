'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

interface Promo {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  maxDiscountPaisa: number | null;
  minOrderPaisa: number;
  firstOrderOnly: boolean;
  endsAt: string | null;
  maxUses: number | null;
  perUserLimit: number;
  uses: number;
  active: boolean;
  discountGivenPaisa: number;
}

const off = (p: Promo) =>
  p.kind === 'percent'
    ? `${p.value}% off${p.maxDiscountPaisa ? ` (max ${formatNpr(p.maxDiscountPaisa)})` : ''}`
    : `${formatNpr(p.value)} off`;

/**
 * Pikzu promo codes (e.g. NEW100): Pikzu pays the discount, sellers are paid in full. Shops
 * make their own codes in the app's Seller hub.
 */
export default function PromosPage() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['promos'], queryFn: () => api<Promo[]>('/admin/promos') });
  const refresh = () => void client.invalidateQueries({ queryKey: ['promos'] });
  const create = useMutation({
    mutationFn: (body: unknown) => api('/admin/promos', { method: 'POST', json: body }),
    onSuccess: refresh,
  });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api(`/admin/promos/${id}`, { method: 'PATCH', json: { active } }),
    onSuccess: refresh,
  });
  const empty = {
    code: '',
    kind: 'amount',
    value: '',
    cap: '',
    min: '',
    days: '',
    uses: '',
    perUser: '1',
    first: false,
  };
  const [f, setF] = useState(empty);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = Number(f.value);
    create.mutate(
      {
        code: f.code,
        kind: f.kind,
        value: f.kind === 'percent' ? value : Math.round(value * 100),
        maxDiscountPaisa: f.cap ? Math.round(Number(f.cap) * 100) : null,
        minOrderPaisa: f.min ? Math.round(Number(f.min) * 100) : 0,
        firstOrderOnly: f.first,
        endsAt: f.days ? new Date(Date.now() + Number(f.days) * 86_400_000).toISOString() : null,
        maxUses: f.uses ? Number(f.uses) : null,
        perUserLimit: Number(f.perUser) || 1,
      },
      { onSuccess: () => setF(empty) },
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Promo codes</h1>
      <p className="text-sm text-muted">
        Pikzu-paid codes for any shop&apos;s items. The buyer pays less; the seller is paid in full and the
        cost is booked to promo expense.
      </p>
      <Card>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
          <Field
            label="Code"
            required
            placeholder="NEW100"
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })}
          />
          <label className="block space-y-1">
            <span className="text-sm font-medium">Type</span>
            <select
              className="tap w-full rounded-card border border-border bg-surface px-3"
              value={f.kind}
              onChange={(e) => setF({ ...f, kind: e.target.value })}
            >
              <option value="amount">Rs off</option>
              <option value="percent">% off</option>
            </select>
          </label>
          <Field
            label={f.kind === 'percent' ? 'Percent (1-90)' : 'Rupees off'}
            required
            type="number"
            min={1}
            value={f.value}
            onChange={(e) => setF({ ...f, value: e.target.value })}
          />
          {f.kind === 'percent' && (
            <Field
              label="Max discount (Rs)"
              type="number"
              min={1}
              value={f.cap}
              onChange={(e) => setF({ ...f, cap: e.target.value })}
            />
          )}
          <Field
            label="Minimum order (Rs)"
            type="number"
            min={0}
            value={f.min}
            onChange={(e) => setF({ ...f, min: e.target.value })}
          />
          <Field
            label="Ends in days"
            hint="Empty = no end"
            type="number"
            min={1}
            value={f.days}
            onChange={(e) => setF({ ...f, days: e.target.value })}
          />
          <Field
            label="Total uses"
            hint="Empty = unlimited"
            type="number"
            min={1}
            value={f.uses}
            onChange={(e) => setF({ ...f, uses: e.target.value })}
          />
          <Field
            label="Uses per buyer"
            type="number"
            min={1}
            value={f.perUser}
            onChange={(e) => setF({ ...f, perUser: e.target.value })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={f.first}
              onChange={(e) => setF({ ...f, first: e.target.checked })}
            />{' '}
            First order only
          </label>
          <div className="flex items-end">
            <Button type="submit" disabled={create.isPending || !f.code || !f.value}>
              Create code
            </Button>
          </div>
        </form>
        {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
      </Card>
      {list.data?.length === 0 && <p className="text-muted">No Pikzu codes yet.</p>}
      {list.data?.map((p) => (
        <Card key={p.id} className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {p.code} {!p.active && <span className="text-sm text-muted">(off)</span>}
            </p>
            <p className="text-sm text-muted">
              {[
                off(p),
                p.minOrderPaisa ? `min ${formatNpr(p.minOrderPaisa)}` : null,
                p.firstOrderOnly ? 'first order only' : null,
                p.endsAt ? `ends ${p.endsAt.slice(0, 10)}` : null,
                `${p.uses}${p.maxUses ? `/${p.maxUses}` : ''} used`,
                `${formatNpr(p.discountGivenPaisa)} given`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <Button variant="secondary" onClick={() => toggle.mutate({ id: p.id, active: !p.active })}>
            {p.active ? 'Turn off' : 'Turn on'}
          </Button>
        </Card>
      ))}
    </div>
  );
}
