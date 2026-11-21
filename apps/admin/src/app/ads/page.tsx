'use client';

import type { ColumnDef } from '@tanstack/react-table';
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
import { formatNpr, humanize, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';
import { Announcements } from './announcements';
import { Banners } from './banners';

const SECTIONS = [
  { value: 'boosts', label: 'Boosts' },
  { value: 'banners', label: 'Banners' },
  { value: 'announcements', label: 'Announcements' },
];

const DESCRIPTION: Record<string, string> = {
  boosts: 'Listings sellers paid to boost. Approving starts the boost now; it shows as Sponsored in feeds.',
  banners: 'Sponsor and promo banners on Explore, grids, search and category pages.',
  announcements:
    'Popup cards on the web and in the app: notices, promos, deals and celebrations, on a schedule.',
};

/** Paid boosts, sponsor/promo banners and announcement popups. Sections live in `?tab=`. */
export default function AdsPage() {
  const { params, set } = useTableParams({ tab: 'boosts' });
  const tab = SECTIONS.some((s) => s.value === params.tab) ? String(params.tab) : 'boosts';

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader title="Ads & announcements" description={DESCRIPTION[tab]} />
      <TabBar
        value={tab}
        // Each section has its own filters; start it clean.
        onChange={(v) =>
          set({ tab: v, q: '', status: '', placement: '', kind: '', open: '', sort: '', dir: '', size: '' })
        }
        tabs={SECTIONS}
      />
      {tab === 'boosts' && <Boosts />}
      {tab === 'banners' && <Banners />}
      {tab === 'announcements' && <Announcements />}
    </div>
  );
}

/* ───────────────────────── Boosts ───────────────────────── */

interface Boost {
  id: string;
  tier: string;
  hours: number;
  amountPaisa: number;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  impressions: number;
  reviewNote: string | null;
  createdAt: string;
  listing: { id: string; title: string; seller: { handle: string } };
}

/** '' = the API default, the review queue. */
const BOOST_TABS = [
  { value: '', label: 'To review', key: 'pending_review' },
  { value: 'active', label: 'Running', key: 'active' },
  { value: 'pending_payment', label: 'Awaiting payment', key: 'pending_payment' },
  { value: 'rejected', label: 'Rejected', key: 'rejected' },
  { value: 'expired', label: 'Ended', key: 'expired' },
  { value: 'cancelled', label: 'Cancelled', key: 'cancelled' },
  { value: 'all', label: 'All', key: 'all' },
];

function Boosts() {
  const { params, set, reset } = useTableParams({ tab: 'boosts', status: '', open: '' });
  const list = usePaged<Boost>('admin-boosts', '/admin/ads/boosts', params, ['status']);
  const review = useReview();

  const columns = useMemo<ColumnDef<Boost>[]>(
    () => [
      {
        id: 'listing',
        header: 'Listing',
        meta: { className: 'max-w-[280px]' },
        cell: ({ row: { original: b } }) => (
          <div className="min-w-0">
            <span className="block truncate font-medium">{b.listing.title}</span>
            <span className="block text-xs text-muted-foreground">@{b.listing.seller.handle}</span>
          </div>
        ),
      },
      {
        id: 'plan',
        header: 'Boost',
        cell: ({ row: { original: b } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {humanize(b.tier)} · {b.hours} h
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: b } }) => <StatusPill value={b.status} />,
      },
      {
        id: 'window',
        header: 'Runs',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: b } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {b.startsAt ? `${when(b.startsAt)} – ${when(b.endsAt)}` : '—'}
          </span>
        ),
      },
      {
        id: 'impressions',
        header: 'Views',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden md:table-cell' },
        cell: ({ row: { original: b } }) => (
          <span className="tabular-nums">{b.impressions.toLocaleString()}</span>
        ),
      },
      {
        id: 'amountPaisa',
        header: 'Paid',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: b } }) => <span className="tabular-nums">{formatNpr(b.amountPaisa)}</span>,
      },
      {
        id: 'createdAt',
        header: 'Submitted',
        enableSorting: true,
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: b } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(b.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const open = list.data?.items.find((b) => b.id === params.open);
  const pending = open?.status === 'pending_review';

  return (
    <>
      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={BOOST_TABS.map((t) => ({
          value: t.value,
          label: t.label,
          count: counts ? (counts[t.key] ?? 0) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Listing title or @shop" />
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
          getRowId={(b) => b.id}
          selectedId={String(params.open) || null}
          onRowClick={(b) => set({ open: b.id })}
          rowActions={(b) => [
            { label: 'Approve', onSelect: () => review.approve(b), hidden: b.status !== 'pending_review' },
            {
              label: 'Reject',
              onSelect: () => review.reject(b),
              danger: true,
              hidden: b.status !== 'pending_review',
            },
          ]}
          empty={{ title: 'No boosts here', body: 'Nothing in this view.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(open)}
        onClose={() => set({ open: '' })}
        title={open?.listing.title ?? 'Boost'}
        description={open ? <StatusPill value={open.status} /> : undefined}
        footer={
          open && pending ? (
            <>
              <Button variant="danger" loading={review.pending} onClick={() => review.reject(open)}>
                Reject
              </Button>
              <Button variant="success" loading={review.pending} onClick={() => review.approve(open)}>
                Approve
              </Button>
            </>
          ) : undefined
        }
      >
        {open && (
          <DetailList
            items={[
              ['Shop', `@${open.listing.seller.handle}`],
              ['Boost', `${humanize(open.tier)} · ${open.hours} hours`],
              [
                'Paid',
                <span key="p" className="tabular-nums">
                  {formatNpr(open.amountPaisa)}
                </span>,
              ],
              ['Submitted', when(open.createdAt)],
              ['Starts', when(open.startsAt)],
              ['Ends', when(open.endsAt)],
              [
                'Views',
                <span key="v" className="tabular-nums">
                  {open.impressions.toLocaleString()}
                </span>,
              ],
              ...(open.reviewNote ? ([['Review note', open.reviewNote]] as [string, string][]) : []),
            ]}
          />
        )}
      </Sheet>
    </>
  );
}

function useReview() {
  const confirm = useConfirm();
  const act = useAction(['admin-boosts'], 'Ad reviewed');
  return {
    pending: act.isPending,
    async approve(b: Boost) {
      const ok = await confirm({
        title: 'Approve this ad?',
        body: `“${b.listing.title}” is boosted for ${b.hours} hours from now and shows as Sponsored.`,
        confirmLabel: 'Approve',
      });
      if (ok) act.mutate({ url: `/admin/ads/boosts/${b.id}/approve` });
    },
    async reject(b: Boost) {
      const res = await confirm({
        title: 'Reject this ad?',
        body: `The seller paid ${formatNpr(b.amountPaisa)}; finance refunds it from the payments desk.`,
        confirmLabel: 'Reject',
        danger: true,
        note: { label: 'Why is it rejected?', required: true },
      });
      if (res) act.mutate({ url: `/admin/ads/boosts/${b.id}/reject`, body: { note: res.note } });
    },
  };
}
