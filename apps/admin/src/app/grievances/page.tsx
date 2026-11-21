'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet } from '@/components/overlay';
import {
  Badge,
  Button,
  DetailList,
  Field,
  PageHeader,
  SectionTitle,
  StatusPill,
  Textarea,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { ago, day, humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Grievance {
  id: string;
  userId: string;
  orderId: string | null;
  category: string;
  description: string;
  status: 'open' | 'responded' | 'closed';
  dueAt: string;
  response: string | null;
  respondedByUserId: string | null;
  respondedAt: string | null;
  createdAt: string;
  overdue: boolean;
}

const TABS = [
  { value: '', label: 'Open', key: 'open' },
  { value: 'responded', label: 'Responded', key: 'responded' },
  { value: 'closed', label: 'Closed', key: 'closed' },
  { value: 'all', label: 'All', key: 'all' },
];
const FILTERS = ['status'];

/** ICT minimum standards: a recorded response to every complaint within 15 days. */
export default function GrievancesPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Grievance>('admin-grievances', '/admin/grievances', params, FILTERS);
  const counts = list.data?.counts;

  const columns = useMemo<ColumnDef<Grievance>[]>(
    () => [
      {
        id: 'category',
        header: 'Complaint',
        meta: { className: 'max-w-[360px]' },
        cell: ({ row: { original: g } }) => (
          <div className="min-w-0">
            <span className="block font-medium">{humanize(g.category)}</span>
            <span className="block truncate text-xs text-muted-foreground">{g.description}</span>
          </div>
        ),
      },
      {
        id: 'order',
        header: 'Order',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: g } }) =>
          g.orderId ? (
            <span className="font-mono text-xs text-muted-foreground">{g.orderId.slice(0, 8)}</span>
          ) : (
            '—'
          ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: g } }) => <StatusPill value={g.status} />,
      },
      {
        id: 'dueAt',
        header: 'Respond by',
        enableSorting: true,
        cell: ({ row: { original: g } }) =>
          g.status === 'open' && g.overdue ? (
            <Badge tone="danger" dot>
              Overdue
            </Badge>
          ) : (
            <span className="whitespace-nowrap text-muted-foreground">{day(g.dueAt)}</span>
          ),
      },
      {
        id: 'createdAt',
        header: 'Filed',
        enableSorting: true,
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: g } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(g.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const selected = list.data?.items.find((g) => g.id === params.open) ?? null;

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Grievance desk"
        description="Formal complaints. Every one needs a recorded response within 15 days."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          value: t.value,
          label: t.label,
          count: counts ? (counts[t.key] ?? 0) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Search complaints…" />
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
          getRowId={(g) => g.id}
          selectedId={String(params.open) || null}
          onRowClick={(g) => set({ open: g.id })}
          empty={{ title: 'No complaints here', body: 'Try another tab or search.' }}
        />
      </TableCard>

      <GrievanceSheet g={selected} onClose={() => set({ open: '' })} />
    </div>
  );
}

function GrievanceSheet({ g, onClose }: { g: Grievance | null; onClose(): void }) {
  // Draft belongs to one complaint: switching rows starts empty.
  const [draft, setDraft] = useState({ id: '', text: '' });
  const response = draft.id === g?.id ? draft.text : '';
  const act = useAction<string>(['admin-grievances'], 'Response sent', (text) =>
    api(`/admin/grievances/${g?.id}/respond`, { method: 'POST', json: { response: text } }),
  );
  const canRespond = g?.status === 'open';
  const ok = response.trim().length >= 5;
  const send = () => ok && act.mutate(response.trim(), { onSuccess: onClose });

  return (
    <Sheet
      open={Boolean(g)}
      onClose={onClose}
      title={g ? humanize(g.category) : 'Complaint'}
      description={
        g ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill value={g.status} />
            {g.status === 'open' && g.overdue && (
              <Badge tone="danger" dot>
                Overdue
              </Badge>
            )}
          </span>
        ) : undefined
      }
      footer={
        canRespond ? (
          <Button loading={act.isPending} disabled={!ok} onClick={send}>
            Send response
          </Button>
        ) : undefined
      }
    >
      {g && (
        <div className="space-y-1">
          <DetailList
            items={[
              ['Filed', when(g.createdAt)],
              [
                'Respond by',
                <span key="d" className={g.status === 'open' && g.overdue ? 'text-danger' : undefined}>
                  {day(g.dueAt)} · {ago(g.dueAt)}
                </span>,
              ],
              [
                'Order',
                g.orderId ? (
                  <Link key="o" href={`/orders?open=${g.orderId}`} className="text-primary hover:underline">
                    Open order
                  </Link>
                ) : (
                  'None'
                ),
              ],
              [
                'Customer',
                <span key="u" className="select-all font-mono text-xs">
                  {g.userId}
                </span>,
              ],
              ...(g.respondedAt ? ([['Responded', when(g.respondedAt)]] as [string, ReactNode][]) : []),
            ]}
          />

          <SectionTitle>Complaint</SectionTitle>
          <p className="whitespace-pre-wrap text-sm">{g.description}</p>

          {g.response && (
            <>
              <SectionTitle>Our response</SectionTitle>
              <p className="whitespace-pre-wrap text-sm">{g.response}</p>
            </>
          )}

          {canRespond && (
            <form
              className="pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <Field
                label="Response to the customer"
                hint="They're notified. At least 5 characters; saved to the audit log."
              >
                <Textarea
                  value={response}
                  maxLength={2000}
                  rows={6}
                  onChange={(e) => setDraft({ id: g.id, text: e.target.value })}
                  placeholder="What we found and what happens next"
                />
              </Field>
            </form>
          )}
        </div>
      )}
    </Sheet>
  );
}
