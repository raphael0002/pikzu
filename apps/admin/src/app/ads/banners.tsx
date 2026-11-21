'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { BANNER_SPECS } from '@/components/banner-cropper';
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
import { Button, Field, Input, Select, StatusPill } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { isoFromLocal, localDateTime } from '@/lib/datetime';
import { day } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';
import { ImageField } from './image-field';

interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string;
  sponsor: string | null;
  placement: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  sort: number;
  impressions: number;
  clicks: number;
  createdAt: string;
}

const PLACEMENTS = ['explore', 'grid', 'search', 'category'] as const;
const spec = (placement: string) => BANNER_SPECS[placement] ?? BANNER_SPECS.explore!;
const placementLabel = (p: string) => spec(p).label;

/** '' = no status filter (the API lists all). */
const TABS = [
  { value: '', label: 'All', key: 'all' },
  { value: 'live', label: 'Live', key: 'live' },
  { value: 'scheduled', label: 'Scheduled', key: 'scheduled' },
  { value: 'inactive', label: 'Off', key: 'inactive' },
  { value: 'ended', label: 'Ended', key: 'ended' },
];
const STATUS_TONES = { inactive: 'neutral', scheduled: 'info', ended: 'neutral' } as const;

/** The API's buckets: ended wins, then off, then scheduled (not started), else live. */
export function windowStatus(x: { active: boolean; startsAt: string | null; endsAt: string | null }) {
  const now = Date.now();
  if (x.endsAt && new Date(x.endsAt).getTime() <= now) return 'ended';
  if (!x.active) return 'inactive';
  if (x.startsAt && new Date(x.startsAt).getTime() > now) return 'scheduled';
  return 'live';
}

export const ctr = (impressions: number, clicks: number) =>
  impressions ? `${((clicks / impressions) * 100).toFixed(1)}%` : '—';

export const toLocal = (iso: string | null) => (iso ? localDateTime(new Date(iso)) : '');

