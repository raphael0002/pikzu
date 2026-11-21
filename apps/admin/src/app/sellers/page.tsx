'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import {
  Alert,
  Badge,
  Button,
  DetailList,
  Field,
  Input,
  PageHeader,
  SectionTitle,
  StatusPill,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { day, when } from '@/lib/format';
import { useAction, useOverview, usePaged } from '@/lib/hooks';
import { FormActions } from '../form-rows';

interface Seller {
  id: string;
  handle: string;
  displayName: string;
  city: string | null;
  kycStatus: string;
  isPro: boolean;
  trustScore: number;
  completedOrders: number;
  disputedOrders: number;
  listingLimit: number;
  payoutHoldDays: number;
  suspendedAt: string | null;
  createdAt: string;
  liveListings: number;
  user: { id: string; email: string; name: string; banned: boolean | null };
}

const TABS = [
  ['', 'All'],
  ['suspended', 'Suspended'],
  ['verified', 'Verified'],
  ['pending_kyc', 'KYC in review'],
] as const;
const FILTERS = ['status'];

/** Shops: search, suspend or restore, tune limits and payout hold, ban the owner's account. */
export default function SellersPage() {
  const { params, set, reset } = useTableParams({ status: '', open: '' });
  const list = usePaged<Seller>('admin-sellers', '/admin/sellers', params, FILTERS);

  const columns = useMemo<ColumnDef<Seller>[]>(
    () => [
      {
        id: 'handle',
        header: 'Shop',
        enableSorting: true,
        cell: ({ row: { original: s } }) => (
          <div className="min-w-0">
            <span className="block max-w-56 truncate font-semibold">{s.displayName}</span>
            <span className="block text-xs text-muted-foreground">
              @{s.handle}
              {s.isPro && <span className="text-primary"> · Pro</span>}
            </span>
          </div>
        ),
      },
      {
        id: 'owner',
        header: 'Owner',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: s } }) => (
          <div className="min-w-0">
            <span className="block max-w-56 truncate">{s.user.name}</span>
            <span className="block max-w-56 truncate text-xs text-muted-foreground">{s.user.email}</span>
          </div>
        ),
      },
      {
        id: 'city',
        header: 'City',
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: s } }) => <span className="text-muted-foreground">{s.city ?? '—'}</span>,
      },
      {
        id: 'state',
        header: 'Status',
        cell: ({ row: { original: s } }) => (
          <div className="flex flex-wrap gap-1">
            <StatusPill value={s.suspendedAt ? 'suspended' : 'active'} />
            {s.user.banned && <Badge tone="danger">Owner banned</Badge>}
          </div>
        ),
      },
      {
        id: 'kyc',
        header: 'KYC',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: s } }) => <StatusPill value={s.kycStatus} />,
      },
      {
        id: 'trustScore',
        header: 'Trust',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden sm:table-cell' },
        cell: ({ row: { original: s } }) => <span className="tabular-nums">{s.trustScore}</span>,
      },
      {
        id: 'completedOrders',
        header: 'Orders',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: s } }) => (
          <span className="tabular-nums">
            {s.completedOrders}
            {s.disputedOrders > 0 && (
              <span className="text-xs text-danger"> · {s.disputedOrders} disputed</span>
            )}
          </span>
        ),
      },
      {
        id: 'live',
        header: 'Live',
        meta: { align: 'right', className: 'hidden lg:table-cell' },
        cell: ({ row: { original: s } }) => (
          <span className="tabular-nums text-muted-foreground">
            {s.liveListings}/{s.listingLimit}
          </span>
        ),
      },
      {
        id: 'createdAt',
        header: 'Joined',
        enableSorting: true,
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: s } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{day(s.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const open = list.data?.items.find((s) => s.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Sellers"
        description="A suspended shop disappears from the feed, search and its shop page, and can't take new orders."
      />

      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map(([value, label]) => ({
          value,
          label,
          count: counts ? (counts[value || 'all'] ?? 0) : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput
          value={params.q}
          onChange={(q) => set({ q })}
          placeholder="@handle, shop name or email"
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
          getRowId={(s) => s.id}
          selectedId={String(params.open) || null}
          onRowClick={(s) => set({ open: s.id })}
          empty={{ title: 'No shops match', body: 'Try another view or search.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(params.open)}
        onClose={() => set({ open: '' })}
        size="lg"
        title={open ? open.displayName : 'Shop'}
        description={open ? `@${open.handle}` : undefined}
      >
        {open ? (
          <SellerDetail key={`${open.id}:${open.listingLimit}:${open.payoutHoldDays}`} s={open} />
        ) : (
          !list.isFetching && (
            <Alert>This shop isn&apos;t on the current page. Close and search for it.</Alert>
          )
        )}
      </Sheet>
    </div>
  );
}

function SellerDetail({ s }: { s: Seller }) {
  const confirm = useConfirm();
  const isAdmin = useOverview().data?.roles.includes('admin') ?? false;
  const [limit, setLimit] = useState(String(s.listingLimit));
  const [hold, setHold] = useState(String(s.payoutHoldDays));
  const patch = useAction<Record<string, unknown>>(['admin-sellers'], 'Shop updated', (body) =>
    api(`/admin/sellers/${s.id}`, { method: 'PATCH', json: body }),
  );
  const ban = useAction<{ banned: boolean; reason?: string }>(
    ['admin-sellers', 'admin-users'],
    'Owner account updated',
    (body) => api(`/admin/users/${s.user.id}/ban`, { method: 'POST', json: body }),
  );

  const limitOk = /^\d+$/.test(limit) && Number(limit) <= 10_000;
  const holdOk = /^\d+$/.test(hold) && Number(hold) <= 60;
  const unchanged = limit === String(s.listingLimit) && hold === String(s.payoutHoldDays);

  const saveLimits = async () => {
    const res = await confirm({
      title: 'Save limits?',
      body: `Listing limit ${limit}, payouts held ${hold} days after delivery.`,
      confirmLabel: 'Save',
    });
    if (res) patch.mutate({ listingLimit: Number(limit), payoutHoldDays: Number(hold) });
  };
  const suspend = async () => {
    const res = await confirm({
      title: `Suspend @${s.handle}?`,
      body: "The shop is hidden from the feed, search and its shop page, and can't take new orders.",
      confirmLabel: 'Suspend shop',
      danger: true,
      note: { label: 'Reason', required: true },
    });
    if (res) patch.mutate({ suspended: true, reason: res.note });
  };
  const restore = async () => {
    const res = await confirm({
      title: `Restore @${s.handle}?`,
      body: 'The shop shows up again and can take orders.',
      confirmLabel: 'Restore shop',
    });
    if (res) patch.mutate({ suspended: false });
  };
  const banOwner = async () => {
    const res = await confirm({
      title: `Ban ${s.user.name}?`,
      body: 'Signs them out everywhere and blocks their account.',
      confirmLabel: 'Ban account',
      danger: true,
      note: { label: 'Reason', required: true },
    });
    if (res) ban.mutate({ banned: true, reason: res.note });
  };
  const unbanOwner = async () => {
    const res = await confirm({
      title: `Unban ${s.user.name}?`,
      body: 'They can sign in and use Pikzu again.',
      confirmLabel: 'Unban',
    });
    if (res) ban.mutate({ banned: false });
  };

  return (
    <div className="space-y-1">
      <DetailList
        items={[
          [
            'Status',
            <span key="v" className="inline-flex flex-wrap justify-end gap-1">
              {s.suspendedAt ? (
                <Badge tone="danger">Suspended {day(s.suspendedAt)}</Badge>
              ) : (
                <StatusPill value="active" />
              )}
              {s.user.banned && <Badge tone="danger">Owner banned</Badge>}
            </span>,
          ],
          ['Owner', s.user.name],
          ['Email', s.user.email],
          ['City', s.city ?? 'Not set'],
          ['KYC', <StatusPill key="v" value={s.kycStatus} />],
          ['Plan', s.isPro ? 'Pro' : 'Free'],
          ['Joined', when(s.createdAt)],
        ]}
      />

      <SectionTitle>Stats</SectionTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            ['Trust score', s.trustScore],
            ['Completed', s.completedOrders],
            ['Disputed', s.disputedOrders],
            ['Live listings', s.liveListings],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-control border border-border px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <SectionTitle>Limits</SectionTitle>
      <div className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            label="Listing limit"
            hint="Live listings, 0 – 10,000"
            error={limitOk ? undefined : 'Whole number up to 10,000'}
          >
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={10_000}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </Field>
          <Field
            label="Payout hold"
            hint="Days after delivery, 0 – 60"
            error={holdOk ? undefined : 'Whole number up to 60'}
          >
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={60}
              value={hold}
              onChange={(e) => setHold(e.target.value)}
            />
          </Field>
        </div>
        <FormActions>
          <Button
            variant="secondary"
            loading={patch.isPending}
            disabled={unchanged || !limitOk || !holdOk}
            onClick={saveLimits}
          >
            Save limits
          </Button>
        </FormActions>
      </div>

      <SectionTitle>Shop</SectionTitle>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border px-3 py-3">
        <p className="text-sm text-muted-foreground">
          {s.suspendedAt ? `Suspended since ${when(s.suspendedAt)}.` : 'Shop is live and taking orders.'}
        </p>
        {s.suspendedAt ? (
          <Button variant="success" loading={patch.isPending} onClick={restore}>
            Restore shop
          </Button>
        ) : (
          <Button variant="danger" loading={patch.isPending} onClick={suspend}>
            Suspend shop
          </Button>
        )}
      </div>

      <SectionTitle>Owner account</SectionTitle>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border px-3 py-3">
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? s.user.banned
              ? 'This account is banned.'
              : 'Banning signs the owner out everywhere.'
            : 'Only admins can ban or unban accounts.'}
        </p>
        {isAdmin &&
          (s.user.banned ? (
            <Button variant="secondary" loading={ban.isPending} onClick={unbanOwner}>
              Unban owner
            </Button>
          ) : (
            <Button variant="danger" loading={ban.isPending} onClick={banOwner}>
              Ban owner account
            </Button>
          ))}
      </div>
    </div>
  );
}
