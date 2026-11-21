'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Banknote, PhoneCall } from 'lucide-react';
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import {
  DataTable,
  FilterBar,
  FilterSelect,
  SearchInput,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import {
  Badge,
  Button,
  DetailList,
  Field,
  Input,
  PageHeader,
  SectionTitle,
  Select,
  Textarea,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { localDateTime } from '@/lib/datetime';
import { formatNpr, humanize, METHOD, when } from '@/lib/format';
import { useAction, usePaged } from '@/lib/hooks';
import { FormActions } from '../form-rows';

interface Courier {
  code: string;
  name: string;
  active: boolean;
}
interface Pickup {
  id: string;
  number: string;
  courier: string | null;
  paymentMethod: string;
  totalPaisa: number;
  shippingDistrict: string;
  shippingMunicipality: string;
  createdAt: string;
  title: string;
  itemCount: number;
  packedAt: string | null;
  weightKg: number | null;
  seller: { handle: string; displayName: string; city: string | null };
  items: { titleSnapshot: string }[];
}

const FILTERS = ['courier'];
const EVENT_STATUSES = ['picked_up', 'in_transit', 'delivered', 'failed', 'returned', 'cancelled'];
/** Orders without a courier go with the default partner. */
const DEFAULT_COURIER = 'ncm';

const useCouriers = () =>
  useQuery({ queryKey: ['couriers'], queryFn: () => api<Courier[]>('/admin/couriers') });

function CourierOptions({ couriers }: { couriers: Courier[] | undefined }) {
  return couriers?.map((c) => (
    <option key={c.code} value={c.code}>
      {c.name}
      {c.active ? '' : ' (off)'}
    </option>
  ));
}

/** Pickups to book by hand (couriers without a connected API), phone status updates and COD remittances. */
export default function LogisticsPage() {
  const { params, set, reset } = useTableParams({ courier: '', open: '' });
  const list = usePaged<Pickup>('admin-pickups', '/admin/pickups', params, FILTERS);
  const couriers = useCouriers();
  const [form, setForm] = useState<'event' | 'remittance' | null>(null);
  const courierName = useCallback(
    (code: string | null) =>
      couriers.data?.find((c) => c.code === (code ?? DEFAULT_COURIER))?.name ?? code ?? 'Default',
    [couriers.data],
  );

  const columns = useMemo<ColumnDef<Pickup>[]>(
    () => [
      {
        id: 'number',
        header: 'Order',
        cell: ({ row: { original: p } }) => (
          <div>
            <span className="font-semibold">{p.number}</span>
            <span className="block text-xs text-muted-foreground">
              {p.paymentMethod === 'cod' ? `Collect ${formatNpr(p.totalPaisa)}` : 'Prepaid'}
            </span>
          </div>
        ),
      },
      {
        id: 'item',
        header: 'Item',
        meta: { className: 'max-w-[240px]' },
        cell: ({ row: { original: p } }) => (
          <span className="block truncate">
            {p.title}
            {p.itemCount > 1 && <span className="text-muted-foreground"> +{p.itemCount - 1}</span>}
          </span>
        ),
      },
      {
        id: 'route',
        header: 'Shop → buyer',
        cell: ({ row: { original: p } }) => (
          <div className="min-w-0">
            <span className="block">
              @{p.seller.handle}
              {p.seller.city && <span className="text-muted-foreground"> · {p.seller.city}</span>}
            </span>
            <span className="block text-xs text-muted-foreground">
              {p.shippingMunicipality}, {p.shippingDistrict}
            </span>
          </div>
        ),
      },
      {
        id: 'courier',
        header: 'Courier',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="text-muted-foreground">{courierName(p.courier)}</span>
        ),
      },
      {
        id: 'packed',
        header: 'Packed',
        cell: ({ row: { original: p } }) =>
          p.packedAt ? (
            <Badge tone="success" dot>
              {when(p.packedAt)}
              {p.weightKg ? ` · ${p.weightKg} kg` : ''}
            </Badge>
          ) : (
            <Badge dot>Not yet</Badge>
          ),
      },
      {
        id: 'createdAt',
        header: 'Ordered',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: p } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{when(p.createdAt)}</span>
        ),
      },
    ],
    [courierName],
  );

  const open = list.data?.items.find((p) => p.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Pickups"
        description="Paid or cash-on-delivery orders whose courier has no connected API. Packed ones come first: call the courier, then record their reference."
        actions={
          <>
            <Button variant="secondary" icon={PhoneCall} onClick={() => setForm('event')}>
              Record courier status
            </Button>
            <Button variant="secondary" icon={Banknote} onClick={() => setForm('remittance')}>
              Record COD remittance
            </Button>
          </>
        }
      />

      <FilterBar active={Boolean(params.q || params.courier)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="PZ100012 or @shop" />
        <FilterSelect
          label="Courier"
          value={String(params.courier)}
          onChange={(v) => set({ courier: v })}
          options={(couriers.data ?? []).map((c) => ({ value: c.code, label: c.name }))}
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
          getRowId={(p) => p.id}
          selectedId={String(params.open) || null}
          onRowClick={(p) => set({ open: p.id })}
          empty={{ title: 'Nothing to book', body: 'Every waiting order is with a courier.' }}
        />
      </TableCard>

      <PickupSheet
        pickup={open}
        couriers={couriers.data}
        courierName={courierName}
        onClose={() => set({ open: '' })}
      />
      <EventSheet open={form === 'event'} onClose={() => setForm(null)} />
      <RemittanceSheet open={form === 'remittance'} couriers={couriers.data} onClose={() => setForm(null)} />
    </div>
  );
}

