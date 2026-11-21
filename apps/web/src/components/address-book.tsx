'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NEPAL_PROVINCES } from '@pikzu/contracts';
import clsx from 'clsx';
import { CheckCircle2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  EMPTY_ADDRESS,
  PROVINCES,
  addressErrors,
  toAddressBody,
  toAddressDraft,
  type AddressDraft,
} from '@/lib/address';
import { api, errorMessage } from '@/lib/api';
import type { Address } from '@/lib/types';
import { Alert, Button, Confirm, Field, IconButton, ListRowsSkeleton, Select, Sheet, useToast } from './ui';

export function useAddresses() {
  return useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/addresses') });
}

export const addressLine = (a: Address) =>
  `${a.tole}, ward ${a.ward}, ${a.municipality}, ${a.district} · near ${a.landmark}`;

/**
 * New or edited address with Android's Nepal rules; errors show next to fields after a submit.
 * Pass [initial] to edit a saved address in place.
 */
export function AddressForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: Address;
  onSaved(a: Address): void;
  onCancel?: () => void;
}) {
  const qc = useQueryClient();
  const [a, setA] = useState<AddressDraft>(() => (initial ? toAddressDraft(initial) : EMPTY_ADDRESS));
  const [tried, setTried] = useState(false);
  const errors = tried ? addressErrors(a) : {};
  const province = NEPAL_PROVINCES[Number(a.province) - 1];
  const known = province?.districts ?? [];
  // An older address typed by hand may name a district outside the list: keep it selectable.
  const districts = !a.district || known.includes(a.district) ? known : [a.district, ...known];
  const towns = province?.cities.filter((c) => c.district === a.district).map((c) => c.name) ?? [];
  const set = (k: keyof AddressDraft) => (e: { target: { value: string } }) =>
    setA((x) => ({ ...x, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () =>
      initial
        ? api<Address>(`/addresses/${initial.id}`, { method: 'PATCH', json: toAddressBody(a) })
        : api<Address>('/addresses', { method: 'POST', json: toAddressBody(a) }),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['addresses'] });
      // Same address id, new place: the delivery fee must be quoted again.
      if (initial) void qc.invalidateQueries({ queryKey: ['quote'] });
      onSaved(saved);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(addressErrors(a)).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    save.mutate();
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      {save.isError && (
        <Alert tone="error" className="sm:col-span-2">
          {errorMessage(save.error)}
        </Alert>
      )}
      <Field
        label="Recipient name"
        autoComplete="name"
        value={a.recipientName}
        onChange={set('recipientName')}
        error={errors.recipientName}
      />
      <Field
        label="Mobile number"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="98XXXXXXXX"
        value={a.phone}
        onChange={(e) => setA((x) => ({ ...x, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
        error={errors.phone}
      />
      <Select
        label="Province"
        value={a.province}
        // A new province means a new district list: clear the district and municipality.
        onChange={(e) => setA((x) => ({ ...x, province: e.target.value, district: '', municipality: '' }))}
        error={errors.province}
      >
        {PROVINCES.map((p, i) => (
          <option key={p} value={i + 1}>
            {i + 1} · {p}
          </option>
        ))}
      </Select>
      <Select
        label="District"
        value={a.district}
        onChange={(e) => setA((x) => ({ ...x, district: e.target.value, municipality: '' }))}
        error={errors.district}
      >
        <option value="" disabled>
          Choose a district
        </option>
        {districts.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
      <Field
        label="Municipality"
        list="address-municipalities"
        autoComplete="address-level2"
        placeholder={towns[0] ? `e.g. ${towns[0]}` : 'Municipality or rural municipality'}
        value={a.municipality}
        onChange={set('municipality')}
        error={errors.municipality}
      />
      <datalist id="address-municipalities">
        {towns.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <Field
        label="Ward"
        inputMode="numeric"
        value={a.ward}
        onChange={(e) => setA((x) => ({ ...x, ward: e.target.value.replace(/\D/g, '').slice(0, 2) }))}
        error={errors.ward}
      />
      <Field
        label="Tole / street"
        autoComplete="address-line1"
        value={a.tole}
        onChange={set('tole')}
        error={errors.tole}
      />
      <Field
        label="Landmark"
        placeholder="e.g. opposite Bhatbhateni"
        value={a.landmark}
        onChange={set('landmark')}
        error={errors.landmark}
        hint="Couriers in Nepal find you by landmarks."
      />
      <div className="flex gap-2 sm:col-span-2">
        {onCancel && (
          <Button variant="tonal" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" loading={save.isPending} className="flex-1">
          {initial ? 'Save changes' : 'Save address'}
        </Button>
      </div>
    </form>
  );
}

/**
 * Address book as selectable cards (checkout) or a manageable list (Account → Addresses):
 * select, add new or edit (sheet), delete (confirm).
 */
export function AddressBook({
  selected,
  onSelect,
  manage = false,
}: {
  selected?: string;
  onSelect?: (id: string) => void;
  manage?: boolean;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const list = useAddresses();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [del, setDel] = useState<Address | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api(`/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDel(null);
      void qc.invalidateQueries({ queryKey: ['addresses'] });
      toast({ message: 'Address removed' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  if (list.isPending) return <ListRowsSkeleton rows={2} />;
  const items = list.data ?? [];
  if (!items.length && !manage)
    return (
      <div className="rounded-card border border-dashed border-border-strong p-4">
        <p className="mb-4 text-body-m text-muted">Where should we deliver? Add your first address.</p>
        <AddressForm onSaved={(a) => onSelect?.(a.id)} />
      </div>
    );
  return (
    <>
      <ul
        className="grid gap-2.5 sm:grid-cols-2"
        role={onSelect ? 'radiogroup' : undefined}
        aria-label="Delivery address"
      >
        {items.map((a) => {
          const on = selected === a.id;
          return (
            <li key={a.id} className="relative">
              <button
                type="button"
                role={onSelect ? 'radio' : undefined}
                aria-checked={onSelect ? on : undefined}
                onClick={() => onSelect?.(a.id)}
                className={clsx(
                  'press flex h-full w-full items-start gap-3 rounded-card border-2 bg-surface p-4 text-left',
                  on
                    ? 'border-accent shadow-e2'
                    : 'border-transparent shadow-e1 hover:border-border-strong/50',
                  !onSelect && 'cursor-default',
                )}
              >
                {on ? (
                  <CheckCircle2 size={20} className="mt-0.5 shrink-0 fill-accent text-ink" aria-hidden />
                ) : (
                  <MapPin size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                )}
                <span className={clsx('min-w-0', manage ? 'pr-20' : 'pr-10')}>
                  <span className="block text-title-s">
                    {a.recipientName} · <span className="tabular-nums">{a.phone}</span>
                  </span>
                  <span className="block text-body-s text-muted">{addressLine(a)}</span>
                  {a.isDefault && (
                    <span className="mt-1 inline-block rounded-full bg-surface-2 px-2 text-label">
                      Default
                    </span>
                  )}
                </span>
              </button>
              <div className="absolute right-2 top-2 flex">
                <IconButton
                  label={`Edit address for ${a.recipientName}`}
                  size="sm"
                  onClick={() => setEditing(a)}
                >
                  <Pencil size={16} aria-hidden />
                </IconButton>
                {manage && (
                  <IconButton label={`Remove ${a.label || 'address'}`} size="sm" onClick={() => setDel(a)}>
                    <Trash2 size={16} aria-hidden />
                  </IconButton>
                )}
              </div>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="press flex h-full min-h-20 w-full items-center justify-center gap-2 rounded-card border-2 border-dashed border-border-strong/60 p-4 text-title-s text-muted hover:border-border-strong hover:text-text"
          >
            <Plus size={18} aria-hidden /> Add new address
          </button>
        </li>
      </ul>
      <Sheet open={adding} onClose={() => setAdding(false)} title="New address" size="lg">
        <AddressForm
          onCancel={() => setAdding(false)}
          onSaved={(a) => {
            setAdding(false);
            onSelect?.(a.id);
            toast({ message: 'Address saved', tone: 'success' });
          }}
        />
      </Sheet>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Edit address" size="lg">
        {editing && (
          <AddressForm
            key={editing.id}
            initial={editing}
            onCancel={() => setEditing(null)}
            onSaved={(a) => {
              setEditing(null);
              onSelect?.(a.id);
              toast({ message: 'Address updated', tone: 'success' });
            }}
          />
        )}
      </Sheet>
      <Confirm
        open={del !== null}
        onClose={() => setDel(null)}
        onConfirm={() => del && remove.mutate(del.id)}
        loading={remove.isPending}
        danger
        title="Remove this address?"
        body={del ? addressLine(del) : undefined}
        confirmLabel="Remove"
      />
    </>
  );
}