const BANNER_LINK = /^(#[\p{L}\p{N}_]{1,30}|category:[a-z0-9-]{1,60}|@[a-z0-9_]{3,30}|https:\/\/\S+)$/u;

export function Banners() {
  const { params, set } = useTableParams({ tab: 'banners', status: '', placement: '', open: '' });
  const list = usePaged<Banner>('admin-banners', '/admin/banners', params, ['status', 'placement']);
  const confirm = useConfirm();
  const patch = useAction<{ id: string; body: Record<string, unknown> }>(
    ['admin-banners'],
    'Banner updated',
    ({ id, body }) => api(`/admin/banners/${id}`, { method: 'PATCH', json: body }),
  );
  const del = useAction<string>(['admin-banners'], 'Banner deleted', (id) =>
    api(`/admin/banners/${id}`, { method: 'DELETE' }),
  );
  const remove = async (b: Banner) => {
    const ok = await confirm({
      title: `Delete “${b.title}”?`,
      body: 'It disappears everywhere at once, with its view and tap counts. Turning it off keeps them.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) del.mutate(b.id, { onSuccess: () => set({ open: '' }) });
  };

  const columns = useMemo<ColumnDef<Banner>[]>(
    () => [
      {
        id: 'banner',
        header: 'Banner',
        cell: ({ row: { original: b } }) => (
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={b.imageUrl}
              alt=""
              loading="lazy"
              className="h-10 shrink-0 rounded-md border border-border bg-surface-2 object-cover"
              style={{ aspectRatio: `${spec(b.placement).w} / ${spec(b.placement).h}` }}
            />
            <div className="min-w-0">
              <span className="block max-w-56 truncate font-medium">{b.title}</span>
              <span className="block text-xs text-muted-foreground">
                {b.sponsor ? `Sponsored · ${b.sponsor}` : 'Pikzu'}
              </span>
            </div>
          </div>
        ),
      },
      {
        id: 'placement',
        header: 'Placement',
        cell: ({ row: { original: b } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{placementLabel(b.placement)}</span>
        ),
      },
      {
        id: 'link',
        header: 'Opens',
        meta: { className: 'hidden xl:table-cell max-w-[200px]' },
        cell: ({ row: { original: b } }) => (
          <span className="block truncate font-mono text-xs text-muted-foreground">{b.linkUrl}</span>
        ),
      },
      {
        id: 'window',
        header: 'Runs',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: b } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {b.startsAt ? day(b.startsAt) : 'Now'} – {b.endsAt ? day(b.endsAt) : 'until off'}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row: { original: b } }) => <StatusPill value={windowStatus(b)} tones={STATUS_TONES} />,
      },
      {
        id: 'impressions',
        header: 'Views',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: b } }) => (
          <span className="tabular-nums">{b.impressions.toLocaleString()}</span>
        ),
      },
      {
        id: 'clicks',
        header: 'Taps',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden md:table-cell' },
        cell: ({ row: { original: b } }) => <span className="tabular-nums">{b.clicks.toLocaleString()}</span>,
      },
      {
        id: 'ctr',
        header: 'CTR',
        meta: { align: 'right' },
        cell: ({ row: { original: b } }) => (
          <span className="tabular-nums">{ctr(b.impressions, b.clicks)}</span>
        ),
      },
      {
        id: 'sort',
        header: 'Order',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden xl:table-cell' },
        cell: ({ row: { original: b } }) => (
          <span className="tabular-nums text-muted-foreground">{b.sort}</span>
        ),
      },
    ],
    [],
  );

  const counts = list.data?.counts;
  const editing = params.open === 'new' ? null : list.data?.items.find((b) => b.id === params.open);

  return (
    <>
      <TabBar
        value={String(params.status)}
        onChange={(v) => set({ status: v })}
        tabs={TABS.map((t) => ({
          value: t.value,
          label: t.label,
          count: counts ? (counts[t.key] ?? 0) : undefined,
        }))}
      />
      <FilterBar
        active={Boolean(params.q || params.placement)}
        onReset={() => set({ q: '', placement: '' })}
        end={
          <Button icon={Plus} onClick={() => set({ open: 'new' })}>
            New banner
          </Button>
        }
      >
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Title or sponsor" />
        <FilterSelect
          label="Placement"
          allLabel="All placements"
          value={String(params.placement)}
          onChange={(v) => set({ placement: v })}
          options={PLACEMENTS.map((p) => ({ value: p, label: placementLabel(p) }))}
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
          getRowId={(b) => b.id}
          selectedId={String(params.open) || null}
          onRowClick={(b) => set({ open: b.id })}
          rowActions={(b) => [
            { label: 'Edit', onSelect: () => set({ open: b.id }) },
            {
              label: b.active ? 'Turn off' : 'Turn on',
              onSelect: () => patch.mutate({ id: b.id, body: { active: !b.active } }),
            },
            { label: 'Delete', danger: true, onSelect: () => void remove(b) },
          ]}
          empty={{ title: 'No banners here', body: 'Create one with New banner.' }}
        />
      </TableCard>

      <BannerSheet
        open={params.open === 'new' || Boolean(editing)}
        banner={editing ?? null}
        onClose={() => set({ open: '' })}
        onToggle={(b) => patch.mutate({ id: b.id, body: { active: !b.active } })}
        toggling={patch.isPending}
        onDelete={(b) => void remove(b)}
      />
    </>
  );
}

function BannerSheet({
  open,
  banner,
  onClose,
  onToggle,
  toggling,
  onDelete,
}: {
  open: boolean;
  banner: Banner | null;
  onClose(): void;
  onToggle(b: Banner): void;
  toggling: boolean;
  onDelete(b: Banner): void;
}) {
  const [cropping, setCropping] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      placement="center"
      size="xl"
      title={banner ? 'Edit banner' : 'New banner'}
      description={
        banner ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill value={windowStatus(banner)} tones={STATUS_TONES} />
            <span className="tabular-nums">
              {banner.impressions.toLocaleString()} views · {banner.clicks.toLocaleString()} taps · CTR{' '}
              {ctr(banner.impressions, banner.clicks)}
            </span>
          </span>
        ) : undefined
      }
      footer={
        <>
          {banner && (
            <>
              <Button variant="danger" className="sm:mr-auto" onClick={() => onDelete(banner)}>
                Delete
              </Button>
              <Button variant="secondary" loading={toggling} onClick={() => onToggle(banner)}>
                {banner.active ? 'Turn off' : 'Turn on'}
              </Button>
            </>
          )}
          <Button type="submit" form="banner-form" disabled={cropping}>
            {banner ? 'Save' : 'Create banner'}
          </Button>
        </>
      }
    >
      {open && (
        <BannerForm key={banner?.id ?? 'new'} banner={banner} onSaved={onClose} onCropping={setCropping} />
      )}
    </Sheet>
  );
}