function PickupSheet({
  pickup: p,
  couriers,
  courierName,
  onClose,
}: {
  pickup: Pickup | undefined;
  couriers: Courier[] | undefined;
  courierName(code: string | null): string;
  onClose(): void;
}) {
  return (
    <Sheet
      open={Boolean(p)}
      onClose={onClose}
      size="lg"
      title={p ? `Pickup for ${p.number}` : 'Pickup'}
      description={p ? (p.packedAt ? 'Packed and waiting for the courier' : 'Not packed yet') : undefined}
    >
      {p && (
        <div className="space-y-1">
          <DetailList
            items={[
              ['Shop', `${p.seller.displayName} (@${p.seller.handle})`],
              ['Pick up in', p.seller.city ?? '—'],
              ['Deliver to', `${p.shippingMunicipality}, ${p.shippingDistrict}`],
              [
                'Payment',
                p.paymentMethod === 'cod' ? 'Cash on delivery' : (METHOD[p.paymentMethod] ?? p.paymentMethod),
              ],
              [
                p.paymentMethod === 'cod' ? 'Collect' : 'Total',
                <span key="t" className="tabular-nums">
                  {formatNpr(p.totalPaisa)}
                </span>,
              ],
              ['Courier', courierName(p.courier)],
              ['Ordered', when(p.createdAt)],
              [
                'Packed',
                p.packedAt ? `${when(p.packedAt)}${p.weightKg ? ` · ${p.weightKg} kg` : ''}` : 'Not yet',
              ],
            ]}
          />

          <SectionTitle>Items</SectionTitle>
          <ul className="divide-y divide-border rounded-control border border-border text-sm">
            {(p.items.length ? p.items.map((i) => i.titleSnapshot) : [p.title]).map((t, i) => (
              <li key={i} className="truncate px-3 py-2.5">
                {t}
              </li>
            ))}
          </ul>

          <SectionTitle>Book the pickup</SectionTitle>
          <BookingForm key={p.id} pickup={p} couriers={couriers} onDone={onClose} />
        </div>
      )}
    </Sheet>
  );
}

function BookingForm({
  pickup,
  couriers,
  onDone,
}: {
  pickup: Pickup;
  couriers: Courier[] | undefined;
  onDone(): void;
}) {
  const [courier, setCourier] = useState(
    pickup.courier ??
      (couriers?.some((c) => c.code === DEFAULT_COURIER)
        ? DEFAULT_COURIER
        : (couriers?.[0]?.code ?? DEFAULT_COURIER)),
  );
  const [ref, setRef] = useState('');
  const book = useAction(['admin-pickups'], 'Pickup booked');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    book.mutate(
      { url: '/admin/shipments/book-manual', body: { orderId: pickup.id, courier, courierRef: ref.trim() } },
      { onSuccess: onDone },
    );
  };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-control border border-border bg-surface-2/50 p-3">
      <p className="text-sm text-muted-foreground">
        Call the courier, book the pickup, then save the reference they give you.
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Courier">
          <Select value={courier} onChange={(e) => setCourier(e.target.value)}>
            <CourierOptions couriers={couriers} />
          </Select>
        </Field>
        <Field
          label="Courier reference"
          required
          minLength={3}
          maxLength={60}
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
      </div>
      <FormActions>
        <Button type="submit" loading={book.isPending} disabled={ref.trim().length < 3}>
          Save booking
        </Button>
      </FormActions>
    </form>
  );
}

function EventSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const blank = { orderId: '', status: 'picked_up', note: '' };
  const [f, setF] = useState(blank);
  const save = useAction(['admin-pickups'], 'Shipment status recorded');
  const close = () => {
    setF(blank);
    onClose();
  };
  const idOk = /^[0-9a-f-]{36}$/i.test(f.orderId.trim());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        url: `/admin/shipments/${f.orderId.trim()}/events`,
        body: { status: f.status, note: f.note.trim() || undefined },
      },
      { onSuccess: close },
    );
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      placement="center"
      title="Record a courier status"
      description="For updates the courier gave by phone on a booked shipment."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="event-form" loading={save.isPending} disabled={!idOk}>
            Apply status
          </Button>
        </>
      }
    >
      <form id="event-form" onSubmit={submit} className="space-y-4">
        <Field
          label="Order ID"
          required
          hint="Copy it from the order's page address (…?open=<id>)."
          error={f.orderId && !idOk ? 'That is not an order ID' : undefined}
          value={f.orderId}
          onChange={(e) => setF({ ...f, orderId: e.target.value })}
        />
        <Field label="Status">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            {EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note" hint="Optional, shown in the order history">
          <Textarea maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </form>
    </Sheet>
  );
}

