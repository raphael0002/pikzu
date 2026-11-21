'use client';

import { useMutation } from '@tanstack/react-query';
import { ScanBarcode, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { humanize } from '@/lib/search-filters';
import { unitFor, useSegments } from '@/lib/sell';
import type { Category } from '@/lib/types';
import { Button, Field, SegmentedTabs, Select, Switch, TextArea, useToast } from '../ui';

interface Prop {
  type?: string;
  title?: string;
  enum?: string[];
  maxLength?: number;
  format?: string;
}

/** "Expiry (YYYY-MM)" and `format: month` fields are a month, not free text. */
const isMonth = (k: string, p: Prop) =>
  p.format === 'month' || /YYYY-MM/.test(p.title ?? '') || k === 'expiry';
const thisMonth = () => new Date().toISOString().slice(0, 7);
const today = () => new Date().toISOString().slice(0, 10);

/** Required spec keys that are still empty (the API refuses the listing otherwise). */
export function missingSpecs(category: Category, specs: Record<string, unknown>): string[] {
  const required = (category.jsonSchema as { required?: string[] }).required ?? [];
  return required.filter((k) => specs[k] === undefined || specs[k] === '' || specs[k] === null);
}

/**
 * Server-driven category fields (CategoryForm.kt): order and widgets from uiSchema, a segmented
 * control for ≤ 4 short choices, otherwise a select; numbers with unit suffixes; text areas;
 * ISBN with Look up (and barcode scanning where the browser has BarcodeDetector).
 */
export function CategoryForm({
  category,
  value,
  onChange,
  showErrors = false,
}: {
  category: Category;
  value: Record<string, unknown>;
  onChange(next: Record<string, unknown>): void;
  showErrors?: boolean;
}) {
  const schema = category.jsonSchema as { properties?: Record<string, Prop>; required?: string[] };
  const ui = (category.uiSchema ?? {}) as { order?: string[]; widgets?: Record<string, string> };
  const props = schema.properties ?? {};
  const keys = [...(ui.order ?? []), ...Object.keys(props).filter((k) => !ui.order?.includes(k))].filter(
    (k) => props[k],
  );
  const required = new Set(schema.required ?? []);
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v === '' ? undefined : v });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {keys.map((k) => {
        const p = props[k]!;
        const name = p.title ?? humanize(k);
        const label = `${name}${required.has(k) ? '' : ' (optional)'}`;
        const err =
          showErrors && required.has(k) && (value[k] === undefined || value[k] === '')
            ? `Add the ${name.toLowerCase()}`
            : undefined;
        const widget = ui.widgets?.[k];
        if (p.type === 'boolean')
          return (
            <div key={k} className="rounded-md bg-surface-2 px-4">
              <Switch label={name} checked={Boolean(value[k])} onChange={(v) => set(k, v)} />
            </div>
          );
        if (p.enum?.length) {
          const options = p.enum;
          if (useSegments(options))
            return (
              <div key={k} className="space-y-1.5 sm:col-span-2">
                <p className="text-title-s">{label}</p>
                <SegmentedTabs
                  label={label}
                  stretch
                  value={(value[k] as string) ?? ''}
                  onChange={(v) => set(k, v)}
                  items={options.map((o) => ({ value: o, label: humanize(o) }))}
                />
                {err && (
                  <p role="alert" className="text-body-s text-danger">
                    {err}
                  </p>
                )}
              </div>
            );
          return (
            <Select
              key={k}
              label={label}
              value={(value[k] as string) ?? ''}
              onChange={(e) => set(k, e.target.value)}
              error={err}
            >
              <option value="">Choose…</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {humanize(o)}
                </option>
              ))}
            </Select>
          );
        }
        if (widget === 'barcode' || k === 'isbn')
          return (
            <IsbnField
              key={k}
              label={label}
              value={(value[k] as string) ?? ''}
              onChange={(v) => set(k, v)}
              onLookup={(fields) => onChange({ ...value, ...fields })}
            />
          );
        if (widget === 'textarea')
          return (
            <TextArea
              key={k}
              className="sm:col-span-2"
              label={label}
              value={(value[k] as string) ?? ''}
              maxLength={p.maxLength}
              onChange={(e) => set(k, e.target.value)}
              error={err}
            />
          );
        if (p.type === 'number' || p.type === 'integer') {
          const unit = unitFor(k);
          return (
            <Field
              key={k}
              label={label}
              inputMode={p.type === 'integer' ? 'numeric' : 'decimal'}
              value={value[k] === undefined ? '' : String(value[k])}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d.]/g, '');
                set(k, raw === '' ? undefined : p.type === 'integer' ? parseInt(raw, 10) : Number(raw));
              }}
              trailing={unit ?? undefined}
              error={err}
            />
          );
        }
        if (p.format === 'date')
          return (
            <Field
              key={k}
              type="date"
              label={label}
              value={(value[k] as string) ?? ''}
              min={today()}
              onChange={(e) => set(k, e.target.value || undefined)}
              error={err}
            />
          );
        if (isMonth(k, p))
          return (
            <Field
              key={k}
              type="month"
              label={label.replace(/\s*\(YYYY-MM\)/, '')}
              value={(value[k] as string) ?? ''}
              // Expired stock can't be sold: the earliest month is this one.
              min={k === 'expiry' ? thisMonth() : undefined}
              hint={k === 'expiry' ? 'Month and year printed on the pack.' : undefined}
              onChange={(e) => set(k, e.target.value || undefined)}
              error={err}
            />
          );
        return (
          <Field
            key={k}
            label={label}
            value={(value[k] as string) ?? ''}
            maxLength={p.maxLength}
            onChange={(e) => set(k, e.target.value)}
            error={err}
          />
        );
      })}
    </div>
  );
}

