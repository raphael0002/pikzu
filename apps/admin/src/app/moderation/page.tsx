'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { ImageOff } from 'lucide-react';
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
import { Badge, Button, DetailList, PageHeader, SectionTitle, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { formatNpr, humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Case {
  id: string;
  status: 'pending' | 'flagged' | 'approved' | 'rejected';
  source: 'auto' | 'imei' | 'report';
  labels: string[];
  createdAt: string;
  listing: {
    id: string;
    title: string;
    description: string;
    pricePaisa: number;
    categorySlug: string;
    specs: Record<string, unknown>;
    proofCode: string;
    imeiCheckStatus: string | null;
    seller: { id: string; handle: string; displayName: string; completedOrders: number; kycStatus: string };
    media: { status: string; clipUrl: string; posterUrl: string | null } | null;
  };
}

const TABS = [
  { value: '', label: 'Open' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];
const FILTERS = ['status'];
const isOpen = (c: Case) => c.status === 'pending' || c.status === 'flagged';

/** Target: review flagged listings within 2 hours. Flagged (prohibited wording) first. */
export default function ModerationPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Case>('admin-moderation', '/admin/moderation', params, FILTERS);
  const counts = list.data?.counts;

  const columns = useMemo<ColumnDef<Case>[]>(
    () => [
      {
        id: 'listing',
        header: 'Listing',
        meta: { className: 'max-w-[320px]' },
        cell: ({ row: { original: c } }) => (
          <div className="flex min-w-0 items-center gap-3">
            {c.listing.media?.posterUrl ? (
              <img
                src={c.listing.media.posterUrl}
                alt=""
                className="h-12 w-9 shrink-0 rounded-md bg-surface-2 object-cover"
              />
            ) : (
              <span className="flex h-12 w-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted-foreground">
                <ImageOff className="size-4" aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <span className="block truncate font-medium">{c.listing.title}</span>
              <span className="block truncate text-xs text-muted-foreground">@{c.listing.seller.handle}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'labels',
        header: 'Labels',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: c } }) => (
          <div className="flex flex-wrap gap-1">
            {c.source === 'imei' && <Badge tone="info">IMEI check</Badge>}
            {c.labels.slice(0, 2).map((l) => (
              <Badge key={l} tone={c.status === 'flagged' ? 'danger' : 'warning'}>
                {l}
              </Badge>
            ))}
            {c.labels.length > 2 && (
              <span className="text-xs text-muted-foreground">+{c.labels.length - 2}</span>
            )}
          </div>
        ),
      },
      {
        id: 'price',
        header: 'Price',
        meta: { align: 'right', className: 'hidden lg:table-cell' },
        cell: ({ row: { original: c } }) => (
          <span className="tabular-nums">{formatNpr(c.listing.pricePaisa)}</span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: c } }) => <StatusPill value={c.status} />,
      },
      {
        id: 'createdAt',
        header: 'Queued',
        enableSorting: true,
        cell: ({ row: { original: c } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(c.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const selected = list.data?.items.find((c) => c.id === params.open) ?? null;

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Moderation"
        description="Listings held for review. Flagged ones first; aim to decide within 2 hours."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          ...t,
          count: counts
            ? t.value === ''
              ? (counts.pending ?? 0) + (counts.flagged ?? 0)
              : t.value === 'all'
                ? counts.all
                : (counts[t.value] ?? 0)
            : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Listing title or @shop…" />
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
          getRowId={(c) => c.id}
          selectedId={String(params.open) || null}
          onRowClick={(c) => set({ open: c.id })}
          empty={{ title: 'Queue is empty', body: 'Nothing waits for review here.' }}
        />
      </TableCard>

      <CaseSheet c={selected} onClose={() => set({ open: '' })} />
    </div>
  );
}

function CaseSheet({ c, onClose }: { c: Case | null; onClose(): void }) {
  const confirm = useConfirm();
  const act = useAction<{ decision: 'approve' | 'reject'; note?: string; imeiResult?: 'clear' | 'blocked' }>(
    ['admin-moderation'],
    'Decision saved',
    (body) => api(`/admin/moderation/${c?.id}/decision`, { method: 'POST', json: body }),
  );

  const decide = async (decision: 'approve' | 'reject', imeiResult?: 'clear' | 'blocked') => {
    const reject = decision === 'reject';
    const res = await confirm({
      title:
        imeiResult === 'blocked'
          ? 'Device is blocked in MDMS?'
          : reject
            ? 'Reject this listing?'
            : 'Approve this listing?',
      body: reject
        ? 'The seller sees your reason and the listing stays off the feed.'
        : 'The listing goes live in the feed.',
      confirmLabel: reject ? 'Reject' : 'Approve',
      danger: reject,
      note: reject
        ? { label: 'Reason shown to the seller', required: true }
        : { label: 'Note (optional)', placeholder: 'Anything worth keeping in the audit log' },
    });
    if (!res) return;
    act.mutate(
      { decision, ...(res.note ? { note: res.note } : {}), ...(imeiResult ? { imeiResult } : {}) },
      { onSuccess: onClose },
    );
  };

  const l = c?.listing;
  const specs = l ? Object.entries(l.specs ?? {}) : [];
  return (
    <Sheet
      open={Boolean(c)}
      onClose={onClose}
      size="lg"
      title={l?.title ?? 'Listing'}
      description={
        c ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill value={c.status} />
            <span>
              {c.source === 'imei' ? 'IMEI check' : c.source === 'report' ? 'From a report' : 'Auto check'} ·
              queued {when(c.createdAt)}
            </span>
          </span>
        ) : undefined
      }
      footer={
        c && isOpen(c) ? (
          c.source === 'imei' ? (
            <>
              <Button variant="danger" loading={act.isPending} onClick={() => decide('reject', 'blocked')}>
                MDMS blocked — reject
              </Button>
              <Button variant="success" loading={act.isPending} onClick={() => decide('approve', 'clear')}>
                MDMS clear — approve
              </Button>
            </>
          ) : (
            <>
              <Button variant="danger" loading={act.isPending} onClick={() => decide('reject')}>
                Reject
              </Button>
              <Button variant="success" loading={act.isPending} onClick={() => decide('approve')}>
                Approve
              </Button>
            </>
          )
        ) : undefined
      }
    >
      {c && l && (
        <div className="space-y-1">
          <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
            {l.media?.clipUrl ? (
              <video
                key={l.media.clipUrl}
                src={l.media.clipUrl}
                poster={l.media.posterUrl ?? undefined}
                controls
                muted
                playsInline
                className="aspect-[9/16] w-full max-w-[240px] rounded-card bg-bg object-cover"
              />
            ) : l.media?.posterUrl ? (
              <img
                src={l.media.posterUrl}
                alt=""
                className="aspect-[9/16] w-full max-w-[240px] rounded-card object-cover"
              />
            ) : (
              <div className="flex aspect-[9/16] w-full max-w-[240px] items-center justify-center rounded-card bg-surface-2 text-sm text-muted-foreground">
                No clip
              </div>
            )}
            <div className="min-w-0 space-y-3">
              {c.labels.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {c.labels.map((x) => (
                    <Badge key={x} tone={c.status === 'flagged' ? 'danger' : 'warning'}>
                      {x}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="rounded-control border border-border bg-surface-2 px-3 py-2.5">
                <p className="text-xs text-muted-foreground">Proof code to look for in the clip</p>
                <p className="font-mono text-2xl font-semibold tracking-wider">{l.proofCode}</p>
              </div>
              <DetailList
                items={[
                  [
                    'Price',
                    <span key="p" className="tabular-nums">
                      {formatNpr(l.pricePaisa)}
                    </span>,
                  ],
                  ['Category', l.categorySlug],
                  [
                    'IMEI check',
                    !l.imeiCheckStatus || l.imeiCheckStatus === 'not_required' ? (
                      'Not needed'
                    ) : (
                      <StatusPill
                        key="i"
                        value={l.imeiCheckStatus}
                        tones={{ clear: 'success', blocked: 'danger' }}
                      />
                    ),
                  ],
                  ['Clip', l.media ? <StatusPill key="m" value={l.media.status} /> : 'None'],
                ]}
              />
            </div>
          </div>

          <SectionTitle>Description</SectionTitle>
          <p className="whitespace-pre-wrap text-sm">
            {l.description || <span className="text-muted-foreground">No description</span>}
          </p>

          {specs.length > 0 && (
            <>
              <SectionTitle>Specs</SectionTitle>
              <DetailList
                items={specs.map(([k, v]) => [
                  humanize(k),
                  typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v),
                ])}
              />
            </>
          )}

          <SectionTitle>Seller</SectionTitle>
          <DetailList
            items={[
              [
                'Shop',
                <Link key="s" href={`/sellers?open=${l.seller.id}`} className="text-primary hover:underline">
                  {l.seller.displayName} (@{l.seller.handle})
                </Link>,
              ],
              [
                'Completed sales',
                <span key="c" className="tabular-nums">
                  {l.seller.completedOrders}
                </span>,
              ],
              ['KYC', <StatusPill key="k" value={l.seller.kycStatus} />],
            ]}
          />
        </div>
      )}
    </Sheet>
  );
}
