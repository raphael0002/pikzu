'use client';

import { NEPAL_PROVINCES } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Layers, Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  DataTable,
  FilterBar,
  FilterSelect,
  pageLocally,
  SearchInput,
  TabBar,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Switch } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { SwitchRow } from '../form-rows';

interface Courier {
  code: string;
  name: string;
  mode: 'api' | 'manual';
  active: boolean;
  phone: string | null;
  trackingUrl: string | null;
  sort: number;
  zones: number;
  connected: boolean;
}
interface Zone {
  courier: string;
  district: string;
  municipality: string;
  zoneCode: string;
  deliveryFeePaisa: number;
  etaDays: number;
  codSupported: boolean;
}
/** One row per district; `zone` is its district-wide zone when the courier delivers there. */
interface DistrictRow {
  district: string;
  province: string;
  zone: Zone | undefined;
}
type Patch = Partial<Record<string, string | number>>;

const DISTRICT_COUNT = NEPAL_PROVINCES.reduce((n, p) => n + p.districts.length, 0);
const KEYS = ['couriers', 'courier-zones'];
const MODES = [
  { value: 'manual', label: 'Manual (ops book it)' },
  { value: 'api', label: 'API (needs integration)' },
];

const defaultZoneCode = (courier: string, district: string) =>
  courier === 'ncm' ? district.toUpperCase() : district;

function ApiState({ c }: { c: Courier }) {
  if (c.mode !== 'api') return <span className="text-muted-foreground">Ops book pickups</span>;
  return c.connected ? (
    <Badge tone="success" dot>
      API connected
    </Badge>
  ) : (
    <Badge tone="warning" dot>
      Not connected
    </Badge>
  );
}

/** Couriers & zones: add partners (API or manual), switch them on/off, set fees per district. */
export default function CouriersPage() {
  const { params, set } = useTableParams({ tab: 'couriers', courier: '', served: '', open: '' });
  const couriers = useQuery({ queryKey: ['couriers'], queryFn: () => api<Courier[]>('/admin/couriers') });
  const [adding, setAdding] = useState(false);
  const tab = params.tab === 'zones' ? 'zones' : 'couriers';

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Couriers & delivery zones"
        description="Buyers are quoted the cheapest active courier for their district (municipality rows win). API couriers book automatically once connected; manual ones appear in Pickups for you to book."
        actions={
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Add courier
          </Button>
        }
      />

      <TabBar
        value={tab}
        onChange={(v) => set({ tab: v, q: '', open: '', served: '', sort: '', dir: '' })}
        tabs={[
          { value: 'couriers', label: 'Couriers', count: couriers.data?.length },
          { value: 'zones', label: 'Zones' },
        ]}
      />

      {tab === 'couriers' ? (
        <CouriersTab
          couriers={couriers.data}
          loading={couriers.isFetching}
          error={couriers.error}
          params={params}
          set={set}
        />
      ) : (
        <ZonesTab couriers={couriers.data} params={params} set={set} />
      )}

      <AddCourier
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(code) => set({ tab: 'zones', courier: code, q: '', open: '' })}
      />
    </div>
  );
}

/* ───────────────────────── Couriers ───────────────────────── */