interface Line {
  orderNumber: string;
  collectedPaisa: number;
  deductionPaisa: number;
}

/** "PZ100001,1385,115" per line → remittance items; returns the first bad line number. */
function parseLines(text: string): { items: Line[]; bad: number | null } {
  const rows = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const items: Line[] = [];
  for (const [i, l] of rows.entries()) {
    const [orderNumber = '', collected = '', deduction = '0'] = l.split(',').map((x) => x.trim());
    const c = Number(collected);
    const d = Number(deduction || 0);
    if (!/^PZ\d+$/i.test(orderNumber) || !(c > 0) || !(d >= 0)) return { items, bad: i + 1 };
    items.push({
      orderNumber: orderNumber.toUpperCase(),
      collectedPaisa: Math.round(c * 100),
      deductionPaisa: Math.round(d * 100),
    });
  }
  return { items, bad: null };
}

function RemittanceSheet({
  open,
  couriers,
  onClose,
}: {
  open: boolean;
  couriers: Courier[] | undefined;
  onClose(): void;
}) {
  const confirm = useConfirm();
  const blank = () => ({ courier: '', reference: '', receivedAt: localDateTime(new Date()), lines: '' });
  const [f, setF] = useState(blank);
  const save = useAction(['admin-pickups'], 'Remittance recorded');
  const courier = f.courier || couriers?.[0]?.code || '';
  const parsed = parseLines(f.lines);
  const collected = parsed.items.reduce((s, l) => s + l.collectedPaisa, 0);
  const deducted = parsed.items.reduce((s, l) => s + l.deductionPaisa, 0);
  const ready =
    Boolean(courier) && f.reference.trim().length >= 3 && parsed.items.length > 0 && parsed.bad === null;

  const close = () => {
    setF(blank());
    onClose();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const ok = await confirm({
      title: `Record ${parsed.items.length} order${parsed.items.length === 1 ? '' : 's'}?`,
      body: `${formatNpr(collected)} collected, ${formatNpr(deducted)} deducted by the courier, ${formatNpr(collected - deducted)} received.`,
      confirmLabel: 'Record remittance',
    });
    if (!ok) return;
    save.mutate(
      {
        url: '/admin/cod-remittances',
        body: {
          courier,
          reference: f.reference.trim(),
          receivedAt: new Date(f.receivedAt).toISOString(),
          items: parsed.items,
        },
      },
      { onSuccess: close },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      placement="center"
      size="lg"
      title="Record a COD remittance"
      description="Cash the courier collected on delivery and paid to Pikzu."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="remittance-form" loading={save.isPending} disabled={!ready}>
            Record remittance
          </Button>
        </>
      }
    >
      <form id="remittance-form" onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Courier">
            <Select value={courier} onChange={(e) => setF({ ...f, courier: e.target.value })}>
              <CourierOptions couriers={couriers} />
            </Select>
          </Field>
          <Field
            label="Reference"
            hint="The courier's remittance reference"
            required
            maxLength={80}
            value={f.reference}
            onChange={(e) => setF({ ...f, reference: e.target.value })}
          />
          <Field label="Received on">
            <Input
              type="datetime-local"
              required
              max={localDateTime(new Date())}
              value={f.receivedAt}
              onChange={(e) => setF({ ...f, receivedAt: e.target.value })}
            />
          </Field>
        </div>
        <Field
          label="Orders"
          hint="One per line: order number, collected rupees, deduction rupees"
          error={parsed.bad !== null ? `Line ${parsed.bad} doesn't look like PZ100001,1385,115` : undefined}
        >
          <Textarea
            rows={6}
            required
            className="font-mono"
            placeholder="PZ100001,1385,115"
            value={f.lines}
            onChange={(e) => setF({ ...f, lines: e.target.value })}
          />
        </Field>
        {parsed.items.length > 0 && parsed.bad === null && (
          <p className="text-sm tabular-nums text-muted-foreground">
            {parsed.items.length} order{parsed.items.length === 1 ? '' : 's'} · {formatNpr(collected)}{' '}
            collected · {formatNpr(deducted)} deducted ·{' '}
            <span className="text-text">{formatNpr(collected - deducted)} received</span>
          </p>
        )}
      </form>
    </Sheet>
  );
}
