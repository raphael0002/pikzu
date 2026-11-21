'use client';

import type { ColumnDef } from '@tanstack/react-table';
import clsx from 'clsx';
import { Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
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
import {
  Badge,
  Button,
  Field,
  Input,
  Select,
  StatusPill,
  Switch,
  Textarea,
  type Tone,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { isoFromLocal } from '@/lib/datetime';
import { day } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';
import {
  AnnouncementPreview,
  KINDS,
  THEMES,
  type AnnouncementKind,
  type AnnouncementTheme,
} from './announcement-preview';
import { toLocal, windowStatus } from './banners';
import { ImageField } from './image-field';
import { SwitchRow } from '../form-rows';
import { Checkbox } from '@/components/ui/checkbox';

type Platform = 'web' | 'android';
type Frequency = 'once' | 'session' | 'daily' | 'always';

interface Announcement {
  id: string;
  kind: AnnouncementKind;
  title: string | null;
  body: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  linkUrl: string | null;
  theme: AnnouncementTheme;
  platforms: Platform[];
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  priority: number;
  autoCloseSeconds: number;
  frequency: Frequency;
  dismissible: boolean;
  impressions: number;
  clicks: number;
  dismissals: number;
  createdAt: string;
}

const TABS = [
  { value: '', label: 'All', key: 'all' },
  { value: 'live', label: 'Live', key: 'live' },
  { value: 'scheduled', label: 'Scheduled', key: 'scheduled' },
  { value: 'inactive', label: 'Off', key: 'inactive' },
  { value: 'ended', label: 'Ended', key: 'ended' },
];
const STATUS_TONES = { inactive: 'neutral', scheduled: 'info', ended: 'neutral' } as const;
const KIND_TONE: Record<AnnouncementKind, Tone> = {
  notice: 'neutral',
  promo: 'accent',
  deal: 'success',
  celebration: 'violet',
  update: 'info',
};
const FREQUENCY: Record<Frequency, { label: string; hint: string }> = {
  once: { label: 'Once', hint: 'Once per person (shows again if you edit it)' },
  session: { label: 'Each visit', hint: 'Once per visit' },
  daily: { label: 'Daily', hint: 'At most once a day per person' },
  always: { label: 'Always', hint: 'On every page load' },
};
const PLATFORMS: { value: Platform; label: string }[] = [
  { value: 'web', label: 'Web' },
  { value: 'android', label: 'Android' },
];
/** Same rule as the API: #tag, category:<slug>, @handle, https link or an in-app /path. */
const LINK = /^(#[\p{L}\p{N}_]{1,30}|category:[a-z0-9-]{1,60}|@[a-z0-9_]{3,30}|https:\/\/\S+|\/(?!\/)\S*)$/u;

export function Announcements() {
  const { params, set } = useTableParams({ tab: 'announcements', status: '', kind: '', open: '' });
  const list = usePaged<Announcement>('admin-announcements', '/admin/announcements', params, [
    'status',
    'kind',
  ]);
  const confirm = useConfirm();
  const { mutate: patch, isPending: patching } = useAction<{ id: string; body: Record<string, unknown> }>(
    ['admin-announcements'],
    'Announcement updated',
    ({ id, body }) => api(`/admin/announcements/${id}`, { method: 'PATCH', json: body }),
  );
  const del = useAction<string>(['admin-announcements'], 'Announcement deleted', (id) =>
    api(`/admin/announcements/${id}`, { method: 'DELETE' }),
  );
  const remove = async (a: Announcement) => {
    const ok = await confirm({
      title: `Delete “${a.title ?? 'this announcement'}”?`,
      body: 'It stops showing at once and its numbers are lost. Turning it off keeps them.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) del.mutate(a.id, { onSuccess: () => set({ open: '' }) });
  };

  const columns = useMemo<ColumnDef<Announcement>[]>(
    () => [
      {
        id: 'title',
        header: 'Announcement',
        meta: { className: 'max-w-[300px]' },
        cell: ({ row: { original: a } }) => (
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-full ring-1 ring-border-strong"
              style={{ background: (THEMES[a.theme] ?? THEMES.accent).bg }}
            />
            <div className="min-w-0">
              <span className="block truncate font-medium">
                {a.title ?? (a.imageUrl ? 'Image only' : 'Untitled')}
              </span>
              <Badge tone={KIND_TONE[a.kind] ?? 'neutral'}>{(KINDS[a.kind] ?? KINDS.notice).label}</Badge>
            </div>
          </div>
        ),
      },
      {
        id: 'platforms',
        header: 'Shows on',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: a } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {PLATFORMS.filter((p) => a.platforms.includes(p.value))
              .map((p) => p.label)
              .join(', ')}
          </span>
        ),
      },
      {
        id: 'startsAt',
        header: 'Runs',
        enableSorting: true,
        cell: ({ row: { original: a } }) => (
          <div className="whitespace-nowrap">
            <StatusPill value={windowStatus(a)} tones={STATUS_TONES} />
            <span className="block pt-0.5 text-xs text-muted-foreground">
              {a.startsAt ? day(a.startsAt) : 'Now'} – {a.endsAt ? day(a.endsAt) : 'until off'}
            </span>
          </div>
        ),
      },
      {
        id: 'priority',
        header: 'Priority',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden lg:table-cell' },
        cell: ({ row: { original: a } }) => <span className="tabular-nums">{a.priority}</span>,
      },
      {
        id: 'frequency',
        header: 'How often',
        meta: { className: 'hidden xl:table-cell' },
        cell: ({ row: { original: a } }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {FREQUENCY[a.frequency]?.label ?? a.frequency}
            {a.autoCloseSeconds ? ` · ${a.autoCloseSeconds} s` : ''}
          </span>
        ),
      },
      {
        id: 'stats',
        header: () => <span title="Views · taps on the button · closed">Views · taps · closed</span>,
        meta: { align: 'right' },
        cell: ({ row: { original: a } }) => (
          <span className="whitespace-nowrap tabular-nums">
            {a.impressions.toLocaleString()} <span className="text-muted-foreground">·</span>{' '}
            {a.clicks.toLocaleString()} <span className="text-muted-foreground">·</span>{' '}
            {a.dismissals.toLocaleString()}
          </span>
        ),
      },
      {
        id: 'active',
        header: 'On',
        meta: { align: 'right' },
        cell: ({ row: { original: a } }) => (
          <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
            <Switch
              label={`${a.title ?? 'Announcement'} on`}
              checked={a.active}
              disabled={patching}
              onChange={(active) => patch({ id: a.id, body: { active } })}
            />
          </span>
        ),
      },
    ],
    [patch, patching],
  );

  const counts = list.data?.counts;
  const editing = params.open === 'new' ? null : list.data?.items.find((a) => a.id === params.open);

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
        active={Boolean(params.q || params.kind)}
        onReset={() => set({ q: '', kind: '' })}
        end={
          <Button icon={Plus} onClick={() => set({ open: 'new' })}>
            New announcement
          </Button>
        }
      >
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Title or text" />
        <FilterSelect
          label="Kind"
          allLabel="All kinds"
          value={String(params.kind)}
          onChange={(v) => set({ kind: v })}
          options={Object.entries(KINDS).map(([value, k]) => ({ value, label: k.label }))}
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
          getRowId={(a) => a.id}
          selectedId={String(params.open) || null}
          onRowClick={(a) => set({ open: a.id })}
          rowActions={(a) => [
            { label: 'Edit', onSelect: () => set({ open: a.id }) },
            {
              label: a.active ? 'Turn off' : 'Turn on',
              onSelect: () => patch({ id: a.id, body: { active: !a.active } }),
            },
            { label: 'Delete', danger: true, onSelect: () => void remove(a) },
          ]}
          empty={{ title: 'No announcements here', body: 'Create one with New announcement.' }}
        />
      </TableCard>

      <AnnouncementSheet
        open={params.open === 'new' || Boolean(editing)}
        announcement={editing ?? null}
        onClose={() => set({ open: '' })}
        onDelete={(a) => void remove(a)}
      />
    </>
  );
}

function AnnouncementSheet({
  open,
  announcement: a,
  onClose,
  onDelete,
}: {
  open: boolean;
  announcement: Announcement | null;
  onClose(): void;
  onDelete(a: Announcement): void;
}) {
  const [cropping, setCropping] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      placement="center"
      size="xl"
      title={a ? 'Edit announcement' : 'New announcement'}
      description={
        a ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill value={windowStatus(a)} tones={STATUS_TONES} />
            <span className="tabular-nums">
              {a.impressions.toLocaleString()} views · {a.clicks.toLocaleString()} taps ·{' '}
              {a.dismissals.toLocaleString()} closed
            </span>
          </span>
        ) : (
          'A popup card on the web and in the app.'
        )
      }
      footer={
        <>
          {a && (
            <Button variant="danger" className="sm:mr-auto" onClick={() => onDelete(a)}>
              Delete
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="announcement-form" disabled={cropping}>
            {a ? 'Save' : 'Create announcement'}
          </Button>
        </>
      }
    >
      {open && (
        <AnnouncementForm
          key={a?.id ?? 'new'}
          announcement={a}
          onSaved={onClose}
          cropping={cropping}
          onCropping={setCropping}
        />
      )}
    </Sheet>
  );
}

function AnnouncementForm({
  announcement: a,
  onSaved,
  cropping,
  onCropping,
}: {
  announcement: Announcement | null;
  onSaved(): void;
  cropping: boolean;
  onCropping(on: boolean): void;
}) {
  const [f, setF] = useState({
    kind: a?.kind ?? ('notice' as AnnouncementKind),
    title: a?.title ?? '',
    body: a?.body ?? '',
    imageUrl: a?.imageUrl ?? '',
    ctaLabel: a?.ctaLabel ?? '',
    linkUrl: a?.linkUrl ?? '',
    theme: a?.theme ?? ('accent' as AnnouncementTheme),
    platforms: a?.platforms ?? (['web', 'android'] as Platform[]),
    startsAt: toLocal(a?.startsAt ?? null),
    endsAt: toLocal(a?.endsAt ?? null),
    priority: String(a?.priority ?? 0),
    autoClose: String(a?.autoCloseSeconds ?? 10),
    frequency: a?.frequency ?? ('once' as Frequency),
    dismissible: a?.dismissible ?? true,
  });
  const [tried, setTried] = useState(false);
  const save = useAction<Record<string, unknown>>(
    ['admin-announcements'],
    a ? 'Announcement saved' : 'Announcement created',
    (body) =>
      a
        ? api(`/admin/announcements/${a.id}`, { method: 'PATCH', json: body })
        : api('/admin/announcements', { method: 'POST', json: body }),
  );

  const autoClose = Number(f.autoClose);
  const priority = Number(f.priority);
  const link = f.linkUrl.trim();
  const errors = {
    title:
      !f.title.trim() && !f.body.trim() && !f.imageUrl ? 'Add an image, a title or some text' : undefined,
    link: link && !LINK.test(link) ? 'Use #tag, category:<slug>, @shop, /path or an https link' : undefined,
    cta: f.ctaLabel.trim() && !link ? 'A button needs a link' : undefined,
    platforms: f.platforms.length ? undefined : 'Pick at least one',
    window: f.startsAt && f.endsAt && f.endsAt <= f.startsAt ? 'Must be after the start' : undefined,
    priority: Number.isInteger(priority) && priority >= 0 && priority <= 1000 ? undefined : 'Use 0–1000',
    autoClose:
      Number.isInteger(autoClose) && (autoClose === 0 || (autoClose >= 3 && autoClose <= 60))
        ? undefined
        : 'Use 0, or 3–60 seconds',
  };
  const ready = Object.values(errors).every((e) => !e);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ready) return;
    save.mutate(
      {
        kind: f.kind,
        title: f.title.trim() || null,
        body: f.body.trim() || null,
        imageUrl: f.imageUrl || null,
        ctaLabel: f.ctaLabel.trim() || null,
        linkUrl: link || null,
        theme: f.theme,
        platforms: f.platforms,
        startsAt: isoFromLocal(f.startsAt),
        endsAt: isoFromLocal(f.endsAt),
        priority,
        autoCloseSeconds: autoClose,
        frequency: f.frequency,
        dismissible: f.dismissible,
      },
      { onSuccess: onSaved },
    );
  };

  return (
    <div className={clsx('grid gap-6', !cropping && 'lg:grid-cols-[minmax(0,1fr)_280px]')}>
      <form
        id="announcement-form"
        onSubmit={submit}
        className="grid content-start items-start gap-4 sm:grid-cols-2"
      >
        <Field label="Kind">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as AnnouncementKind })}>
            {Object.entries(KINDS).map(([value, k]) => (
              <option key={value} value={value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Priority" hint="Higher shows first (0–1000)" error={errors.priority}>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={1000}
            value={f.priority}
            onChange={(e) => setF({ ...f, priority: e.target.value })}
          />
        </Field>
        <Field
          label="Title"
          className="sm:col-span-2"
          error={tried ? errors.title : undefined}
          hint={`Optional with an image · ${f.title.length}/80`}
        >
          <Input maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Text" className="sm:col-span-2" hint={`Optional · ${f.body.length}/280`}>
          <Textarea
            rows={3}
            maxLength={280}
            value={f.body}
            onChange={(e) => setF({ ...f, body: e.target.value })}
          />
        </Field>

        <div className="space-y-1.5 sm:col-span-2">
          <span className="block text-sm font-medium">Image</span>
          <ImageField
            placement="announcement"
            value={f.imageUrl}
            removable
            onChange={(imageUrl) => setF((cur) => ({ ...cur, imageUrl }))}
            onCropping={onCropping}
          />
        </div>

        <Field label="Button label" hint={`Optional · ${f.ctaLabel.length}/24`} error={errors.cta}>
          <Input
            maxLength={24}
            placeholder="Shop now"
            value={f.ctaLabel}
            onChange={(e) => setF({ ...f, ctaLabel: e.target.value })}
          />
        </Field>
        <Field
          label="Button opens"
          hint="#tag, category:<slug>, @shop, /path or https://…"
          error={errors.link}
        >
          <Input
            maxLength={300}
            placeholder="/sell"
            value={f.linkUrl}
            onChange={(e) => setF({ ...f, linkUrl: e.target.value })}
          />
        </Field>

        <div className="space-y-1.5 sm:col-span-2">
          <span className="block text-sm font-medium">Theme</span>
          <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
            {(Object.entries(THEMES) as [AnnouncementTheme, (typeof THEMES)[AnnouncementTheme]][]).map(
              ([value, t]) => {
                const on = f.theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    title={`${t.label} ${t.bg}`}
                    onClick={() => setF({ ...f, theme: value })}
                    className={clsx(
                      'flex h-9 items-center gap-2 rounded-full border pl-1.5 pr-3 text-[13px] transition outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                      on
                        ? 'border-primary bg-primary/10 text-text'
                        : 'border-border text-muted-foreground hover:border-border-strong hover:text-text',
                    )}
                  >
                    <span
                      className="size-6 rounded-full ring-1 ring-black/20"
                      style={{ background: t.bg }}
                      aria-hidden
                    />
                    {t.label}
                  </button>
                );
              },
            )}
          </div>
        </div>

        <fieldset className="space-y-1.5 sm:col-span-2">
          <legend className="text-sm font-medium">Shows on</legend>
          <div className="flex flex-wrap gap-4 pt-1">
            {PLATFORMS.map((p) => (
              <label key={p.value} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={f.platforms.includes(p.value)}
                  onCheckedChange={(checked) =>
                    setF({
                      ...f,
                      platforms:
                        checked === true
                          ? PLATFORMS.map((x) => x.value).filter(
                              (v) => v === p.value || f.platforms.includes(v),
                            )
                          : f.platforms.filter((v) => v !== p.value),
                    })
                  }
                />
                {p.label}
              </label>
            ))}
          </div>
          {errors.platforms && <span className="block text-xs text-danger">{errors.platforms}</span>}
        </fieldset>

        <Field label="Starts" hint="Empty = right away">
          <Input
            type="datetime-local"
            value={f.startsAt}
            onChange={(e) => setF({ ...f, startsAt: e.target.value })}
          />
        </Field>
        <Field label="Ends" hint="Empty = until turned off" error={errors.window}>
          <Input
            type="datetime-local"
            min={f.startsAt || undefined}
            value={f.endsAt}
            onChange={(e) => setF({ ...f, endsAt: e.target.value })}
          />
        </Field>

        <Field
          label="Auto-close"
          hint="Seconds: 0 = stays until closed; otherwise 3–60"
          error={errors.autoClose}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            value={f.autoClose}
            onChange={(e) => setF({ ...f, autoClose: e.target.value })}
          />
        </Field>
        <Field label="How often" hint={FREQUENCY[f.frequency].hint}>
          <Select
            value={f.frequency}
            onChange={(e) => setF({ ...f, frequency: e.target.value as Frequency })}
          >
            {Object.entries(FREQUENCY).map(([value, x]) => (
              <option key={value} value={value}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>

        <SwitchRow
          className="sm:col-span-2"
          label="Tap outside to close"
          hint="Off: only the close button closes it."
        >
          <Switch
            label="Tap outside to close"
            checked={f.dismissible}
            onChange={(dismissible) => setF({ ...f, dismissible })}
          />
        </SwitchRow>
        {save.isPending && <p className="text-sm text-muted-foreground sm:col-span-2">Saving…</p>}
      </form>

      {!cropping && (
        <aside className="lg:sticky lg:top-0 lg:self-start">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Live preview
          </p>
          <AnnouncementPreview
            kind={f.kind}
            title={f.title}
            body={f.body}
            imageUrl={f.imageUrl}
            ctaLabel={f.ctaLabel}
            linkUrl={link}
            theme={f.theme}
            autoCloseSeconds={errors.autoClose ? 0 : autoClose}
            dismissible={f.dismissible}
          />
        </aside>
      )}
    </div>
  );
}
