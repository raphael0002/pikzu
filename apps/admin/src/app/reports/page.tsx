'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, type ReactNode } from 'react';
import {
  DataTable,
  FilterBar,
  FilterSelect,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Button, DetailList, PageHeader, SectionTitle, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

type Target = 'listing' | 'seller' | 'user' | 'message';
interface Report {
  id: string;
  reporterUserId: string;
  targetType: Target;
  targetId: string;
  reason: string;
  details: string | null;
  status: 'open' | 'actioned' | 'dismissed';
  handledByUserId: string | null;
  handledAt: string | null;
  createdAt: string;
}

type Action = 'dismiss' | 'remove_listing' | 'suspend_seller' | 'ban_user';
const ACTIONS: { action: Action; label: string; body: string; danger: boolean; only?: Target }[] = [
  { action: 'dismiss', label: 'Dismiss', body: 'Nothing happens to the target.', danger: false },
  {
    action: 'remove_listing',
    label: 'Remove listing',
    body: 'The listing comes off Pikzu.',
    danger: true,
    only: 'listing',
  },
  {
    action: 'suspend_seller',
    label: 'Suspend seller',
    body: 'The shop behind this target is suspended.',
    danger: true,
  },
  { action: 'ban_user', label: 'Ban user', body: 'The account behind this target is banned.', danger: true },
];

const TABS = [
  { value: '', label: 'Open' },
  { value: 'actioned', label: 'Actioned' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];
const TARGETS: Target[] = ['listing', 'seller', 'user', 'message'];
const FILTERS = ['status', 'targetType'];

export default function ReportsPage() {
  const { params, set, reset } = useTableParams({ status: '', targetType: '', open: '' });
  const list = usePaged<Report>('admin-reports', '/admin/reports', params, FILTERS);
  const counts = list.data?.counts;

  const columns = useMemo<ColumnDef<Report>[]>(
    () => [
      {
        id: 'reason',
        header: 'Reason',
        cell: ({ row: { original: r } }) => (
          <div>
            <span className="font-medium">{humanize(r.reason)}</span>
            <span className="block text-xs text-muted-foreground">{humanize(r.targetType)}</span>
          </div>
        ),
      },
      {
        id: 'details',
        header: 'Details',
        meta: { className: 'hidden md:table-cell max-w-[360px]' },
        cell: ({ row: { original: r } }) => (
          <span className="block truncate text-muted-foreground">{r.details || '—'}</span>
        ),
      },
      {
        id: 'target',
        header: 'Target',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: r } }) => (
          <span className="font-mono text-xs text-muted-foreground">{r.targetId.slice(0, 8)}</span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: r } }) => <StatusPill value={r.status} />,
      },
      {
        id: 'createdAt',
        header: 'Reported',
        enableSorting: true,
        cell: ({ row: { original: r } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(r.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const selected = list.data?.items.find((r) => r.id === params.open) ?? null;

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Reports"
        description="What people flagged: listings, shops, accounts and messages."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          ...t,
          count: counts ? (t.value === '' ? (counts.open ?? 0) : (counts[t.value] ?? 0)) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q || params.targetType)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Search reports…" />
        <FilterSelect
          label="Targets"
          value={String(params.targetType)}
          onChange={(v) => set({ targetType: v })}
          options={TARGETS}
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
          getRowId={(r) => r.id}
          selectedId={String(params.open) || null}
          onRowClick={(r) => set({ open: r.id })}
          empty={{ title: 'No reports here', body: 'Try another tab, target or search.' }}
        />
      </TableCard>

      <ReportSheet r={selected} onClose={() => set({ open: '' })} />
    </div>
  );
}

function ReportSheet({ r, onClose }: { r: Report | null; onClose(): void }) {
  const confirm = useConfirm();
  const act = useAction<{ action: Action; note: string }>(['admin-reports'], 'Report resolved', (body) =>
    api(`/admin/reports/${r?.id}/resolve`, { method: 'POST', json: body }),
  );

  const run = async (a: (typeof ACTIONS)[number]) => {
    const res = await confirm({
      title: `${a.label}?`,
      body: a.body,
      confirmLabel: a.label,
      danger: a.danger,
      note: { label: 'Note (audited)', required: true },
    });
    if (res) act.mutate({ action: a.action, note: res.note }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open={Boolean(r)}
      onClose={onClose}
      title={r ? `${humanize(r.reason)} · ${r.targetType}` : 'Report'}
      description={r ? <StatusPill value={r.status} /> : undefined}
      footer={
        r?.status === 'open' ? (
          <>
            {ACTIONS.filter((a) => !a.only || a.only === r.targetType).map((a) => (
              <Button
                key={a.action}
                variant={a.danger ? 'danger' : 'secondary'}
                loading={act.isPending}
                onClick={() => run(a)}
              >
                {a.label}
              </Button>
            ))}
          </>
        ) : undefined
      }
    >
      {r && (
        <div className="space-y-1">
          <DetailList
            items={[
              ['Reason', humanize(r.reason)],
              ['Target', humanize(r.targetType)],
              [
                'Target ID',
                <span key="t" className="select-all font-mono text-xs">
                  {r.targetId}
                </span>,
              ],
              [
                'Reporter',
                <span key="u" className="select-all font-mono text-xs">
                  {r.reporterUserId}
                </span>,
              ],
              ['Reported', when(r.createdAt)],
              ...(r.handledAt
                ? ([
                    ['Handled', when(r.handledAt)],
                    [
                      'Handled by',
                      <span key="h" className="font-mono text-xs">
                        {r.handledByUserId ?? '—'}
                      </span>,
                    ],
                  ] as [string, ReactNode][])
                : []),
            ]}
          />
          <SectionTitle>Details</SectionTitle>
          <p className="whitespace-pre-wrap text-sm">
            {r.details || <span className="text-muted-foreground">No details given.</span>}
          </p>
        </div>
      )}
    </Sheet>
  );
}