type Detector = { detect(source: ImageBitmap): Promise<{ rawValue: string }[]> };

function IsbnField({
  label,
  value,
  onChange,
  onLookup,
}: {
  label: string;
  value: string;
  onChange(v: string): void;
  onLookup(fields: Record<string, unknown>): void;
}) {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  const lookup = useMutation({
    mutationFn: () =>
      api<Record<string, unknown>>(`/books/isbn/${encodeURIComponent(value.replace(/[^\dX]/gi, ''))}`),
    onSuccess: (book) => {
      const fields = Object.fromEntries(
        Object.entries(book).filter(([, v]) => typeof v === 'string' || typeof v === 'number'),
      );
      onLookup(fields);
      toast({ message: 'Book details filled in', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const scan = async (f?: File) => {
    if (!f) return;
    setScanning(true);
    try {
      const Ctor = (window as unknown as { BarcodeDetector: new (o: unknown) => Detector }).BarcodeDetector;
      const codes = await new Ctor({ formats: ['ean_13', 'isbn_13', 'isbn_10'] }).detect(
        await createImageBitmap(f),
      );
      if (codes[0]) onChange(codes[0].rawValue);
      else toast({ message: 'No barcode found. Type the ISBN instead.' });
    } catch {
      toast({ message: 'Couldn’t read the barcode. Type the ISBN instead.' });
    } finally {
      setScanning(false);
    }
  };
  return (
    <div className="flex items-end gap-2 sm:col-span-2">
      <Field
        className="flex-1"
        label={label}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\dXx-]/g, '').slice(0, 17))}
      />
      <Button
        variant="tonal"
        icon={<Search size={17} aria-hidden />}
        loading={lookup.isPending}
        disabled={value.replace(/\D/g, '').length < 10}
        onClick={() => lookup.mutate()}
      >
        Look up
      </Button>
      {canScan && (
        <>
          <Button
            variant="tonal"
            icon={<ScanBarcode size={17} aria-hidden />}
            loading={scanning}
            onClick={() => file.current?.click()}
            aria-label="Scan barcode"
          />
          <input
            ref={file}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void scan(e.target.files?.[0])}
          />
        </>
      )}
    </div>
  );
}