function CouriersTab({
  couriers,
  loading,
  error,
  params,
  set,
}: {
  couriers: Courier[] | undefined;
  loading: boolean;
  error: Error | null;
  params: ReturnType<typeof useTableParams>['params'];
  set(patch: Patch): void;
}) {
  const { mutate: setActive, isPending: toggling } = useAction<{ code: string; active: boolean }>(
    KEYS,
    'Courier updated',
    ({ code, active }) => api(`/admin/couriers/${code}`, { method: 'PATCH', json: { active } }),
  );
  const page = pageLocally(couriers, params, { search: (c) => `${c.name} ${c.code}` });
  const zonesOf = (code: string) => set({ tab: 'zones', courier: code, q: '', open: '' });

  const columns = useMemo<ColumnDef<Courier>[]>(
    () => [
      {
        id: 'name',
        header: 'Courier',
        cell: ({ row: { original: c } }) => (
          <div>
            <span className="font-semibold">{c.name}</span>
            <span className="block font-mono text-xs text-muted-foreground">{c.code}</span>
          </div>
        ),
      },
      {
        id: 'mode',
        header: 'Booking',
        cell: ({ row: { original: c } }) => (
          <span className="text-muted-foreground">{c.mode === 'api' ? 'API' : 'Manual'}</span>
        ),
      },
      { id: 'api', header: 'Pickups', cell: ({ row: { original: c } }) => <ApiState c={c} /> },
      {
        id: 'zones',
        header: 'Zones',
        meta: { align: 'right' },
        cell: ({ row: { original: c } }) => <span className="tabular-nums">{c.zones}</span>,
      },
      {
        id: 'phone',
        header: 'Phone',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: c } }) => <span className="text-muted-foreground">{c.phone ?? '—'}</span>,
      },
      {
        id: 'active',
        header: 'On',
        meta: { align: 'right' },
        cell: ({ row: { original: c } }) => (
          <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
            <Switch
              label={`${c.name} on`}
              checked={c.active}
              disabled={toggling}
              onChange={(active) => setActive({ code: c.code, active })}
            />
          </span>
        ),
      },
    ],
    [setActive, toggling],
  );

  const open = couriers?.find((c) => c.code === params.open);

  return (
    <>
      <FilterBar>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Courier name or code" />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={page?.items}
          total={page?.total}
          params={params}
          setParams={set}
          loading={loading}
          error={error ? errorMessage(error) : undefined}
          getRowId={(c) => c.code}
          selectedId={String(params.open) || null}
          onRowClick={(c) => set({ open: c.code })}
          rowActions={(c) => [
            { label: 'Edit details', onSelect: () => set({ open: c.code }) },
            { label: 'Edit zones', onSelect: () => zonesOf(c.code) },
            {
              label: c.active ? 'Turn off' : 'Turn on',
              danger: c.active,
              onSelect: () => setActive({ code: c.code, active: !c.active }),
            },
          ]}
          empty={{ title: 'No couriers', body: 'Add a delivery partner to start quoting buyers.' }}
        />
      </TableCard>
      <CourierSheet courier={open} onClose={() => set({ open: '' })} onZones={zonesOf} />
    </>
  );
}

function CourierSheet({
  courier,
  onClose,
  onZones,
}: {
  courier: Courier | undefined;
  onClose(): void;
  onZones(code: string): void;
}) {
  return (
    <Sheet
      open={Boolean(courier)}
      onClose={onClose}
      title={courier?.name ?? 'Courier'}
      description={courier ? <ApiState c={courier} /> : undefined}
      footer={
        courier ? (
          <>
            <Button variant="secondary" icon={Layers} onClick={() => onZones(courier.code)}>
              Edit zones
            </Button>
            <Button type="submit" form="courier-form">
              Save
            </Button>
          </>
        ) : undefined
      }
    >
      {courier && <CourierForm key={courier.code} courier={courier} onSaved={onClose} />}
    </Sheet>
  );
}

function CourierForm({ courier, onSaved }: { courier: Courier; onSaved(): void }) {
  const [d, setD] = useState({
    name: courier.name,
    mode: courier.mode,
    phone: courier.phone ?? '',
    trackingUrl: courier.trackingUrl ?? '',
  });
  const save = useAction<Record<string, unknown>>(KEYS, 'Courier saved', (body) =>
    api(`/admin/couriers/${courier.code}`, { method: 'PATCH', json: body }),
  );
  const toggle = useAction<boolean>(KEYS, 'Courier updated', (active) =>
    api(`/admin/couriers/${courier.code}`, { method: 'PATCH', json: { active } }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        name: d.name.trim(),
        mode: d.mode,
        phone: d.phone.trim() || null,
        trackingUrl: d.trackingUrl.trim() || null,
      },
      { onSuccess: onSaved },
    );
  };
  return (
    <form id="courier-form" onSubmit={submit} className="space-y-4">
      <SwitchRow label="Quote this courier to buyers" hint="Off: buyers aren't offered it anywhere.">
        <Switch
          label="Courier on"
          checked={courier.active}
          disabled={toggle.isPending}
          onChange={(v) => toggle.mutate(v)}
        />
      </SwitchRow>
      <Field label="Code" value={courier.code} disabled hint="Codes can't change; orders refer to them." />
      <Field
        label="Display name"
        required
        minLength={2}
        maxLength={60}
        value={d.name}
        onChange={(e) => setD({ ...d, name: e.target.value })}
      />
      <Field label="Booking">
        <Select value={d.mode} onChange={(e) => setD({ ...d, mode: e.target.value as Courier['mode'] })}>
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Phone"
        type="tel"
        maxLength={30}
        value={d.phone}
        onChange={(e) => setD({ ...d, phone: e.target.value })}
      />
      <Field
        label="Tracking link"
        type="url"
        pattern="https://.*"
        hint="https://…{ref}… ({ref} = courier reference)"
        value={d.trackingUrl}
        onChange={(e) => setD({ ...d, trackingUrl: e.target.value })}
      />
      {save.isPending && <p className="text-sm text-muted-foreground">Saving…</p>}
    </form>
  );
}

