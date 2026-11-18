'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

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

/** One extra field per line: "Label" (text), "Label: number", or "Label: A, B, C" (choice). */
function parseFields(text: string): FieldSpec[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [label = '', rest] = line.split(':').map((p) => p.trim());
      if (!rest) return { key: keyOf(label), label, kind: 'text' };
      if (rest.toLowerCase() === 'number') return { key: keyOf(label), label, kind: 'number' };
      return {
        key: keyOf(label),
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
 * Categories the app sells in. A new one shows up in the app's sell flow at once: item types,
 * brand, condition, colour and any extra fields become the form.
 */
export default function CategoriesPage() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/admin/categories') });
  const refresh = () => void client.invalidateQueries({ queryKey: ['categories'] });
  const create = useMutation({
    mutationFn: (body: unknown) => api('/admin/categories', { method: 'POST', json: body }),
    onSuccess: refresh,
  });
  const toggle = useMutation({
    mutationFn: ({ slug, isActive }: { slug: string; isActive: boolean }) =>
      api(`/admin/categories/${slug}`, { method: 'PATCH', json: { isActive } }),
    onSuccess: refresh,
  });

  const [name, setName] = useState('');
  const [types, setTypes] = useState('');
  const [fields, setFields] = useState('');
  const [cod, setCod] = useState(true);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      {
        slug: slugify(name),
        nameEn: name.trim(),
        types: types
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        fields: parseFields(fields),
        codAllowed: cod,
      },
      {
        onSuccess: () => {
          setName('');
          setTypes('');
          setFields('');
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Categories</h1>
      <Card>
        <form onSubmit={submit} className="space-y-3">
          <Field
            label="Name"
            required
            placeholder="Cars & Bikes"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field
            label="Item types"
            hint="Comma separated, e.g. Car, Motorbike, Scooter"
            required
            value={types}
            onChange={(e) => setTypes(e.target.value)}
          />
          <label className="block space-y-1">
            <span className="text-sm font-medium">Extra fields (optional)</span>
            <textarea
              className="w-full rounded-card border border-border bg-surface p-3 outline-none focus:border-accent"
              rows={4}
              placeholder={'Year: number\nFuel: Petrol, Diesel, Electric\nModel'}
              value={fields}
              onChange={(e) => setFields(e.target.value)}
            />
            <span className="block text-xs text-muted">
              One per line: “Label” for text, “Label: number”, or “Label: A, B, C” for a choice. Brand,
              condition, colour and flaws are always included.
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={cod} onChange={(e) => setCod(e.target.checked)} /> Cash on
            delivery allowed
          </label>
          <Button type="submit" disabled={create.isPending || !name.trim()}>
            Add category
          </Button>
          {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
        </form>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.data?.map((c) => (
          <Card key={c.slug} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {c.nameEn} {!c.isActive && <span className="text-sm text-muted">(hidden)</span>}
              </p>
              <p className="text-sm text-muted">
                {c.slug} · v{c.version} · {c.listings} live · {c.codAllowed ? 'COD' : 'no COD'} ·{' '}
                {c.claimWindowHours} h claims
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => toggle.mutate({ slug: c.slug, isActive: !c.isActive })}
            >
              {c.isActive ? 'Hide' : 'Show'}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
