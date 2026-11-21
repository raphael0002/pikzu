'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink, FileText } from 'lucide-react';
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
import { Button, DetailList, PageHeader, SectionTitle, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Submission {
  id: string;
  userId: string;
  status: 'pending' | 'verified' | 'rejected';
  legalName: string;
  idType: string;
  idNumber: string;
  documents: string[];
  submittedAt: string;
}

const TABS = [
  { value: '', label: 'Pending', key: 'pending' },
  { value: 'verified', label: 'Verified', key: 'verified' },
  { value: 'rejected', label: 'Rejected', key: 'rejected' },
  { value: 'all', label: 'All', key: 'all' },
];
const FILTERS = ['status'];

const isPdf = (url: string) => {
  try {
    return new URL(url, 'http://x').pathname.toLowerCase().endsWith('.pdf');
  } catch {
    return false;
  }
};

export default function KycPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Submission>('admin-kyc', '/admin/kyc', params, FILTERS);
  const counts = list.data?.counts;

  const columns = useMemo<ColumnDef<Submission>[]>(
    () => [
      {
        id: 'name',
        header: 'Legal name',
        cell: ({ row: { original: s } }) => <span className="font-medium">{s.legalName}</span>,
      },
      {
        id: 'idType',
        header: 'ID',
        cell: ({ row: { original: s } }) => humanize(s.idType),
      },
      {
        id: 'idNumber',
        header: 'ID number',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: s } }) => <span className="font-mono text-xs">{s.idNumber}</span>,
      },
      {
        id: 'documents',
        header: 'Files',
        meta: { align: 'right', className: 'hidden sm:table-cell' },
        cell: ({ row: { original: s } }) => (
          <span className="tabular-nums text-muted-foreground">{s.documents.length}</span>
        ),
      },
      {
        id: 'createdAt',
        header: 'Submitted',
        enableSorting: true,
        cell: ({ row: { original: s } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(s.submittedAt)}</span>
        ),
      },
    ],
    [],
  );

  const selected = list.data?.items.find((s) => s.id === params.open) ?? null;
  const decidable = selected?.status === 'pending';

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="KYC review"
        description="Identity documents sellers sent in. Check them against the details, then decide."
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
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Email, name or @shop…" />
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
          getRowId={(s) => s.id}
          selectedId={String(params.open) || null}
          onRowClick={(s) => set({ open: s.id })}
          empty={{ title: 'Nothing to review', body: 'Try another tab or search.' }}
        />
      </TableCard>

      <KycSheet
        s={selected}
        status={decidable ? null : (selected?.status ?? null)}
        onClose={() => set({ open: '' })}
      />
    </div>
  );
}

function KycSheet({ s, status, onClose }: { s: Submission | null; status: string | null; onClose(): void }) {
  const confirm = useConfirm();
  const act = useAction<{ decision: 'approve' | 'reject'; note?: string }>(
    ['admin-kyc'],
    'KYC decision saved',
    (body) => api(`/admin/kyc/${s?.id}/decision`, { method: 'POST', json: body }),
  );

  const decide = async (decision: 'approve' | 'reject') => {
    const reject = decision === 'reject';
    const res = await confirm({
      title: reject ? 'Reject these documents?' : `Verify ${s?.legalName}?`,
      body: reject
        ? 'The seller sees your reason and can send new documents.'
        : 'The seller becomes KYC verified.',
      confirmLabel: reject ? 'Reject' : 'Approve',
      danger: reject,
      note: reject ? { label: 'Reason (shown to the seller)', required: true } : { label: 'Note (optional)' },
    });
    if (res) act.mutate({ decision, ...(res.note ? { note: res.note } : {}) }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open={Boolean(s)}
      onClose={onClose}
      size="lg"
      title={s?.legalName ?? 'KYC submission'}
      description={
        status ? <StatusPill value={status} /> : s ? `Submitted ${when(s.submittedAt)}` : undefined
      }
      footer={
        s && !status ? (
          <>
            <Button variant="danger" loading={act.isPending} onClick={() => decide('reject')}>
              Reject
            </Button>
            <Button variant="success" loading={act.isPending} onClick={() => decide('approve')}>
              Approve
            </Button>
          </>
        ) : undefined
      }
    >
      {s && (
        <div className="space-y-1">
          <DetailList
            items={[
              ['Legal name', s.legalName],
              ['ID type', humanize(s.idType)],
              [
                'ID number',
                <span key="n" className="select-all font-mono">
                  {s.idNumber}
                </span>,
              ],
              [
                'User ID',
                <span key="u" className="select-all font-mono text-xs">
                  {s.userId}
                </span>,
              ],
              ['Submitted', when(s.submittedAt)],
            ]}
          />

          <SectionTitle>Documents ({s.documents.length})</SectionTitle>
          {s.documents.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No readable documents. Ask the seller to submit again.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {s.documents.map((url, i) =>
              isPdf(url) ? (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-card border border-border bg-surface-2 text-sm text-muted-foreground hover:text-text"
                >
                  <FileText className="size-8" aria-hidden />
                  Document {i + 1} (PDF) — open
                </a>
              ) : (
                <figure key={url} className="overflow-hidden rounded-card border border-border bg-surface-2">
                  <a href={url} target="_blank" rel="noreferrer noopener" title="Open full size">
                    <img src={url} alt={`Document ${i + 1}`} className="aspect-[4/3] w-full object-contain" />
                  </a>
                  <figcaption className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
                    Document {i + 1}
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-text"
                    >
                      Full size <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  </figcaption>
                </figure>
              ),
            )}
          </div>
          <p className="pt-2 text-xs text-muted-foreground">
            Links expire after 10 minutes; reopen the page to refresh them.
          </p>
        </div>
      )}
    </Sheet>
  );
}