function AddCourier({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose(): void;
  onAdded(code: string): void;
}) {
  const blank = { name: '', code: '', mode: 'manual', phone: '', trackingUrl: '' };
  const [f, setF] = useState(blank);
  const create = useAction<Record<string, unknown>>(
    KEYS,
    'Courier added. Now set where it delivers.',
    (body) => api('/admin/couriers', { method: 'POST', json: body }),
  );
  const codeOk = /^[a-z][a-z0-9_]{1,29}$/.test(f.code);
  const close = () => {
    setF(blank);
    onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = f.code.trim().toLowerCase();
    create.mutate(
      {
        code,
        name: f.name.trim(),
        mode: f.mode,
        phone: f.phone.trim() || null,
        trackingUrl: f.trackingUrl.trim() || null,
      },
      {
        onSuccess: () => {
          close();
          onAdded(code);
        },
      },
    );
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      placement="center"
      title="Add a courier"
      description="Then set the districts it delivers to."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-courier"
            loading={create.isPending}
            disabled={!codeOk || f.name.trim().length < 2}
          >
            Add courier
          </Button>
        </>
      }
    >
      <form id="add-courier" onSubmit={submit} className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label="Name"
          required
          minLength={2}
          maxLength={60}
          placeholder="e.g. Upaya City Cargo"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <Field
          label="Code"
          required
          maxLength={30}
          hint="Lowercase, no spaces (e.g. upaya)"
          error={f.code && !codeOk ? 'Start with a letter; letters, digits and _ only' : undefined}
          value={f.code}
          onChange={(e) => setF({ ...f, code: e.target.value.toLowerCase().replace(/\s/g, '') })}
        />
        <Field label="Booking">
          <Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Phone"
          type="tel"
          maxLength={30}
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
        <Field
          label="Tracking link"
          type="url"
          pattern="https://.*"
          className="sm:col-span-2"
          hint="https://…{ref}… ({ref} = courier reference)"
          value={f.trackingUrl}
          onChange={(e) => setF({ ...f, trackingUrl: e.target.value })}
        />
      </form>
    </Sheet>
  );
}

/* ───────────────────────── Zones ───────────────────────── */

