'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Badge, Button, DetailList, PageHeader, SectionTitle, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { ago, formatNpr, humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Dispute {
  id: string;
  orderId: string;
  orderNumber: string;
  totalPaisa: number;
  seller: { id: string; handle: string };
  reason: string;
  description: string;
  sellerResponse: string | null;
  status: 'open' | 'under_review' | 'resolved_refund' | 'resolved_release';
  deadlineAt: string;
  overdue: boolean;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  evidence: { id: string; status: string; durationMs: number | null; url: string }[];
}

const TABS = [
  { value: '', label: 'Needs decision' },
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under review' },
  { value: 'resolved_refund', label: 'Refunded' },
  { value: 'resolved_release', label: 'Released' },
  { value: 'all', label: 'All' },
];
const FILTERS = ['status'];
const undecided = (d: Dispute) => d.status === 'open' || d.status === 'under_review';
const seconds = (ms: number | null) => (ms ? `${Math.round(ms / 1000)}s` : '');

/** Decide within 15 days. Refunds go back to the buyer; releases pay the seller. */
export default function DisputesPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Dispute>('admin-disputes', '/admin/disputes', params, FILTERS);
  const counts = list.data?.counts;

  const columns = useMemo<ColumnDef<Dispute>[]>(
    () => [
      {
        id: 'order',
        header: 'Order',
        cell: ({ row: { original: d } }) => (
          <div>
            <span className="font-semibold">{d.orderNumber}</span>
            <span className="block text-xs text-muted-foreground">@{d.seller.handle}</span>
          </div>
        ),
      },
      {
        id: 'reason',
        header: 'Reason',
        meta: { className: 'hidden md:table-cell max-w-[280px]' },
        cell: ({ row: { original: d } }) => (
          <div className="min-w-0">
            <span className="block">{humanize(d.reason)}</span>
            <span className="block truncate text-xs text-muted-foreground">{d.description}</span>
          </div>
        ),
      },
      {
        id: 'total',
        header: 'Total',
        meta: { align: 'right' },
        cell: ({ row: { original: d } }) => <span className="tabular-nums">{formatNpr(d.totalPaisa)}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: d } }) => <StatusPill value={d.status} />,
      },
      {
        id: 'deadlineAt',
        header: 'Decide by',
        enableSorting: true,
        cell: ({ row: { original: d } }) =>
          undecided(d) && d.overdue ? (
            <Badge tone="danger" dot>
              Overdue
            </Badge>
          ) : (
            <span className="whitespace-nowrap text-muted-foreground">{when(d.deadlineAt)}</span>
          ),
      },
      {
        id: 'createdAt',
        header: 'Opened',
        enableSorting: true,
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: d } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(d.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const selected = list.data?.items.find((d) => d.id === params.open) ?? null;

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Disputes"
        description="Buyers who say the item didn't match. Decide within 15 days: refund the buyer or release to the seller."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          ...t,
          count: counts
            ? t.value === ''
              ? (counts.open ?? 0) + (counts.under_review ?? 0)
              : (counts[t.value] ?? 0)
            : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Order number or @shop…" />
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
          getRowId={(d) => d.id}
          selectedId={String(params.open) || null}
          onRowClick={(d) => set({ open: d.id })}
          empty={{ title: 'No disputes here', body: 'Try another tab or search.' }}
        />
      </TableCard>

      <DisputeSheet d={selected} onClose={() => set({ open: '' })} />
    </div>
  );
}

function DisputeSheet({ d, onClose }: { d: Dispute | null; onClose(): void }) {
  const confirm = useConfirm();
  const act = useAction<{ outcome: 'refund' | 'release'; note: string }>(
    ['admin-disputes', 'admin-orders', 'admin-order'],
    'Dispute decided',
    (body) => api(`/admin/disputes/${d?.id}/decision`, { method: 'POST', json: body }),
  );

  const decide = async (outcome: 'refund' | 'release') => {
    const refund = outcome === 'refund';
    const res = await confirm({
      title: refund ? 'Refund the buyer?' : 'Release payment to the seller?',
      body: refund
        ? `${formatNpr(d?.totalPaisa ?? 0)} goes back to the buyer. This closes the dispute.`
        : `${formatNpr(d?.totalPaisa ?? 0)} is paid out to @${d?.seller.handle}. This closes the dispute.`,
      confirmLabel: refund ? 'Refund buyer' : 'Release to seller',
      danger: refund,
      note: {
        label: refund ? 'Why is the buyer right?' : 'Why does the item match the clip?',
        placeholder: 'At least 5 characters. Both sides see this.',
        required: true,
        min: 5,
      },
    });
    if (res) act.mutate({ outcome, note: res.note }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open={Boolean(d)}
      onClose={onClose}
      size="lg"
      title={d ? `Dispute on ${d.orderNumber}` : 'Dispute'}
      description={
        d ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill value={d.status} />
            {undecided(d) && d.overdue && (
              <Badge tone="danger" dot>
                Overdue
              </Badge>
            )}
          </span>
        ) : undefined
      }
      footer={
        d && undecided(d) ? (
          <>
            <Button variant="danger" loading={act.isPending} onClick={() => decide('refund')}>
              Refund buyer
            </Button>
            <Button variant="success" loading={act.isPending} onClick={() => decide('release')}>
              Release to seller
            </Button>
          </>
        ) : undefined
      }
    >
      {d && (
        <div className="space-y-1">
          <DetailList
            items={[
              [
                'Order',
                <Link key="o" href={`/orders?open=${d.orderId}`} className="text-primary hover:underline">
                  {d.orderNumber}
                </Link>,
              ],
              [
                'Shop',
                <Link key="s" href={`/sellers?open=${d.seller.id}`} className="text-primary hover:underline">
                  @{d.seller.handle}
                </Link>,
              ],
              [
                'Total',
                <span key="t" className="tabular-nums">
                  {formatNpr(d.totalPaisa)}
                </span>,
              ],
              ['Opened', when(d.createdAt)],
              [
                'Decide by',
                <span key="by" className={undecided(d) && d.overdue ? 'text-danger' : undefined}>
                  {when(d.deadlineAt)} · {ago(d.deadlineAt)}
                </span>,
              ],
              ...(d.decidedAt ? ([['Decided', when(d.decidedAt)]] as [string, ReactNode][]) : []),
            ]}
          />

          <SectionTitle>Buyer · {humanize(d.reason)}</SectionTitle>
          <p className="whitespace-pre-wrap text-sm">{d.description}</p>

          <SectionTitle>Seller response</SectionTitle>
          <p className="whitespace-pre-wrap text-sm">
            {d.sellerResponse ?? <span className="text-muted-foreground">No response yet.</span>}
          </p>

          {d.decisionNote && (
            <>
              <SectionTitle>Decision note</SectionTitle>
              <p className="whitespace-pre-wrap text-sm">{d.decisionNote}</p>
            </>
          )}

          <SectionTitle>Evidence ({d.evidence.length})</SectionTitle>
          {d.evidence.length === 0 ? (
            <p className="text-sm text-muted-foreground">No clips.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {d.evidence.map((e, i) => (
                <figure key={e.id} className="space-y-1">
                  <video
                    src={e.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="aspect-[9/16] w-full rounded-card bg-bg object-cover"
                  />
                  <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Clip {i + 1} {seconds(e.durationMs) && `· ${seconds(e.durationMs)}`}
                    </span>
                    {e.status !== 'ready' && <StatusPill value={e.status} />}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
