'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Download } from 'lucide-react';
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
import { Button, DetailList, PageHeader, StatusPill } from '@/components/kit';
import { errorMessage } from '@/lib/api';
import { day, downloadCsv, formatNpr, humanize, METHOD, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Payout {
  id: string;
  payeeType: string;
  payeeId: string;
  amountPaisa: number;
  method: string;
  destination: { method: string; accountName: string; accountNumberMasked: string; bankName?: string };
  status: string;
  batchDate: string;
  gatewayRef: string | null;
  paidAt: string | null;
}

const TABS = ['pending', 'processing', 'failed', 'paid', 'all'];
const FILTERS = ['status'];

const via = (p: Payout) =>
  [METHOD[p.method] ?? humanize(p.method), p.destination.bankName, p.destination.accountNumberMasked]
    .filter(Boolean)
    .join(' · ');

/** Daily batch: send the transfer, then record its reference. The ledger moves only on "paid". */
export default function PayoutsPage() {
  // The API lists every status when none is given; finance works the pending queue by default.
  const { params, set, reset } = useTableParams({ status: 'pending', open: '' });
  const list = usePaged<Payout>('admin-payouts', '/admin/payouts', params, FILTERS);
  const run = usePayoutActions();

  const columns = useMemo<ColumnDef<Payout>[]>(
    () => [
      {
        id: 'payee',
        header: 'Payee',
        cell: ({ row: { original: p } }) => (
          <div className="min-w-0">
            <span className="block max-w-56 truncate font-medium">{p.destination.accountName}</span>
            <span className="block text-xs text-muted-foreground">{humanize(p.payeeType)}</span>
          </div>
        ),
      },
      {
        id: 'to',
        header: 'Send to',
        cell: ({ row: { original: p } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{via(p)}</span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: p } }) => <StatusPill value={p.status} />,
      },
      {
        id: 'batch',
        header: 'Batch',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{day(p.batchDate)}</span>
        ),
      },
      {
        id: 'ref',
        header: 'Reference',
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="text-muted-foreground">{p.gatewayRef ?? '—'}</span>
        ),
      },
      {
        id: 'amountPaisa',
        header: 'Amount',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: p } }) => <span className="tabular-nums">{formatNpr(p.amountPaisa)}</span>,
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const items = list.data?.items ?? [];
  const pageSum = items.reduce((s, p) => s + p.amountPaisa, 0);
  const open = items.find((p) => p.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Payouts"
        description={
          <>
            Send the transfer from the bank or wallet, then mark it paid with its reference. The ledger moves
            only on paid.
            {counts && (
              <span className="block pt-1 tabular-nums text-text">
                {(counts.pending ?? 0).toLocaleString()} pending
                {items.length > 0 && (
                  <span className="text-muted-foreground"> · {formatNpr(pageSum)} on this page</span>
                )}
              </span>
            )}
          </>
        }
        actions={
          <Button
            variant="secondary"
            icon={Download}
            disabled={!items.length}
            onClick={() =>
              downloadCsv(`payouts-${params.status || 'all'}-page-${params.page}`, items, [
                ['Payee', (p) => p.destination.accountName],
                ['Method', (p) => p.method],
                ['Bank', (p) => p.destination.bankName ?? ''],
                ['Account', (p) => p.destination.accountNumberMasked],
                ['Amount (NPR)', (p) => p.amountPaisa / 100],
                ['Status', (p) => p.status],
                ['Batch', (p) => p.batchDate],
                ['Reference', (p) => p.gatewayRef ?? ''],
              ])
            }
          >
            Export page
          </Button>
        }
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((s) => ({
          value: s,
          label: humanize(s),
          count: counts ? (counts[s] ?? 0) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput
          value={params.q}
          onChange={(q) => set({ q })}
          placeholder="@shop, shop name or reference"
        />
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
            { label: 'Mark paid', onSelect: () => run.paid(p), hidden: p.status === 'paid' },
            {
              label: 'Mark failed',
              onSelect: () => run.failed(p),
              danger: true,
              hidden: p.status === 'paid',
            },
          ]}
          empty={{ title: 'No payouts here', body: 'Nothing in this view.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(open)}
        onClose={() => set({ open: '' })}
        title={open ? `${formatNpr(open.amountPaisa)} to ${open.destination.accountName}` : 'Payout'}
        description={open ? <StatusPill value={open.status} /> : undefined}
        footer={
          open && open.status !== 'paid' ? (
            <>
              <Button variant="danger" loading={run.pending} onClick={() => run.failed(open)}>
                Mark failed
              </Button>
              <Button variant="success" loading={run.pending} onClick={() => run.paid(open)}>
                Mark paid
              </Button>
            </>
          ) : undefined
        }
      >
        {open && (
          <DetailList
            items={[
              [
                'Amount',
                <span key="a" className="tabular-nums">
                  {formatNpr(open.amountPaisa)}
                </span>,
              ],
              ['Account name', open.destination.accountName],
              ['Method', METHOD[open.method] ?? humanize(open.method)],
              ...(open.destination.bankName
                ? ([['Bank', open.destination.bankName]] as [string, string][])
                : []),
              ['Account', open.destination.accountNumberMasked],
              ['Payee', `${humanize(open.payeeType)} · ${open.payeeId}`],
              ['Batch', day(open.batchDate)],
              ['Reference', open.gatewayRef ?? '—'],
              ['Paid', when(open.paidAt)],
            ]}
          />
        )}
      </Sheet>
    </div>
  );
}

function usePayoutActions() {
  const confirm = useConfirm();
  const act = useAction(['admin-payouts'], 'Payout updated');
  return {
    pending: act.isPending,
    async paid(p: Payout) {
      const res = await confirm({
        title: `Mark ${formatNpr(p.amountPaisa)} paid?`,
        body: `To ${p.destination.accountName} (${via(p)}). The ledger records the payout now.`,
        confirmLabel: 'Mark paid',
        note: { label: 'Transfer reference', placeholder: 'From the bank or wallet', required: true },
      });
      if (res) act.mutate({ url: `/admin/payouts/${p.id}/paid`, body: { gatewayRef: res.note } });
    },
    async failed(p: Payout) {
      const res = await confirm({
        title: 'Mark this payout failed?',
        body: `${formatNpr(p.amountPaisa)} to ${p.destination.accountName}.`,
        confirmLabel: 'Mark failed',
        danger: true,
        note: { label: 'Why did it fail?', required: true },
      });
      if (res) act.mutate({ url: `/admin/payouts/${p.id}/failed`, body: { reason: res.note } });
    },
  };
}