function ZonesTab({
  couriers,
  params,
  set,
}: {
  couriers: Courier[] | undefined;
  params: ReturnType<typeof useTableParams>['params'];
  set(patch: Patch): void;
}) {
  const courier = couriers?.find((c) => c.code === params.courier) ?? couriers?.[0];
  const code = courier?.code ?? '';
  const zones = useQuery({
    queryKey: ['courier-zones', code],
    queryFn: () => api<Zone[]>(`/admin/couriers/${code}/zones`),
    enabled: Boolean(code),
    placeholderData: undefined,
  });
  const [bulk, setBulk] = useState(false);
  const remove = useRemoveZone(code);

  const rows = useMemo<DistrictRow[] | undefined>(() => {
    if (!zones.data) return undefined;
    const byDistrict = new Map(zones.data.filter((z) => !z.municipality).map((z) => [z.district, z]));
    return NEPAL_PROVINCES.flatMap((p) =>
      p.districts.map((d) => ({ district: d, province: p.name, zone: byDistrict.get(d) })),
    );
  }, [zones.data]);
  const municipalities = zones.data?.filter((z) => z.municipality) ?? [];
  const served = rows?.filter((r) => r.zone).length ?? 0;

  // Search + "delivers" filter over every district (bulk edit targets this whole set), then page.
  const filtered = useMemo(() => {
    const q = params.q.trim().toLowerCase();
    return rows?.filter(
      (r) =>
        (!q || `${r.district} ${r.province}`.toLowerCase().includes(q)) &&
        (params.served === '' || (params.served === 'yes') === Boolean(r.zone)),
    );
  }, [rows, params.q, params.served]);
  const page = pageLocally(filtered, params, {
    sortValue: (r, k) =>
      k === 'fee' ? (r.zone?.deliveryFeePaisa ?? -1) : k === 'eta' ? (r.zone?.etaDays ?? -1) : r.district,
  });

  const columns = useMemo<ColumnDef<DistrictRow>[]>(
    () => [
      {
        id: 'district',
        header: 'District',
        enableSorting: true,
        cell: ({ row: { original: r } }) => (
          <div>
            <span className="font-medium">{r.district}</span>
            <span className="block text-xs text-muted-foreground">{r.province}</span>
          </div>
        ),
      },
      {
        id: 'delivers',
        header: 'Delivers',
        cell: ({ row: { original: r } }) =>
          r.zone ? (
            <Badge tone="success" dot>
              Yes
            </Badge>
          ) : (
            <Badge dot>No</Badge>
          ),
      },
      {
        id: 'fee',
        header: 'Fee',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: r } }) => (
          <span className="tabular-nums">{r.zone ? formatNpr(r.zone.deliveryFeePaisa) : '—'}</span>
        ),
      },
      {
        id: 'eta',
        header: 'Days',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.zone?.etaDays ?? '—'}</span>,
      },
      {
        id: 'cod',
        header: 'Cash on delivery',
        cell: ({ row: { original: r } }) =>
          r.zone ? (
            <span className={r.zone.codSupported ? '' : 'text-muted-foreground'}>
              {r.zone.codSupported ? 'Yes' : 'No'}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'zoneCode',
        header: 'Zone / branch code',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: r } }) => (
          <span className="font-mono text-xs text-muted-foreground">{r.zone?.zoneCode ?? '—'}</span>
        ),
      },
    ],
    [],
  );

  const open = rows?.find((r) => r.district === params.open);

  if (couriers && !courier)
    return (
      <Card>
        <p className="text-sm text-muted-foreground">Add a courier first.</p>
      </Card>
    );

  return (
    <>
      <FilterBar
        active={Boolean(params.q || params.served)}
        onReset={() => set({ q: '', served: '' })}
        end={
          <>
            {rows && (
              <span className="hidden text-sm tabular-nums text-muted-foreground sm:inline">
                {served} of {DISTRICT_COUNT} districts
              </span>
            )}
            <Button
              variant="secondary"
              icon={Layers}
              disabled={!filtered?.length}
              onClick={() => setBulk(true)}
            >
              Bulk edit
            </Button>
          </>
        }
      >
        <Select
          aria-label="Courier"
          value={code}
          onChange={(e) => set({ courier: e.target.value, open: '' })}
          className="w-auto min-w-40"
        >
          {couriers?.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
              {c.active ? '' : ' (off)'}
            </option>
          ))}
        </Select>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="District or province" />
        <FilterSelect
          label="Delivers"
          allLabel="All districts"
          value={String(params.served)}
          onChange={(v) => set({ served: v })}
          options={[
            { value: 'yes', label: 'Delivers' },
            { value: 'no', label: "Doesn't deliver" },
          ]}
        />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={page?.items}
          total={page?.total}
          params={params}
          setParams={set}
          loading={zones.isFetching}
          error={zones.isError ? errorMessage(zones.error) : undefined}
          getRowId={(r) => r.district}
          selectedId={String(params.open) || null}
          onRowClick={(r) => set({ open: r.district })}
          rowActions={(r) => [
            { label: r.zone ? 'Edit' : 'Start delivering', onSelect: () => set({ open: r.district }) },
            {
              label: 'Stop delivering',
              danger: true,
              hidden: !r.zone,
              onSelect: () => void remove(r.district),
            },
          ]}
          empty={{ title: 'No districts match', body: 'Try another search or filter.' }}
        />
      </TableCard>

      {municipalities.length > 0 && (
        <Card
          title="Municipality overrides"
          description="These win over the district fee for their municipality."
        >
          <ul className="divide-y divide-border rounded-control border border-border text-sm">
            {municipalities.map((z) => (
              <li
                key={`${z.district}-${z.municipality}`}
                className="flex flex-wrap justify-between gap-2 px-3 py-2.5"
              >
                <span>
                  {z.municipality}, <span className="text-muted-foreground">{z.district}</span>
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatNpr(z.deliveryFeePaisa)} · {z.etaDays} days{z.codSupported ? '' : ' · no COD'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {courier && (
        <>
          <ZoneSheet row={open} courier={courier} onClose={() => set({ open: '' })} onRemove={remove} />
          <BulkSheet
            open={bulk}
            courier={courier}
            rows={filtered ?? []}
            all={rows ?? []}
            filteredLabel={params.q || params.served ? 'The districts in this view' : 'All districts'}
            onClose={() => setBulk(false)}
          />
        </>
      )}
    </>
  );
}

function useRemoveZone(code: string) {
  const confirm = useConfirm();
  const del = useAction<string>(KEYS, 'District removed', (district) =>
    api(`/admin/couriers/${code}/zones?district=${encodeURIComponent(district)}`, { method: 'DELETE' }),
  );
  return async (district: string) => {
    const ok = await confirm({
      title: `Stop delivering to ${district}?`,
      body: 'Buyers there are quoted another courier, or none if this was the only one.',
      confirmLabel: 'Stop delivering',
      danger: true,
    });
    if (!ok) return false;
    await del.mutateAsync(district).catch(() => undefined);
    return true;
  };
}

const feeOk = (v: string) => v !== '' && Number(v) >= 0 && Number(v) <= 10_000;
const etaOk = (v: string) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 30;

function ZoneSheet({
  row,
  courier,
  onClose,
  onRemove,
}: {
  row: DistrictRow | undefined;
  courier: Courier;
  onClose(): void;
  onRemove(district: string): Promise<boolean>;
}) {
  return (
    <Sheet
      open={Boolean(row)}
      onClose={onClose}
      placement="center"
      title={row?.district ?? 'District'}
      description={row ? `${row.province} · ${courier.name}` : undefined}
      footer={
        row ? (
          <>
            {row.zone && (
              <Button
                variant="danger"
                onClick={() => void onRemove(row.district).then((done) => done && onClose())}
              >
                Stop delivering
              </Button>
            )}
            <Button type="submit" form="zone-form">
              {row.zone ? 'Save' : 'Start delivering'}
            </Button>
          </>
        ) : undefined
      }
    >
      {row && (
        <ZoneForm key={`${courier.code}-${row.district}`} row={row} courier={courier} onSaved={onClose} />
      )}
    </Sheet>
  );
}

function ZoneForm({ row, courier, onSaved }: { row: DistrictRow; courier: Courier; onSaved(): void }) {
  const z = row.zone;
  const [f, setF] = useState({
    fee: z ? String(z.deliveryFeePaisa / 100) : '',
    eta: z ? String(z.etaDays) : '',
    cod: z?.codSupported ?? true,
    zoneCode: z?.zoneCode ?? defaultZoneCode(courier.code, row.district),
  });
  const save = useZoneSave(courier.code, 'District saved');
  const ok = feeOk(f.fee) && etaOk(f.eta) && f.zoneCode.trim().length > 0;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    save.mutate(
      [
        {
          district: row.district,
          municipality: '',
          zoneCode: f.zoneCode.trim(),
          deliveryFeePaisa: Math.round(Number(f.fee) * 100),
          etaDays: Number(f.eta),
          codSupported: f.cod,
        },
      ],
      { onSuccess: onSaved },
    );
  };
  return (
    <form id="zone-form" onSubmit={submit} className="grid items-start gap-4 sm:grid-cols-2">
      <Field
        label="Fee (Rs)"
        required
        type="number"
        inputMode="numeric"
        min={0}
        max={10000}
        error={f.fee && !feeOk(f.fee) ? 'Use 0–10,000' : undefined}
        value={f.fee}
        onChange={(e) => setF({ ...f, fee: e.target.value })}
      />
      <Field
        label="Days door to door"
        required
        type="number"
        inputMode="numeric"
        min={1}
        max={30}
        error={f.eta && !etaOk(f.eta) ? 'Use 1–30' : undefined}
        value={f.eta}
        onChange={(e) => setF({ ...f, eta: e.target.value })}
      />
      <Field
        label="Zone / branch code"
        className="sm:col-span-2"
        required
        maxLength={60}
        hint="The courier's code for this area"
        value={f.zoneCode}
        onChange={(e) => setF({ ...f, zoneCode: e.target.value })}
      />
      <SwitchRow className="sm:col-span-2" label="Cash on delivery" hint="Buyers here can pay the courier.">
        <Switch label="Cash on delivery" checked={f.cod} onChange={(cod) => setF({ ...f, cod })} />
      </SwitchRow>
      {save.isPending && <p className="text-sm text-muted-foreground sm:col-span-2">Saving…</p>}
    </form>
  );
}

function useZoneSave(code: string, success: string) {
  return useAction<Omit<Zone, 'courier'>[]>(KEYS, success, (zones) =>
    api(`/admin/couriers/${code}/zones`, { method: 'PUT', json: { zones } }),
  );
}

function BulkSheet({
  open,
  courier,
  rows,
  all,
  filteredLabel,
  onClose,
}: {
  open: boolean;
  courier: Courier;
  /** The districts in the current view (search + filter), every page. */
  rows: DistrictRow[];
  all: DistrictRow[];
  filteredLabel: string;
  onClose(): void;
}) {
  const confirm = useConfirm();
  const blank = { target: 'view', fee: '', eta: '', cod: '' };
  const [f, setF] = useState(blank);
  const save = useZoneSave(courier.code, 'Districts updated');
  const close = () => {
    setF(blank);
    onClose();
  };

  // A province means the whole province, not just the part of it in the current view.
  const targets = f.target === 'view' ? rows : all.filter((r) => r.province === f.target);
  const newOnes = targets.filter((r) => !r.zone).length;
  const anyChange = f.fee !== '' || f.eta !== '' || f.cod !== '';
  const error =
    f.fee !== '' && !feeOk(f.fee)
      ? 'Fee: use 0–10,000'
      : f.eta !== '' && !etaOk(f.eta)
        ? 'Days: use 1–30'
        : newOnes > 0 && (f.fee === '' || f.eta === '')
          ? `${newOnes} of these districts don't deliver yet: set both a fee and days to start them.`
          : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!anyChange || error || !targets.length) return;
    const ok = await confirm({
      title: `Update ${targets.length} district${targets.length === 1 ? '' : 's'}?`,
      body: [
        f.fee !== '' && `Fee ${formatNpr(Math.round(Number(f.fee) * 100))}`,
        f.eta !== '' && `${f.eta} days`,
        f.cod !== '' && `cash on delivery ${f.cod === 'yes' ? 'on' : 'off'}`,
      ]
        .filter(Boolean)
        .join(', ')
        .concat(newOnes ? `. ${newOnes} start delivering.` : '.'),
      confirmLabel: 'Update',
    });
    if (!ok) return;
    save.mutate(
      targets.map((r) => ({
        district: r.district,
        municipality: '',
        zoneCode: r.zone?.zoneCode ?? defaultZoneCode(courier.code, r.district),
        deliveryFeePaisa: f.fee !== '' ? Math.round(Number(f.fee) * 100) : r.zone!.deliveryFeePaisa,
        etaDays: f.eta !== '' ? Number(f.eta) : r.zone!.etaDays,
        codSupported: f.cod !== '' ? f.cod === 'yes' : (r.zone?.codSupported ?? true),
      })),
      { onSuccess: close },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      placement="center"
      title="Bulk edit districts"
      description={`${courier.name}. Empty fields stay as they are.`}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="bulk-form"
            loading={save.isPending}
            disabled={!anyChange || Boolean(error) || !targets.length}
          >
            Update {targets.length} district{targets.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <form id="bulk-form" onSubmit={(e) => void submit(e)} className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Apply to" className="sm:col-span-2">
          <Select value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })}>
            <option value="view">
              {filteredLabel} ({rows.length})
            </option>
            {NEPAL_PROVINCES.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} province ({p.districts.length})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fee (Rs)">
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={10000}
            placeholder="Keep"
            value={f.fee}
            onChange={(e) => setF({ ...f, fee: e.target.value })}
          />
        </Field>
        <Field label="Days door to door">
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            placeholder="Keep"
            value={f.eta}
            onChange={(e) => setF({ ...f, eta: e.target.value })}
          />
        </Field>
        <Field label="Cash on delivery" className="sm:col-span-2">
          <Select value={f.cod} onChange={(e) => setF({ ...f, cod: e.target.value })}>
            <option value="">Keep as is (new districts: on)</option>
            <option value="yes">On</option>
            <option value="no">Off</option>
          </Select>
        </Field>
        {error && anyChange && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
      </form>
    </Sheet>
  );
}