function BannerForm({
  banner,
  onSaved,
  onCropping,
}: {
  banner: Banner | null;
  onSaved(): void;
  onCropping(on: boolean): void;
}) {
  const [f, setF] = useState({
    title: banner?.title ?? '',
    imageUrl: banner?.imageUrl ?? '',
    linkUrl: banner?.linkUrl ?? '',
    sponsor: banner?.sponsor ?? '',
    placement: banner?.placement ?? 'explore',
    startsAt: banner ? toLocal(banner.startsAt) : localDateTime(new Date()),
    endsAt: toLocal(banner?.endsAt ?? null),
    sort: String(banner?.sort ?? 0),
  });
  const [tried, setTried] = useState(false);
  const save = useAction<Record<string, unknown>>(
    ['admin-banners'],
    banner ? 'Banner saved' : 'Banner created',
    (body) =>
      banner
        ? api(`/admin/banners/${banner.id}`, { method: 'PATCH', json: body })
        : api('/admin/banners', { method: 'POST', json: body }),
  );
  const linkError =
    f.linkUrl && !BANNER_LINK.test(f.linkUrl.trim())
      ? 'Use #tag, category:<slug>, @shop or an https link'
      : undefined;
  const windowError =
    f.endsAt && f.startsAt && f.endsAt <= f.startsAt ? 'Must be after the start' : undefined;
  const sort = Number(f.sort);
  const ready =
    f.title.trim().length >= 2 &&
    Boolean(f.imageUrl) &&
    Boolean(f.linkUrl.trim()) &&
    !linkError &&
    !windowError &&
    Number.isInteger(sort) &&
    sort >= 0 &&
    sort <= 1000;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ready) return;
    save.mutate(
      {
        title: f.title.trim(),
        imageUrl: f.imageUrl,
        linkUrl: f.linkUrl.trim(),
        sponsor: f.sponsor.trim() || null,
        placement: f.placement,
        startsAt: isoFromLocal(f.startsAt),
        endsAt: isoFromLocal(f.endsAt),
        sort,
      },
      { onSuccess: onSaved },
    );
  };

  return (
    <form id="banner-form" onSubmit={submit} className="grid items-start gap-4 sm:grid-cols-2">
      <Field
        label="Title"
        required
        minLength={2}
        maxLength={80}
        className="sm:col-span-2"
        value={f.title}
        onChange={(e) => setF({ ...f, title: e.target.value })}
      />
      <Field
        label="Placement"
        className="sm:col-span-2"
        hint="Search shows only when the title, sponsor or link matches the query; category only on the linked category (or any, for non-category links)."
      >
        <Select
          value={f.placement}
          // A new placement means a new shape: the image must be cropped again.
          onChange={(e) => setF({ ...f, placement: e.target.value, imageUrl: '' })}
        >
          {PLACEMENTS.map((p) => (
            <option key={p} value={p}>
              {placementLabel(p)} ({spec(p).ratio}, {spec(p).w} × {spec(p).h})
            </option>
          ))}
        </Select>
      </Field>
      <div className="space-y-1.5 sm:col-span-2">
        <span className="block text-sm font-medium">Image</span>
        <ImageField
          placement={f.placement}
          value={f.imageUrl}
          onChange={(imageUrl) => setF((cur) => ({ ...cur, imageUrl }))}
          onCropping={onCropping}
        />
        {tried && !f.imageUrl && <span className="block text-xs text-danger">Choose an image</span>}
      </div>
      <Field
        label="Opens"
        required
        hint="#tag, category:<slug>, @shop or https://…"
        error={linkError}
        maxLength={300}
        value={f.linkUrl}
        onChange={(e) => setF({ ...f, linkUrl: e.target.value })}
      />
      <Field
        label="Sponsor"
        hint="Shown as “Sponsored · name”; empty for Pikzu promos"
        maxLength={60}
        value={f.sponsor}
        onChange={(e) => setF({ ...f, sponsor: e.target.value })}
      />
      <Field label="Starts" hint="Empty = now">
        <Input
          type="datetime-local"
          value={f.startsAt}
          onChange={(e) => setF({ ...f, startsAt: e.target.value })}
        />
      </Field>
      <Field label="Ends" hint="Empty = until turned off" error={windowError}>
        <Input
          type="datetime-local"
          min={f.startsAt || undefined}
          value={f.endsAt}
          onChange={(e) => setF({ ...f, endsAt: e.target.value })}
        />
      </Field>
      <Field
        label="Order"
        hint="Lower shows first (0–1000)"
        type="number"
        inputMode="numeric"
        min={0}
        max={1000}
        value={f.sort}
        onChange={(e) => setF({ ...f, sort: e.target.value })}
      />
      {save.isPending && <p className="text-sm text-muted-foreground sm:col-span-2">Saving…</p>}
    </form>
  );
}
