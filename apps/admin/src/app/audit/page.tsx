'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { X } from 'lucide-react';
import { useMemo } from 'react';
import {
  DataTable,
  DateRangeFilter,
  FilterBar,
  FilterSelect,
  SearchInput,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet } from '@/components/overlay';
import { Alert, Button, DetailList, PageHeader, SectionTitle } from '@/components/kit';
import { errorMessage } from '@/lib/api';
import { humanize, when } from '@/lib/format';
import { usePaged } from '@/lib/hooks';

interface AuditItem {
  id: number;
  action: string;
  targetType: string;
  targetId: string;
  metadata: unknown;
  ip: string | null;
  at: string;
  actor: { id: string; name?: string; email?: string } | null;
}

/** Target types written by the API (free text server-side; this list just feeds the filter). */
const TARGET_TYPES = [
  'announcement',
  'banner',
  'category',
  'cod_remittance',
  'courier',
  'dispute',
  'grievance',
  'hashtag',
  'listing',
  'message',
  'order',
  'payout',
  'platform',
  'refund',
  'seller',
  'support_ticket',
  'user',
];
const FILTERS = ['action', 'targetType', 'targetId', 'actorId', 'from', 'to'];

const actorName = (a: AuditItem['actor']) => (a ? (a.name ?? a.email ?? a.id) : 'System');

/** Append-only record of staff actions (kept 5 years). */
export default function AuditPage() {
  const { params, set, reset } = useTableParams({
    action: '',
    targetType: '',
    targetId: '',
    actorId: '',
    from: '',
    to: '',
    open: '',
  });
  const list = usePaged<AuditItem>('admin-audit', '/admin/audit-log', params, FILTERS);

  const columns = useMemo<ColumnDef<AuditItem>[]>(
    () => [
      {
        id: 'at',
        header: 'When',
        enableSorting: true,
        cell: ({ row: { original: i } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(i.at)}</span>
        ),
      },
      {
        id: 'actor',
        header: 'Who',
        cell: ({ row: { original: i } }) => (
          <div className="min-w-0">
            <span className="block max-w-48 truncate">{actorName(i.actor)}</span>
            {i.actor?.email && i.actor.name && (
              <span className="block max-w-48 truncate text-xs text-muted-foreground">{i.actor.email}</span>
            )}
          </div>
        ),
      },
      {
        id: 'action',
        header: 'Action',
        cell: ({ row: { original: i } }) => <span className="font-mono text-[13px]">{i.action}</span>,
      },
      {
        id: 'target',
        header: 'Target',
        meta: { className: 'hidden md:table-cell max-w-[280px]' },
        cell: ({ row: { original: i } }) => (
          <span className="block truncate font-mono text-xs text-muted-foreground">
            {i.targetType}/{i.targetId}
          </span>
        ),
      },
      {
        id: 'ip',
        header: 'IP',
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: i } }) => (
          <span className="font-mono text-xs text-muted-foreground">{i.ip ?? '—'}</span>
        ),
      },
    ],
    [],
  );

  const filtered = FILTERS.some((f) => params[f]) || Boolean(params.q);
  const open = list.data?.items.find((i) => String(i.id) === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Audit log"
        description="Every staff action, newest first. Kept for 5 years and can't be edited."
      />

      <FilterBar active={filtered} onReset={reset}>
        <SearchInput
          value={params.q}
          onChange={(q) => set({ q })}
          placeholder="Action, target or staff name"
        />
        <SearchInput
          className="sm:max-w-56"
          value={String(params.action)}
          onChange={(action) => set({ action })}
          placeholder="Action starts with, e.g. payout."
        />
        <FilterSelect
          label="Targets"
          value={String(params.targetType)}
          onChange={(v) => set({ targetType: v })}
          options={TARGET_TYPES.map((t) => ({ value: t, label: humanize(t) }))}
        />
        <DateRangeFilter from={String(params.from)} to={String(params.to)} onChange={(r) => set(r)} />
        {params.targetId && (
          <Button variant="secondary" size="sm" icon={X} onClick={() => set({ targetId: '' })}>
            Target {String(params.targetId).slice(0, 12)}
          </Button>
        )}
        {params.actorId && (
          <Button variant="secondary" size="sm" icon={X} onClick={() => set({ actorId: '' })}>
            One staff member
          </Button>
        )}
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
          getRowId={(i) => String(i.id)}
          selectedId={String(params.open) || null}
          onRowClick={(i) => set({ open: String(i.id) })}
          empty={{ title: 'No entries match', body: 'Try another filter or date range.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(params.open)}
        onClose={() => set({ open: '' })}
        size="lg"
        title={open ? <span className="font-mono">{open.action}</span> : 'Audit entry'}
        description={open ? when(open.at) : undefined}
      >
        {open ? (
          <div className="space-y-1">
            <DetailList
              items={[
                ['Who', actorName(open.actor)],
                ...(open.actor?.email ? ([['Email', open.actor.email]] as [string, string][]) : []),
                [
                  'Target',
                  <span key="v" className="font-mono text-xs">{`${open.targetType}/${open.targetId}`}</span>,
                ],
                [
                  'IP',
                  <span key="v" className="font-mono text-xs">
                    {open.ip ?? '—'}
                  </span>,
                ],
                ['At', new Date(open.at).toLocaleString('en-GB')],
                [
                  'Entry',
                  <span key="v" className="font-mono text-xs">
                    #{open.id}
                  </span>,
                ],
              ]}
            />
            <div className="flex flex-wrap gap-2 pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => set({ targetType: open.targetType, targetId: open.targetId, open: '' })}
              >
                All entries for this target
              </Button>
              {open.actor && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => set({ actorId: open.actor!.id, open: '' })}
                >
                  All by {actorName(open.actor)}
                </Button>
              )}
            </div>
            <SectionTitle>Details</SectionTitle>
            <pre className="max-h-[50dvh] overflow-auto rounded-control border border-border bg-surface-2 p-3 font-mono text-xs leading-relaxed">
              {JSON.stringify(open.metadata ?? null, null, 2)}
            </pre>
          </div>
        ) : (
          !list.isFetching && <Alert>This entry isn&apos;t on the current page.</Alert>
        )}
      </Sheet>
    </div>
  );
}
