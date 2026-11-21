'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useMemo } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Badge, Button, DetailList, PageHeader, StatusPill } from '@/components/kit';
import { errorMessage } from '@/lib/api';
import { day, formatNpr, METHOD } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Refund {
  id: string;
  orderId: string;
  orderNumber: string;
  amountPaisa: number;
  reason: string;
  status: string;
  gateway: string | null;
  gatewayRef: string | null;
  dueBy: string;
  overdue: boolean;
  failureReason: string | null;
}

/** '' = the API's open queue (pending + processing + failed). */
const TABS = [
  { value: '', label: 'Open' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'failed', label: 'Failed' },
  { value: 'completed', label: 'Refunded' },
  { value: 'all', label: 'All' },
];
const FILTERS = ['status'];

const paidWith = (r: Refund) => (r.gateway ? (METHOD[r.gateway] ?? r.gateway) : 'Cash on delivery');

/** Execute the refund in the wallet's merchant portal, then record its reference here (7-day rule). */
export default function RefundsPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Refund>('admin-refunds', '/admin/refunds', params, FILTERS);
  const run = useRefundActions();

  const columns = useMemo<ColumnDef<Refund>[]>(
    () => [
      {
        id: 'order',
        header: 'Order',
        cell: ({ row: { original: r } }) => (
          <div>
            <span className="font-semibold">{r.orderNumber}</span>
            <span className="block text-xs text-muted-foreground">{paidWith(r)}</span>
          </div>
        ),
      },
      {
        id: 'reason',
        header: 'Reason',
        meta: { className: 'max-w-[280px]' },
        cell: ({ row: { original: r } }) => (
          <span className="block truncate text-muted-foreground" title={r.reason}>
            {r.reason}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: r } }) => <StatusPill value={r.status} />,
      },
      {
        id: 'due',
        header: 'Due',
        cell: ({ row: { original: r } }) =>
          r.overdue ? (
            <span className="inline-flex items-center gap-2 whitespace-nowrap font-medium text-danger">
              {day(r.dueBy)} <Badge tone="danger">Overdue</Badge>
            </span>
          ) : (
            <span className="whitespace-nowrap text-muted-foreground">{day(r.dueBy)}</span>
          ),
      },
      {
        id: 'amountPaisa',
        header: 'Amount',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: r } }) => <span className="tabular-nums">{formatNpr(r.amountPaisa)}</span>,
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const open = list.data?.items.find((r) => r.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Refunds"
        description="Send the refund from the wallet or bank portal, then record its reference here. Refunds are due within 7 days."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          ...t,
          count: counts
            ? t.value
              ? (counts[t.value] ?? 0)
              : (counts.pending ?? 0) + (counts.processing ?? 0) + (counts.failed ?? 0)
            : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="PZ100012 or @shop" />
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
          getRowId={(r) => r.id}
          selectedId={String(params.open) || null}
          onRowClick={(r) => set({ open: r.id })}
          rowActions={(r) => [
            { label: 'Mark refunded', onSelect: () => run.complete(r), hidden: r.status === 'completed' },
            {
              label: 'Mark failed',
              onSelect: () => run.fail(r),
              danger: true,
              hidden: r.status === 'completed',
            },
          ]}
          empty={{ title: 'No refunds here', body: 'Nothing is waiting in this view.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(open)}
        onClose={() => set({ open: '' })}
        title={open ? `Refund for ${open.orderNumber}` : 'Refund'}
        description={open ? <StatusPill value={open.status} /> : undefined}
        footer={
          open && open.status !== 'completed' ? (
            <>
              <Button variant="danger" loading={run.pending} onClick={() => run.fail(open)}>
                Mark failed
              </Button>
              <Button variant="success" loading={run.pending} onClick={() => run.complete(open)}>
                Mark refunded
              </Button>
            </>
          ) : undefined
        }
      >
        {open && (
          <div className="space-y-4">
            <DetailList
              items={[
                [
                  'Order',
                  <Link
                    key="o"
                    href={`/orders?open=${open.orderId}`}
                    className="text-primary hover:underline"
                  >
                    {open.orderNumber}
                  </Link>,
                ],
                [
                  'Amount',
                  <span key="a" className="tabular-nums">
                    {formatNpr(open.amountPaisa)}
                  </span>,
                ],
                ['Paid with', paidWith(open)],
                ['Payment reference', open.gatewayRef ?? '—'],
                ['Reason', open.reason],
                [
                  'Due',
                  <span key="d" className={open.overdue ? 'font-medium text-danger' : undefined}>
                    {day(open.dueBy)}
                    {open.overdue ? ' · overdue' : ''}
                  </span>,
                ],
                ...(open.failureReason ? ([['Failure', open.failureReason]] as [string, string][]) : []),
              ]}
            />
            {open.status !== 'completed' && (
              <p className="text-sm text-muted-foreground">
                Refund {formatNpr(open.amountPaisa)} in the {paidWith(open)} merchant portal first, then mark
                it refunded with the portal&apos;s reference.
              </p>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}

function useRefundActions() {
  const confirm = useConfirm();
  const act = useAction(['admin-refunds'], 'Refund updated');
  return {
    pending: act.isPending,
    async complete(r: Refund) {
      const res = await confirm({
        title: `Mark ${formatNpr(r.amountPaisa)} refunded?`,
        body: `Order ${r.orderNumber}. Only after the money has left the wallet or bank.`,
        confirmLabel: 'Mark refunded',
        note: { label: 'Wallet or bank refund reference', placeholder: 'e.g. 0012AB34', required: true },
      });
      if (res) act.mutate({ url: `/admin/refunds/${r.id}/complete`, body: { gatewayRef: res.note } });
    },
    async fail(r: Refund) {
      const res = await confirm({
        title: 'Mark this refund failed?',
        body: `Order ${r.orderNumber}. It stays in the open queue so it can be retried.`,
        confirmLabel: 'Mark failed',
        danger: true,
        note: { label: 'Why did it fail?', required: true },
      });
      if (res) act.mutate({ url: `/admin/refunds/${r.id}/failed`, body: { reason: res.note } });
    },
  };
}
