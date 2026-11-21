'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  DataTable,
  FilterBar,
  pageLocally,
  SearchInput,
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
  Skeleton,
  StatusPill,
  Switch,
  Textarea,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { FormActions, SwitchRow } from '../form-rows';

interface Category {
  slug: string;
  version: number;
  nameEn: string;
  isActive: boolean;
  codAllowed: boolean;
  claimWindowHours: number;
  listings: number;
}

interface FieldSpec {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'choice';
  options?: string[];
}

interface Prop {
  type?: string;
  title?: string;
  enum?: string[];
}

/** Public category shape (only active categories): used to prefill a new version. */
interface PublicCategory {
  requiresImei: boolean;
  jsonSchema: { required?: string[]; properties?: Record<string, Prop> };
  uiSchema: { order?: string[] };
}

/** `open` value for the create form (slugs can't contain '+'). */
const NEW = '+new';
/** Properties every form-built category has; the rest are "extra fields". */
const FIXED = ['itemType', 'brand', 'color', 'condition', 'flaws'];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const keyOf = (label: string) =>
  label
    .trim()
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('');

/**
 * One extra field per line: "Label" (text), "Label: number", or "Label: A, B, C" (choice).
 * `keys` keeps the existing key for a label, so a new version doesn't rename stored specs.
 */
function parseFields(text: string, keys: Map<string, string> = new Map()): FieldSpec[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [label = '', rest] = line.split(':').map((p) => p.trim());
      const key = keys.get(label) ?? keyOf(label);
      if (!rest) return { key, label, kind: 'text' };
      if (rest.toLowerCase() === 'number') return { key, label, kind: 'number' };
      return {
        key,
        label,
        kind: 'choice',
        options: rest
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      };
    });
}

/**
 * Current schema → form text, or null when it uses things this form can't express
 * (IMEI checks, other required fields, yes/no fields…) — republishing would drop them.
 */
function toForm(c: PublicCategory) {
  const props = c.jsonSchema.properties ?? {};
  const required = [...(c.jsonSchema.required ?? [])].sort().join();
  if (c.requiresImei || !props.itemType?.enum || required !== 'condition,itemType') return null;
  const extra = (c.uiSchema.order ?? Object.keys(props)).filter((k) => !FIXED.includes(k));
  if (extra.some((k) => !props[k] || !['string', 'number'].includes(props[k]!.type ?? ''))) return null;
  return {
    types: props.itemType.enum.join(', '),
    fields: extra
      .map((k) => {
        const p = props[k]!;
        const label = p.title ?? k;
        return p.type === 'number' ? `${label}: number` : p.enum ? `${label}: ${p.enum.join(', ')}` : label;
      })
      .join('\n'),
    keys: new Map(extra.map((k) => [props[k]!.title ?? k, k])),
  };
}

/**
 * Categories the app sells in. A new one shows up in the app's sell flow at once: item types,
 * brand, condition, colour and any extra fields become the form.
 */
