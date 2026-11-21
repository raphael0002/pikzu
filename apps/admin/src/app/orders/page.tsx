'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  DataTable,
  DateRangeFilter,
  FilterBar,
  FilterSelect,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Alert, Button, DetailList, PageHeader, SectionTitle, Skeleton, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { downloadCsv, formatNpr, humanize, METHOD, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Row {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  courier: string | null;
  totalPaisa: number;
  shippingDistrict: string;
  createdAt: string;
  title: string;
  itemCount: number;
  buyer: { name: string; email: string };
  seller: { handle: string };
}

interface Detail {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryFeePaisa: number;
  totalPaisa: number;
  items: { listingId: string; title: string; pricePaisa: number }[];
  seller: { handle: string; displayName: string };
  buyer: { name: string };
  shippingAddress: Record<string, string | number>;
  courierName: string | null;
  shipment: { courierRef: string; status: string } | null;
  cancelReason: string | null;
  timeline: { to: string; event: string; actor: string; at: string }[];
  attempts: { id: string; gateway: string; status: string; amountPaisa: number; createdAt: string }[];
  refunds: { id: string; status: string; amountPaisa: number; reason: string; createdAt: string }[];
  actions: { cancel: boolean; refund: boolean; release: boolean };
}

const TABS = [
  '',
  'PAID_HELD',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
  'DISPUTED',
  'RELEASED',
  'CANCELLED',
  'REFUNDED',
];
const FILTERS = ['state', 'payment', 'from', 'to'];

/** Every order on the platform: tabs by state, search, filters, sortable columns, detail sheet. */
export default function OrdersPage() {
  const { params, set, reset } = useTableParams({ state: '', payment: '', from: '', to: '', open: '' });
  const list = usePaged<Row>('admin-orders', '/admin/orders', params, FILTERS);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'number',
        header: 'Order',
        enableSorting: true,
        cell: ({ row: { original: o } }) => (
          <div>
            <span className="font-semibold">{o.number}</span>
            <span className="block text-xs text-muted-foreground">
              {METHOD[o.paymentMethod] ?? o.paymentMethod}
            </span>
          </div>
        ),
      },
      {
        id: 'item',
        header: 'Item',
        meta: { className: 'max-w-[260px]' },
        cell: ({ row: { original: o } }) => (
          <span className="block truncate">
            {o.title}
            {o.itemCount > 1 && <span className="text-muted-foreground"> +{o.itemCount - 1}</span>}
          </span>
        ),
      },
      {
        id: 'people',
        header: 'Buyer → shop',
        cell: ({ row: { original: o } }) => (
          <div className="min-w-0">
            <span className="block max-w-48 truncate">{o.buyer.name}</span>
            <span className="block text-xs text-muted-foreground">@{o.seller.handle}</span>
          </div>
        ),
      },
      {
        id: 'district',
        header: 'District',
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: o } }) => (
          <span className="text-muted-foreground">{o.shippingDistrict}</span>
        ),
      },
      {
        id: 'state',
        header: 'State',
        enableSorting: true,
        cell: ({ row: { original: o } }) => <StatusPill value={o.state} />,
      },
      {
        id: 'totalPaisa',
        header: 'Total',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: o } }) => <span className="tabular-nums">{formatNpr(o.totalPaisa)}</span>,
      },
      {
        id: 'createdAt',
        header: 'Placed',
        enableSorting: true,
        cell: ({ row: { original: o } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(o.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const filtered = Boolean(params.q || params.payment || params.from || params.to);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Orders"
        description="Every order on Pikzu. Search by order number, buyer, shop or item; open one to see its history and act on it."
        actions={
          <Button
            variant="secondary"
            icon={Download}
            disabled={!list.data?.items.length}
            onClick={() =>
              downloadCsv(`orders-page-${params.page}`, list.data?.items ?? [], [
                ['Order', (o) => o.number],
                ['State', (o) => o.state],
                ['Payment', (o) => o.paymentMethod],
                ['Item', (o) => o.title],
                ['Items', (o) => o.itemCount],
                ['Buyer', (o) => o.buyer.name],
                ['Buyer email', (o) => o.buyer.email],
                ['Shop', (o) => o.seller.handle],
                ['District', (o) => o.shippingDistrict],
                ['Total (NPR)', (o) => o.totalPaisa / 100],
                ['Placed', (o) => o.createdAt],
              ])
            }
          >
            Export page
          </Button>
        }
      />

      <TabBar
        value={String(params.state)}
        onChange={(v) => set({ state: v })}
        tabs={TABS.map((s) => ({
          value: s,
          label: s ? humanize(s) : 'All',
          count: counts ? (s ? (counts[s] ?? 0) : counts.all) : undefined,
        }))}
      />
      <FilterBar active={filtered} onReset={reset}>
        <SearchInput
          value={params.q}
          onChange={(q) => set({ q })}
          placeholder="PZ100012, @shop, buyer, item…"
        />
        <FilterSelect
          label="Payment"
          value={String(params.payment)}
          onChange={(v) => set({ payment: v })}
          options={Object.entries(METHOD).map(([value, label]) => ({ value, label }))}
        />
        <DateRangeFilter from={String(params.from)} to={String(params.to)} onChange={(r) => set(r)} />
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
          getRowId={(o) => o.id}
          selectedId={String(params.open) || null}
          onRowClick={(o) => set({ open: o.id })}
          empty={{ title: 'No orders match', body: 'Try another state, date range or search.' }}
        />
      </TableCard>

      <OrderSheet id={String(params.open) || null} onClose={() => set({ open: '' })} />
    </div>
  );
}

function OrderSheet({ id, onClose }: { id: string | null; onClose(): void }) {
  const confirm = useConfirm();
  const detail = useQuery({
    queryKey: ['admin-order', id],
    queryFn: () => api<Detail>(`/admin/orders/${id}`),
    enabled: Boolean(id),
    placeholderData: undefined,
  });
  const act = useAction<{ action: 'cancel' | 'refund' | 'release'; reason: string }>(
    ['admin-orders', 'admin-order'],
    'Order updated',
    ({ action, reason }) => api(`/admin/orders/${id}/actions`, { method: 'POST', json: { action, reason } }),
  );
  const d = detail.data;

  const run = async (action: 'cancel' | 'refund' | 'release') => {
    const copy = {
      cancel: {
        title: 'Cancel this order?',
        body: 'The buyer is refunded if they paid online, and the listing goes back on sale.',
        label: 'Cancel order',
        danger: true,
      },
      refund: {
        title: 'Refund the buyer?',
        body: 'Starts a full refund to the original payment method.',
        label: 'Refund',
        danger: true,
      },
      release: {
        title: 'Release payment to the seller?',
        body: 'The held payment is paid out to the seller.',
        label: 'Release',
        danger: false,
      },
    }[action];
    const res = await confirm({
      title: copy.title,
      body: copy.body,
      confirmLabel: copy.label,
      danger: copy.danger,
      note: { label: 'Reason (shown in the order history)', required: true },
    });
    if (res) act.mutate({ action, reason: res.note });
  };

  const addr = d?.shippingAddress ?? {};
  return (
    <Sheet
      open={Boolean(id)}
      onClose={onClose}
      size="lg"
      title={d ? `Order ${d.number}` : 'Order'}
      description={d ? <StatusPill value={d.state} /> : undefined}
      footer={
        d && (d.actions.cancel || d.actions.refund || d.actions.release) ? (
          <>
            {d.actions.cancel && (
              <Button variant="danger" loading={act.isPending} onClick={() => run('cancel')}>
                Cancel order
              </Button>
            )}
            {d.actions.refund && (
              <Button variant="danger" loading={act.isPending} onClick={() => run('refund')}>
                Refund buyer
              </Button>
            )}
            {d.actions.release && (
              <Button variant="success" loading={act.isPending} onClick={() => run('release')}>
                Release to seller
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {detail.isError && <Alert tone="error">{errorMessage(detail.error)}</Alert>}
      {!d && !detail.isError && (
        <div className="space-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {d && (
        <div className="space-y-1">
          <DetailList
            items={[
              ['Buyer', d.buyer.name],
              ['Shop', `${d.seller.displayName} (@${d.seller.handle})`],
              ['Payment', METHOD[d.paymentMethod] ?? d.paymentMethod],
              ['Courier', d.courierName ?? 'Not set'],
              ...(d.shipment
                ? ([['Shipment', `${d.shipment.courierRef} · ${humanize(d.shipment.status)}`]] as [
                    string,
                    string,
                  ][])
                : []),
              ...(d.cancelReason ? ([['Reason', d.cancelReason]] as [string, string][]) : []),
            ]}
          />

          <SectionTitle>Items</SectionTitle>
          <div className="rounded-control border border-border text-sm">
            {d.items.map((i) => (
              <p key={i.listingId} className="flex justify-between gap-3 border-b border-border px-3 py-2.5">
                <span className="truncate">{i.title}</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{formatNpr(i.pricePaisa)}</span>
              </p>
            ))}
            <p className="flex justify-between px-3 py-2 text-muted-foreground">
              <span>Buyer protection</span>
              <span className="tabular-nums">{formatNpr(d.protectionFeePaisa)}</span>
            </p>
            <p className="flex justify-between px-3 py-2 text-muted-foreground">
              <span>Delivery</span>
              <span className="tabular-nums">{formatNpr(d.deliveryFeePaisa)}</span>
            </p>
            <p className="flex justify-between border-t border-border px-3 py-2.5 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatNpr(d.totalPaisa)}</span>
            </p>
          </div>

          <SectionTitle>Deliver to</SectionTitle>
          <p className="text-sm text-muted-foreground">
            <span className="text-text">{String(addr.recipientName ?? d.buyer.name)}</span> ·{' '}
            {String(addr.phone ?? '')}
            <br />
            {[addr.tole, addr.municipality, addr.district].filter(Boolean).join(', ')}
            {addr.landmark ? ` · near ${String(addr.landmark)}` : ''}
          </p>

          <SectionTitle>Timeline</SectionTitle>
          <ol className="relative ml-2 space-y-4 border-l border-border pl-5">
            {d.timeline.map((t, i) => (
              <li key={i} className="relative text-sm">
                <span
                  className={`absolute -left-[26px] top-1 size-2.5 rounded-full ring-4 ring-surface ${i === d.timeline.length - 1 ? 'bg-primary' : 'bg-border-strong'}`}
                />
                <p className="font-medium">{humanize(t.to)}</p>
                <p className="text-xs text-muted-foreground">
                  {t.actor} · {when(t.at)}
                </p>
              </li>
            ))}
          </ol>

          {d.attempts.length > 0 && (
            <>
              <SectionTitle>Payments</SectionTitle>
              <DetailList
                items={d.attempts.map((a) => [
                  <span key="k">
                    {METHOD[a.gateway] ?? a.gateway} · <span className="text-xs">{when(a.createdAt)}</span>
                  </span>,
                  <span key="v" className="inline-flex items-center gap-2">
                    <StatusPill value={a.status} />
                    <span className="tabular-nums">{formatNpr(a.amountPaisa)}</span>
                  </span>,
                ])}
              />
            </>
          )}
          {d.refunds.length > 0 && (
            <>
              <SectionTitle>Refunds</SectionTitle>
              <DetailList
                items={d.refunds.map((r) => [
                  <span key="k">{r.reason}</span>,
                  <span key="v" className="inline-flex items-center gap-2">
                    <StatusPill value={r.status} />
                    <span className="tabular-nums">{formatNpr(r.amountPaisa)}</span>
                  </span>,
                ])}
              />
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
