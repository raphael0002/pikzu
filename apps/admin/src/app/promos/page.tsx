'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Badge, Button, DetailList, Field, PageHeader, Select, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { isoFromLocal, localDateTime } from '@/lib/datetime';
import { day, formatNpr, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';
import { Checkbox } from '@/components/ui/checkbox';

interface Promo {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  maxDiscountPaisa: number | null;
  minOrderPaisa: number;
  firstOrderOnly: boolean;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  perUserLimit: number;
  uses: number;
  active: boolean;
  createdAt: string;
  discountGivenPaisa: number;
}

const TABS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Off' },
  { value: 'expired', label: 'Expired' },
];
const FILTERS = ['status'];

const off = (p: Promo) =>
  p.kind === 'percent'
    ? `${p.value}% off${p.maxDiscountPaisa ? ` (max ${formatNpr(p.maxDiscountPaisa)})` : ''}`
    : `${formatNpr(p.value)} off`;

/** Same buckets as the API: off wins, then expired (past its end), else active. */
const statusOf = (p: Promo) =>
  !p.active ? 'inactive' : p.endsAt && new Date(p.endsAt).getTime() <= Date.now() ? 'expired' : 'active';

const rules = (p: Promo) =>
  [
    p.minOrderPaisa ? `min ${formatNpr(p.minOrderPaisa)}` : null,
    p.firstOrderOnly ? 'first order only' : null,
    `${p.perUserLimit} per buyer`,
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * Pikzu promo codes (e.g. NEW100): Pikzu pays the discount, sellers are paid in full. Shops
 * make their own codes in the app's Seller hub.
 */
export default function PromosPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Promo>('admin-promos', '/admin/promos', params, FILTERS);
  const [creating, setCreating] = useState(false);
  const toggle = useToggle();

  const columns = useMemo<ColumnDef<Promo>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        enableSorting: true,
        cell: ({ row: { original: p } }) => (
          <div>
            <span className="font-mono font-semibold tracking-wide">{p.code}</span>
            <span className="block text-xs text-muted-foreground">{off(p)}</span>
          </div>
        ),
      },
      {
        id: 'rules',
        header: 'Rules',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: p } }) => <span className="text-muted-foreground">{rules(p)}</span>,
      },
      {
        id: 'window',
        header: 'Runs',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {day(p.startsAt)} – {p.endsAt ? day(p.endsAt) : 'no end'}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: p } }) => (
          <StatusPill value={statusOf(p)} tones={{ inactive: 'neutral' }} />
        ),
      },
      {
        id: 'uses',
        header: 'Used',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: p } }) => (
          <span className="tabular-nums">
            {p.uses.toLocaleString()}
            {p.maxUses ? (
              <span className="text-muted-foreground"> / {p.maxUses.toLocaleString()}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'given',
        header: 'Given',
        meta: { align: 'right' },
        cell: ({ row: { original: p } }) => (
          <span className="tabular-nums">{formatNpr(p.discountGivenPaisa)}</span>
        ),
      },
      {
        id: 'createdAt',
        header: 'Created',
        enableSorting: true,
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{day(p.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const open = list.data?.items.find((p) => p.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Promo codes"
        description="Pikzu-paid codes for any shop's items. The buyer pays less; the seller is paid in full and the cost is booked to promo expense."
        actions={
          <Button icon={Plus} onClick={() => setCreating(true)}>
            New code
          </Button>
        }
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({ ...t, count: counts ? (counts[t.value || 'all'] ?? 0) : undefined }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Search codes" />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={list.data?.items}
          total={list.data?.total}
          params={params}
          setParams={set}
          loading={list.isFetching}
          error={list.isError ? errorMessage(list.error) : undefined}
          getRowId={(p) => p.id}
          selectedId={String(params.open) || null}
          onRowClick={(p) => set({ open: p.id })}
          rowActions={(p) => [
            { label: p.active ? 'Turn off' : 'Turn on', onSelect: () => toggle.run(p), danger: p.active },
          ]}
          empty={{ title: 'No codes here', body: 'Create one with New code.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(open)}
        onClose={() => set({ open: '' })}
        title={open ? open.code : 'Promo code'}
        description={open ? <StatusPill value={statusOf(open)} tones={{ inactive: 'neutral' }} /> : undefined}
        footer={
          open ? (
            <Button
              variant={open.active ? 'danger' : 'success'}
              loading={toggle.pending}
              onClick={() => toggle.run(open)}
            >
              {open.active ? 'Turn off' : 'Turn on'}
            </Button>
          ) : undefined
        }
      >
        {open && (
          <div className="space-y-4">
            <DetailList
              items={[
                ['Discount', off(open)],
                ['Minimum order', open.minOrderPaisa ? formatNpr(open.minOrderPaisa) : 'None'],
                [
                  'Who',
                  open.firstOrderOnly ? (
                    <Badge key="f" tone="info">
                      First order only
                    </Badge>
                  ) : (
                    'Any buyer'
                  ),
                ],
                ['Uses per buyer', open.perUserLimit],
                [
                  'Used',
                  `${open.uses.toLocaleString()}${open.maxUses ? ` of ${open.maxUses.toLocaleString()}` : ' (no limit)'}`,
                ],
                [
                  'Discount given',
                  <span key="g" className="tabular-nums">
                    {formatNpr(open.discountGivenPaisa)}
                  </span>,
                ],
                ['Starts', when(open.startsAt ?? open.createdAt)],
                ['Ends', open.endsAt ? when(open.endsAt) : 'No end'],
                ['Created', when(open.createdAt)],
              ]}
            />
            <p className="text-sm text-muted-foreground">
              Codes can&apos;t be changed once created, so buyers always get what they were promised. To
              change one, turn it off and create a new code.
            </p>
          </div>
        )}
      </Sheet>

      <CreatePromo open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function useToggle() {
  const confirm = useConfirm();
  const act = useAction<{ id: string; active: boolean }>(
    ['admin-promos'],
    'Promo code updated',
    ({ id, active }) => api(`/admin/promos/${id}`, { method: 'PATCH', json: { active } }),
  );
  return {
    pending: act.isPending,
    async run(p: Promo) {
      if (p.active) {
        const ok = await confirm({
          title: `Turn off ${p.code}?`,
          body: 'Buyers can no longer apply it. Orders that already used it keep their discount.',
          confirmLabel: 'Turn off',
          danger: true,
        });
        if (!ok) return;
      }
      act.mutate({ id: p.id, active: !p.active });
    },
  };
}

const blank = () => ({
  code: '',
  kind: 'amount' as 'amount' | 'percent',
  value: '',
  cap: '',
  min: '',
  startsAt: localDateTime(new Date()),
  endsAt: '',
  uses: '',
  perUser: '1',
  first: false,
});

function CreatePromo({ open, onClose }: { open: boolean; onClose(): void }) {
  const [f, setF] = useState(blank);
  const create = useAction<unknown>(['admin-promos'], 'Promo code created', (body) =>
    api('/admin/promos', { method: 'POST', json: body }),
  );
  const pct = f.kind === 'percent';
  const value = Number(f.value);
  const valueError =
    f.value === ''
      ? undefined
      : pct
        ? value < 1 || value > 90
          ? 'Use 1–90'
          : undefined
        : value < 1
          ? 'At least Rs 1'
          : undefined;
  const windowError =
    f.endsAt && f.startsAt && f.endsAt <= f.startsAt ? 'Must be after the start' : undefined;
  const ready = /^[A-Z0-9]{3,20}$/.test(f.code) && f.value !== '' && !valueError && !windowError;

  const close = () => {
    setF(blank());
    onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    create.mutate(
      {
        code: f.code,
        kind: f.kind,
        value: pct ? Math.round(value) : Math.round(value * 100),
        maxDiscountPaisa: pct && f.cap ? Math.round(Number(f.cap) * 100) : null,
        minOrderPaisa: f.min ? Math.round(Number(f.min) * 100) : 0,
        firstOrderOnly: f.first,
        startsAt: isoFromLocal(f.startsAt),
        endsAt: isoFromLocal(f.endsAt),
        maxUses: f.uses ? Number(f.uses) : null,
        perUserLimit: Number(f.perUser) || 1,
      },
      { onSuccess: close },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      placement="center"
      size="lg"
      title="New promo code"
      description="Pikzu pays the discount. A code can't be edited after it's created."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="promo-form" loading={create.isPending} disabled={!ready}>
            Create code
          </Button>
        </>
      }
    >
      <form id="promo-form" onSubmit={submit} className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label="Code"
          required
          placeholder="NEW100"
          hint="3–20 letters or digits"
          maxLength={20}
          className="sm:col-span-2"
          value={f.code}
          onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
        />
        <Field label="Type">
          <Select
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value as 'amount' | 'percent', cap: '' })}
          >
            <option value="amount">Rupees off</option>
            <option value="percent">Percent off</option>
          </Select>
        </Field>
        <Field
          label={pct ? 'Percent (1–90)' : 'Rupees off'}
          required
          type="number"
          inputMode="numeric"
          min={1}
          max={pct ? 90 : undefined}
          error={valueError}
          value={f.value}
          onChange={(e) => setF({ ...f, value: e.target.value })}
        />
        {pct && (
          <Field
            label="Max discount (Rs)"
            hint="Empty = no cap"
            type="number"
            inputMode="numeric"
            min={1}
            value={f.cap}
            onChange={(e) => setF({ ...f, cap: e.target.value })}
          />
        )}
        <Field
          label="Minimum order (Rs)"
          hint="Empty = any order"
          className={pct ? undefined : 'sm:col-span-2'}
          type="number"
          inputMode="numeric"
          min={0}
          value={f.min}
          onChange={(e) => setF({ ...f, min: e.target.value })}
        />
        <Field
          label="Starts"
          type="datetime-local"
          value={f.startsAt}
          onChange={(e) => setF({ ...f, startsAt: e.target.value })}
        />
        <Field
          label="Ends"
          hint="Empty = no end"
          type="datetime-local"
          min={f.startsAt || undefined}
          error={windowError}
          value={f.endsAt}
          onChange={(e) => setF({ ...f, endsAt: e.target.value })}
        />
        <Field
          label="Total uses"
          hint="Empty = unlimited"
          type="number"
          inputMode="numeric"
          min={1}
          value={f.uses}
          onChange={(e) => setF({ ...f, uses: e.target.value })}
        />
        <Field
          label="Uses per buyer"
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          value={f.perUser}
          onChange={(e) => setF({ ...f, perUser: e.target.value })}
        />
        <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
          <Checkbox
            checked={f.first}
            onCheckedChange={(checked) => setF({ ...f, first: checked === true })}
          />
          First order only
        </label>
      </form>
    </Sheet>
  );
}
