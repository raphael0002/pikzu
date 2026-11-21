'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ImageOff } from 'lucide-react';
import { useMemo } from 'react';
import {
  DataTable,
  FilterBar,
  pageLocally,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
  type TableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Alert, Button, DetailList, PageHeader, SectionTitle, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { formatNpr, humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';

interface Row {
  id: string;
  title: string;
  status: string;
  moderationStatus: string;
  pricePaisa: number;
  viewCount: number;
  createdAt: string;
  images: string[];
  seller: { handle: string };
}

interface Tag {
  tag: string;
  count: number;
}

const STATUSES = ['', 'active', 'pending_review', 'draft', 'reserved', 'sold', 'removed'];
const FILTERS = ['status'];
const canTakeDown = (l: Row) => ['active', 'pending_review'].includes(l.status);

type SetParams = (patch: Partial<Record<string, string | number>>) => void;

/** Find any listing by title or @shop and take it down; clean up spammy hashtags. */
export default function ListingsPage() {
  const { params, set, reset } = useTableParams({ tab: '', status: '', open: '' });
  const hashtags = params.tab === 'hashtags';

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Listings"
        description={
          hashtags
            ? 'Most used first. Removing a tag takes it off every listing.'
            : 'Every listing on Pikzu. Search by title or @shop; open one to take it down.'
        }
      />
      <TabBar
        value={String(params.tab)}
        onChange={(tab) => set({ tab, status: '', q: '', sort: '', dir: '', open: '' })}
        tabs={[
          { value: '', label: 'Listings' },
          { value: 'hashtags', label: 'Hashtags' },
        ]}
      />
      {hashtags ? (
        <Hashtags params={params} set={set} reset={() => set({ q: '' })} />
      ) : (
        <Listings params={params} set={set} reset={reset} />
      )}
    </div>
  );
}

function Listings({ params, set, reset }: { params: TableParams; set: SetParams; reset(): void }) {
  const list = usePaged<Row>('admin-listings', '/admin/listings', params, FILTERS);
  const confirm = useConfirm();
  const down = useAction<{ id: string; reason: string }>(
    ['admin-listings'],
    'Listing taken down',
    ({ id, reason }) => api(`/admin/listings/${id}/take-down`, { method: 'POST', json: { reason } }),
  );
  const takeDown = async (l: Row) => {
    const res = await confirm({
      title: `Take down “${l.title}”?`,
      body: 'It comes off the feed and search at once.',
      confirmLabel: 'Take down',
      danger: true,
      note: { label: 'Reason (shown to the seller)', required: true },
    });
    if (res) down.mutate({ id: l.id, reason: res.note });
  };

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'title',
        header: 'Listing',
        meta: { className: 'max-w-[340px]' },
        cell: ({ row: { original: l } }) => (
          <div className="flex min-w-0 items-center gap-3">
            {l.images[0] ? (
              <img src={l.images[0]} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="size-10 shrink-0 rounded-lg bg-surface-2" />
            )}
            <div className="min-w-0">
              <span className="block truncate font-semibold">{l.title}</span>
              <span className="block text-xs text-muted-foreground">@{l.seller.handle}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: l } }) => <StatusPill value={l.status} />,
      },
      {
        id: 'moderation',
        header: 'Moderation',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: l } }) => <StatusPill value={l.moderationStatus} />,
      },
      {
        id: 'pricePaisa',
        header: 'Price',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: l } }) => <span className="tabular-nums">{formatNpr(l.pricePaisa)}</span>,
      },
      {
        id: 'viewCount',
        header: 'Views',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden md:table-cell' },
        cell: ({ row: { original: l } }) => (
          <span className="tabular-nums">{l.viewCount.toLocaleString()}</span>
        ),
      },
      {
        id: 'createdAt',
        header: 'Listed',
        enableSorting: true,
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: l } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(l.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const open = list.data?.items.find((l) => l.id === params.open);

  return (
    <>
      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={STATUSES.map((s) => ({
          value: s,
          label: s ? humanize(s) : 'All',
          count: counts ? (counts[s || 'all'] ?? 0) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Title or @shop" />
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
          getRowId={(l) => l.id}
          selectedId={String(params.open) || null}
          onRowClick={(l) => set({ open: l.id })}
          rowActions={(l) => [
            { label: 'Take down', danger: true, hidden: !canTakeDown(l), onSelect: () => takeDown(l) },
          ]}
          empty={{ title: 'No listings match', body: 'Try another status or search.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(params.open)}
        onClose={() => set({ open: '' })}
        size="lg"
        title={open?.title ?? 'Listing'}
        description={open ? `@${open.seller.handle}` : undefined}
        footer={
          open && canTakeDown(open) ? (
            <Button variant="danger" loading={down.isPending} onClick={() => takeDown(open)}>
              Take down
            </Button>
          ) : undefined
        }
      >
        {open ? (
          <div className="space-y-1">
            {open.images.length > 0 ? (
              <div className="scrollbar-none -mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1">
                {open.images.map((src) => (
                  <img
                    key={src}
                    src={src}
                    alt=""
                    className="h-48 shrink-0 snap-start rounded-control object-cover"
                  />
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center gap-2 rounded-control bg-surface-2 text-sm text-muted-foreground">
                <ImageOff className="size-4" aria-hidden /> No photos
              </div>
            )}
            <SectionTitle>Details</SectionTitle>
            <DetailList
              items={[
                ['Status', <StatusPill key="v" value={open.status} />],
                ['Moderation', <StatusPill key="v" value={open.moderationStatus} />],
                [
                  'Price',
                  <span key="v" className="tabular-nums">
                    {formatNpr(open.pricePaisa)}
                  </span>,
                ],
                [
                  'Views',
                  <span key="v" className="tabular-nums">
                    {open.viewCount.toLocaleString()}
                  </span>,
                ],
                ['Shop', `@${open.seller.handle}`],
                ['Listed', when(open.createdAt)],
                [
                  'ID',
                  <span key="v" className="font-mono text-xs">
                    {open.id}
                  </span>,
                ],
              ]}
            />
          </div>
        ) : (
          !list.isFetching && (
            <Alert>This listing isn&apos;t on the current page. Close and search for it.</Alert>
          )
        )}
      </Sheet>
    </>
  );
}

function Hashtags({ params, set, reset }: { params: TableParams; set: SetParams; reset(): void }) {
  const confirm = useConfirm();
  const tags = useQuery({ queryKey: ['admin-tags'], queryFn: () => api<Tag[]>('/admin/hashtags') });
  const drop = useAction<string>(['admin-tags', 'admin-listings'], 'Hashtag removed', (tag) =>
    api(`/admin/hashtags/${encodeURIComponent(tag)}`, { method: 'DELETE' }),
  );
  const remove = async (t: Tag) => {
    const res = await confirm({
      title: `Remove #${t.tag}?`,
      body: `It comes off ${t.count.toLocaleString()} listing${t.count === 1 ? '' : 's'}.`,
      confirmLabel: 'Remove tag',
      danger: true,
    });
    if (res) drop.mutate(t.tag);
  };

  const columns = useMemo<ColumnDef<Tag>[]>(
    () => [
      {
        id: 'tag',
        header: 'Hashtag',
        enableSorting: true,
        cell: ({ row: { original: t } }) => <span className="font-semibold">#{t.tag}</span>,
      },
      {
        id: 'count',
        header: 'Listings',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: t } }) => <span className="tabular-nums">{t.count.toLocaleString()}</span>,
      },
    ],
    [],
  );

  const page = pageLocally(tags.data, params, { search: (t) => t.tag });

  return (
    <div className="space-y-4">
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Find a tag" />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={page?.items}
          total={page?.total}
          params={params}
          setParams={set}
          loading={tags.isFetching}
          error={tags.isError ? errorMessage(tags.error) : undefined}
          getRowId={(t) => t.tag}
          rowActions={(t) => [
            { label: 'Remove from every listing', danger: true, onSelect: () => remove(t) },
          ]}
          empty={{ title: 'No hashtags', body: params.q ? 'Try another search.' : undefined }}
        />
      </TableCard>
    </div>
  );
}