export default function CategoriesPage() {
  const { params, set, reset } = useTableParams({ open: '' });
  const confirm = useConfirm();
  const list = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/admin/categories') });
  const toggle = useAction<{ slug: string; isActive: boolean }>(
    ['categories'],
    'Category updated',
    ({ slug, isActive }) => api(`/admin/categories/${slug}`, { method: 'PATCH', json: { isActive } }),
  );
  const setVisible = async (c: Category, isActive: boolean) => {
    if (!isActive) {
      const res = await confirm({
        title: `Hide ${c.nameEn}?`,
        body: "Sellers can't pick it in the sell flow. Existing listings stay up.",
        confirmLabel: 'Hide category',
        danger: true,
      });
      if (!res) return;
    }
    toggle.mutate({ slug: c.slug, isActive });
  };

  const columns = useMemo<ColumnDef<Category>[]>(
    () => [
      {
        id: 'nameEn',
        header: 'Category',
        enableSorting: true,
        cell: ({ row: { original: c } }) => (
          <div className="min-w-0">
            <span className="block truncate font-semibold">{c.nameEn}</span>
            <span className="block font-mono text-xs text-muted-foreground">{c.slug}</span>
          </div>
        ),
      },
      {
        id: 'isActive',
        header: 'Status',
        enableSorting: true,
        cell: ({ row: { original: c } }) => <StatusPill value={c.isActive ? 'live' : 'hidden'} />,
      },
      {
        id: 'version',
        header: 'Version',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden sm:table-cell' },
        cell: ({ row: { original: c } }) => (
          <span className="tabular-nums text-muted-foreground">v{c.version}</span>
        ),
      },
      {
        id: 'listings',
        header: 'Live listings',
        enableSorting: true,
        meta: { align: 'right' },
        cell: ({ row: { original: c } }) => (
          <span className="tabular-nums">{c.listings.toLocaleString()}</span>
        ),
      },
      {
        id: 'codAllowed',
        header: 'COD',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: c } }) =>
          c.codAllowed ? <Badge tone="success">Allowed</Badge> : <Badge>Not allowed</Badge>,
      },
      {
        id: 'claimWindowHours',
        header: 'Claim window',
        enableSorting: true,
        meta: { align: 'right', className: 'hidden md:table-cell' },
        cell: ({ row: { original: c } }) => (
          <span className="tabular-nums text-muted-foreground">{c.claimWindowHours} h</span>
        ),
      },
    ],
    [],
  );

  const page = pageLocally(list.data, params, { search: (c) => `${c.nameEn} ${c.slug}` });
  const open = params.open === NEW ? null : list.data?.find((c) => c.slug === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Categories"
        description="What people can sell. A new category shows up in the app's sell flow at once."
        actions={
          <Button icon={Plus} onClick={() => set({ open: NEW })}>
            Add category
          </Button>
        }
      />

      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Name or slug" />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={page?.items}
          total={page?.total}
          params={params}
          setParams={set}
          loading={list.isFetching}
          error={list.isError ? errorMessage(list.error) : undefined}
          getRowId={(c) => c.slug}
          selectedId={String(params.open) || null}
          onRowClick={(c) => set({ open: c.slug })}
          rowActions={(c) => [
            { label: 'Edit', onSelect: () => set({ open: c.slug }) },
            c.isActive
              ? { label: 'Hide', danger: true, onSelect: () => setVisible(c, false) }
              : { label: 'Show', onSelect: () => setVisible(c, true) },
          ]}
          empty={{ title: 'No categories match', body: 'Try another search.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(params.open)}
        onClose={() => set({ open: '' })}
        placement="center"
        size="lg"
        title={open ? `Edit ${open.nameEn}` : 'New category'}
        description={open ? `${open.slug} · v${open.version}` : 'Sellers see it in the sell flow at once.'}
      >
        {params.open === NEW ? (
          <CategoryForm slugs={list.data?.map((c) => c.slug)} onDone={() => set({ open: '' })} />
        ) : open ? (
          <EditCategory
            key={`${open.slug}:${open.version}`}
            c={open}
            onVisible={(v) => setVisible(open, v)}
            busy={toggle.isPending}
          />
        ) : (
          !list.isFetching && <Alert>Category not found.</Alert>
        )}
      </Sheet>
    </div>
  );
}

function EditCategory({ c, onVisible, busy }: { c: Category; onVisible(v: boolean): void; busy: boolean }) {
  const current = useQuery({
    queryKey: ['category-schema', c.slug, c.version],
    queryFn: () => api<PublicCategory>(`/categories/${c.slug}`),
    enabled: c.isActive,
    placeholderData: undefined,
    retry: false,
  });
  const form = current.data ? toForm(current.data) : undefined;

  return (
    <div className="space-y-1">
      <DetailList
        items={[
          [
            'Visible in the sell flow',
            <Switch
              key="v"
              label="Visible in the sell flow"
              checked={c.isActive}
              disabled={busy}
              onChange={onVisible}
            />,
          ],
          [
            'Live listings',
            <span key="v" className="tabular-nums">
              {c.listings.toLocaleString()}
            </span>,
          ],
          ['Cash on delivery', c.codAllowed ? 'Allowed' : 'Not allowed'],
          ['Claim window', `${c.claimWindowHours} hours`],
        ]}
      />

      <SectionTitle>Publish a new version</SectionTitle>
      {!c.isActive ? (
        <Alert>Show the category first to load its form for editing.</Alert>
      ) : current.isError ? (
        <Alert tone="error">{errorMessage(current.error)}</Alert>
      ) : form === undefined ? (
        <Skeleton className="h-40 w-full" />
      ) : form === null ? (
        <Alert tone="warning">
          This category&apos;s form has fields this editor can&apos;t express (like IMEI checks or yes/no
          fields). Publishing from here would drop them, so it&apos;s edited in code.
        </Alert>
      ) : (
        <CategoryForm edit={c} initial={{ types: form.types, fields: form.fields }} keys={form.keys} />
      )}
    </div>
  );
}

function CategoryForm({
  edit,
  initial,
  keys,
  slugs,
  onDone,
}: {
  edit?: Category;
  slugs?: string[];
  initial?: { types: string; fields: string };
  keys?: Map<string, string>;
  onDone?(): void;
}) {
  const confirm = useConfirm();
  const [name, setName] = useState(edit?.nameEn ?? '');
  const [types, setTypes] = useState(initial?.types ?? '');
  const [fields, setFields] = useState(initial?.fields ?? '');
  const [cod, setCod] = useState(edit?.codAllowed ?? true);
  const [claim, setClaim] = useState(String(edit?.claimWindowHours ?? 48));
  const save = useAction<unknown>(
    ['categories', 'category-schema'],
    edit ? 'New version published' : 'Category added',
    (body) => api('/admin/categories', { method: 'POST', json: body }),
  );

  const slug = edit?.slug ?? slugify(name);
  const typeList = types
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const claimOk = /^\d+$/.test(claim) && Number(claim) >= 24 && Number(claim) <= 168;
  const valid = name.trim().length >= 2 && slug.length >= 3 && typeList.length > 0 && claimOk;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    if (edit) {
      const res = await confirm({
        title: `Publish ${edit.nameEn} v${edit.version + 1}?`,
        body: 'New listings use the new form. Existing listings keep the version they were made with.',
        confirmLabel: 'Publish',
      });
      if (!res) return;
    }
    save.mutate(
      {
        slug,
        nameEn: name.trim(),
        types: typeList,
        fields: parseFields(fields, keys),
        codAllowed: cod,
        claimWindowHours: Number(claim),
      },
      {
        onSuccess: () => {
          if (onDone) onDone();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field
        label="Name"
        hint={
          edit
            ? undefined
            : slugs?.includes(slug)
              ? `“${slug}” exists: this publishes a new version of it.`
              : slug
                ? `Slug: ${slug}`
                : undefined
        }
      >
        <Input
          required
          maxLength={60}
          placeholder="Cars & Bikes"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Item types" hint="Comma separated, e.g. Car, Motorbike, Scooter">
        <Input required value={types} onChange={(e) => setTypes(e.target.value)} />
      </Field>
      <Field
        label="Extra fields (optional)"
        hint="One per line: “Label” for text, “Label: number”, or “Label: A, B, C” for a choice. Brand, condition, colour and flaws are always included."
      >
        <Textarea
          rows={4}
          placeholder={'Year: number\nFuel: Petrol, Diesel, Electric\nModel'}
          value={fields}
          onChange={(e) => setFields(e.target.value)}
        />
      </Field>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label="Claim window"
          hint="Hours, 24 – 168"
          error={claimOk ? undefined : 'Between 24 and 168 hours'}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={24}
            max={168}
            value={claim}
            onChange={(e) => setClaim(e.target.value)}
          />
        </Field>
      </div>
      <SwitchRow label="Cash on delivery allowed">
        <Switch label="Cash on delivery allowed" checked={cod} onChange={setCod} />
      </SwitchRow>
      <FormActions>
        <Button type="submit" icon={edit ? undefined : Plus} loading={save.isPending} disabled={!valid}>
          {edit ? `Publish v${edit.version + 1}` : 'Add category'}
        </Button>
      </FormActions>
    </form>
  );
}
