'use client';

import clsx from 'clsx';
import { formatNpr } from '@pikzu/contracts';
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CITIES,
  CONDITIONS,
  PRICE_PRESETS,
  SIZES,
  SORTS,
  filterCount,
  humanize,
  priceLabel,
  type SearchState,
} from '@/lib/search-filters';
import type { Category } from '@/lib/types';
import { Button, Chip, ChipRow, Field, Sheet } from './ui';

type Section = 'all' | 'category' | 'price' | 'size' | 'condition' | 'city' | 'sort';
type Patch = Partial<Omit<SearchState, 'q' | 'tab'>>;

interface Props {
  state: SearchState;
  onChange(patch: Patch): void;
  categories?: Category[];
  /** Sections not to show (e.g. category on a category page). */
  hide?: Section[];
}

const CLEARED: Patch = {
  category: undefined,
  size: undefined,
  condition: undefined,
  city: undefined,
  min: undefined,
  max: undefined,
};
const PRICE_MAX = 50_000;
const STEP = 500;
const CHEVRON =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

/**
 * Desktop: a sticky filter card with collapsible sections (category, price slider, size,
 * condition, location). Sort and the applied filters live in {@link ResultsBar}.
 */
export function FilterPanel({ state, onChange, categories, hide = [] }: Props) {
  // A hidden section is fixed by the page (e.g. the category page's own category).
  const n = filterCount({
    ...state,
    sort: 'relevance',
    ...(hide.includes('category') && { category: undefined }),
  });
  const show = (s: Section) => !hide.includes(s);
  return (
    <aside
      aria-label="Filters"
      className="hidden self-start rounded-card border border-border bg-surface p-2 lg:block"
    >
      <div className="flex items-center justify-between px-2 pb-2 pt-2">
        <h2 className="text-title-l">Filter products</h2>
        {n > 0 && (
          <button
            type="button"
            onClick={() => onChange(CLEARED)}
            className="text-title-s text-secondary hover:underline"
          >
            Clear all
          </button>
        )}
      </div>
      {show('category') && categories && (
        <Collapsible title="Category" active={Boolean(state.category)}>
          <OptionList
            label="Category"
            value={state.category}
            // Counts are catalogue-wide, so only shown when browsing (not for a typed query).
            options={categories.map((c) => ({
              value: c.slug,
              label: c.name.en,
              count: state.q ? undefined : c.liveCount,
            }))}
            onPick={(category) => onChange({ category })}
          />
        </Collapsible>
      )}
      {show('price') && (
        <Collapsible title="Price" active={state.min !== undefined || state.max !== undefined}>
          <PriceRange state={state} onChange={onChange} />
        </Collapsible>
      )}
      {show('size') && (
        <Collapsible title="Size" active={Boolean(state.size)}>
          <OptionList
            label="Size"
            columns={2}
            value={state.size}
            options={SIZES.map((s) => ({ value: s, label: s }))}
            onPick={(size) => onChange({ size })}
          />
        </Collapsible>
      )}
      {show('condition') && (
        <Collapsible title="Condition" active={Boolean(state.condition)}>
          <OptionList
            label="Condition"
            value={state.condition}
            options={CONDITIONS.map((c) => ({ value: c, label: humanize(c) }))}
            onPick={(condition) => onChange({ condition })}
          />
        </Collapsible>
      )}
      {show('city') && (
        <Collapsible title="Location" active={Boolean(state.city)} last>
          <OptionList
            label="Location"
            value={state.city}
            options={CITIES.map((c) => ({ value: c, label: c }))}
            onPick={(city) => onChange({ city })}
          />
        </Collapsible>
      )}
    </aside>
  );
}

function Collapsible({
  title,
  active,
  last = false,
  children,
}: {
  title: string;
  active?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <details open className={clsx('group py-1.5', !last && 'border-b border-border')}>
      <summary className="flex h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-md bg-surface-2 px-3 text-title-s transition-colors hover:bg-surface-3 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {active && <span className="size-2 rounded-full bg-accent" aria-label="filtered" />}
        </span>
        <ChevronDown
          size={18}
          className="text-muted transition-transform duration-200 group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="px-2 pb-2 pt-3">{children}</div>
    </details>
  );
}

/** Single choice with a checkbox look and optional counts; picking the chosen one clears it. */
function OptionList({
  label,
  value,
  options,
  onPick,
  columns = 1,
}: {
  label: string;
  value?: string;
  options: { value: string; label: string; count?: number }[];
  onPick(v: string | undefined): void;
  columns?: 1 | 2;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={clsx('-mx-1', columns === 2 ? 'grid grid-cols-2 gap-0.5' : 'space-y-0.5')}
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(on ? undefined : o.value)}
            className="press flex min-h-9 w-full items-center gap-2.5 rounded-md px-1.5 text-left text-body-m hover:bg-surface-2"
          >
            <span
              className={clsx(
                'flex size-[18px] shrink-0 items-center justify-center rounded-[4px] border-2 transition-colors',
                on ? 'border-accent bg-accent text-accent-ink' : 'border-border-strong',
              )}
            >
              {on && <Check size={13} strokeWidth={3} aria-hidden />}
            </span>
            <span className={clsx('min-w-0 flex-1 truncate', on && 'font-semibold')}>{o.label}</span>
            {o.count !== undefined && <span className="text-body-s text-muted tabular-nums">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Two-thumb price slider (Rs 0 to 50,000+): drag or arrow keys; applies on release. */
function PriceRange({ state, onChange }: { state: SearchState; onChange(p: Patch): void }) {
  const [lo, setLo] = useState(state.min ?? 0);
  const [hi, setHi] = useState(Math.min(state.max ?? PRICE_MAX, PRICE_MAX));
  useEffect(() => {
    setLo(state.min ?? 0);
    setHi(Math.min(state.max ?? PRICE_MAX, PRICE_MAX));
  }, [state.min, state.max]);
  const track = useRef<HTMLDivElement>(null);
  const live = useRef({ lo, hi });
  live.current = { lo, hi };
  const commit = () => {
    const { lo: a, hi: b } = live.current;
    onChange({ min: a > 0 ? a : undefined, max: b < PRICE_MAX ? b : undefined });
  };
  // Typed amounts: may exceed the slider's range; an inverted range is swapped.
  const commitTyped = () => {
    const a = Math.min(lo, hi);
    const b = Math.max(lo, hi);
    onChange({ min: a > 0 ? a : undefined, max: b < PRICE_MAX ? b : undefined });
  };
  const pct = (v: number) => (Math.min(v, PRICE_MAX) / PRICE_MAX) * 100;
  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const raw = ((clientX - r.left) / r.width) * PRICE_MAX;
    return Math.min(PRICE_MAX, Math.max(0, Math.round(raw / STEP) * STEP));
  };
  const set = (which: 'lo' | 'hi', v: number) =>
    which === 'lo' ? setLo(Math.min(v, live.current.hi - STEP)) : setHi(Math.max(v, live.current.lo + STEP));
  const drag = (which: 'lo' | 'hi') => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => set(which, valueAt(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      commit();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const keys = (which: 'lo' | 'hi') => (e: React.KeyboardEvent) => {
    const cur = which === 'lo' ? lo : hi;
    const delta = {
      ArrowRight: STEP,
      ArrowUp: STEP,
      ArrowLeft: -STEP,
      ArrowDown: -STEP,
      PageUp: 5000,
      PageDown: -5000,
    }[e.key];
    if (e.key === 'Home') set(which, 0);
    else if (e.key === 'End') set(which, PRICE_MAX);
    else if (delta) set(which, cur + delta);
    else return;
    e.preventDefault();
  };
  const thumb = (which: 'lo' | 'hi', value: number, label: string) => (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={PRICE_MAX}
      aria-valuenow={value}
      aria-valuetext={value >= PRICE_MAX ? `${formatNpr(PRICE_MAX * 100)} or more` : formatNpr(value * 100)}
      onPointerDown={drag(which)}
      onKeyDown={keys(which)}
      onKeyUp={(e) => e.key !== 'Tab' && commit()}
      className="absolute top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-accent bg-surface shadow-e1 outline-none focus-visible:ring-4 focus-visible:ring-accent/30 active:cursor-grabbing"
      style={{ left: `${pct(value)}%` }}
    />
  );
  return (
    <div className="space-y-3">
      <div ref={track} className="relative mx-3 h-8">
        <span
          className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-3"
          aria-hidden
        />
        <span
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
          aria-hidden
        />
        {thumb('lo', lo, 'Minimum price')}
        {thumb('hi', hi, 'Maximum price')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(['lo', 'hi'] as const).map((which) => (
          <label key={which} className="space-y-1">
            <span className="text-body-s text-muted">{which === 'lo' ? 'From' : 'To'}</span>
            <span className="flex h-10 items-center gap-1 rounded-md border border-border-strong/60 bg-bg px-2.5 focus-within:border-secondary">
              <span className="text-body-s text-muted">Rs</span>
              <input
                inputMode="numeric"
                aria-label={which === 'lo' ? 'Minimum price in rupees' : 'Maximum price in rupees'}
                value={which === 'lo' ? (lo ? String(lo) : '') : hi >= PRICE_MAX ? '' : String(hi)}
                placeholder={which === 'lo' ? '0' : 'Any'}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/\D/g, '').slice(0, 7) || 0);
                  if (which === 'lo') setLo(n);
                  else setHi(n || PRICE_MAX);
                }}
                onBlur={commitTyped}
                onKeyDown={(e) => e.key === 'Enter' && commitTyped()}
                className="w-full min-w-0 bg-transparent text-body-m tabular-nums outline-none"
              />
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRICE_PRESETS.map((p) => {
          const on = state.min === p.min && state.max === p.max;
          return (
            <Chip
              key={p.label}
              selected={on}
              onClick={() => onChange(on ? { min: undefined, max: undefined } : { min: p.min, max: p.max })}
            >
              {p.label}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Above the results: "Showing N results for 'q'", a sort menu, and the applied filters as
 * removable chips (desktop; phones use the chip bar for sort and filters).
 */
export function ResultsBar({
  state,
  onChange,
  categories,
  hide = [],
  total,
  failed = false,
}: Props & { total?: number; failed?: boolean }) {
  const cat = categories?.find((c) => c.slug === state.category)?.name.en;
  const applied: { key: string; label: string; clear: Patch }[] = [];
  if (state.category && !hide.includes('category'))
    applied.push({ key: 'category', label: cat ?? humanize(state.category), clear: { category: undefined } });
  if (state.min !== undefined || state.max !== undefined)
    applied.push({
      key: 'price',
      label: priceLabel(state.min, state.max),
      clear: { min: undefined, max: undefined },
    });
  if (state.size) applied.push({ key: 'size', label: `Size ${state.size}`, clear: { size: undefined } });
  if (state.condition)
    applied.push({ key: 'condition', label: humanize(state.condition), clear: { condition: undefined } });
  if (state.city) applied.push({ key: 'city', label: state.city, clear: { city: undefined } });
  return (
    <div className="space-y-3">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p className="text-body-m text-muted lg:text-body-l" aria-live="polite">
          {/* On a failed search the grid shows the error and Retry; don't claim it's still searching. */}
          {failed ? null : total === undefined ? (
            'Searching…'
          ) : (
            <>
              Showing <b className="text-text tabular-nums">{total.toLocaleString('en-IN')}</b>{' '}
              {total === 1 ? 'result' : 'results'}
              {state.q ? (
                <>
                  {' '}
                  for <b className="text-text">“{state.q}”</b>
                </>
              ) : cat ? (
                <>
                  {' '}
                  in <b className="text-text">{cat}</b>
                </>
              ) : null}
            </>
          )}
        </p>
        <label className="hidden items-center gap-2 text-body-m text-muted lg:flex">
          Sort by
          <select
            value={state.sort}
            onChange={(e) => onChange({ sort: e.target.value as SearchState['sort'] })}
            className="h-10 cursor-pointer appearance-none rounded-xl border border-border-strong/60 bg-surface bg-[length:16px] bg-[right_10px_center] bg-no-repeat pl-3 pr-9 text-title-s text-text outline-none hover:bg-surface-2 focus:border-secondary"
            style={{ backgroundImage: CHEVRON }}
          >
            {SORTS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {applied.length > 0 && (
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          <span className="text-body-s text-muted">Applied:</span>
          {applied.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => onChange(a.clear)}
              aria-label={`Remove filter ${a.label}`}
              className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-strong/60 bg-surface pl-3 pr-2 text-title-s hover:bg-surface-2"
            >
              {a.label}
              <X size={15} className="text-muted" aria-hidden />
            </button>
          ))}
          {applied.length > 1 && (
            <button
              type="button"
              onClick={() => onChange(CLEARED)}
              className="ml-1 text-title-s text-secondary hover:underline"
            >
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Phones and tablets: a chip bar; each chip opens a sheet for that section. */
export function FilterChipBar({ state, onChange, categories, hide = [] }: Props) {
  const [open, setOpen] = useState<Section | null>(null);
  const n = filterCount({ ...state, ...(hide.includes('category') && { category: undefined }) });
  const cat = categories?.find((c) => c.slug === state.category)?.name.en;
  const chip = (section: Section, label: string, on: boolean) =>
    !hide.includes(section) && (
      <Chip
        key={section}
        selected={on}
        icon={<ChevronDown size={15} aria-hidden />}
        onClick={() => setOpen(section)}
      >
        {label}
      </Chip>
    );
  return (
    <div className="lg:hidden">
      <ChipRow label="Filters">
        <Chip
          selected={n > 0}
          icon={<SlidersHorizontal size={16} aria-hidden />}
          onClick={() => setOpen('all')}
        >
          Filters{n > 0 ? ` · ${n}` : ''}
        </Chip>
        {chip('category', cat ?? 'Category', Boolean(state.category))}
        {chip('price', priceLabel(state.min, state.max), state.min !== undefined || state.max !== undefined)}
        {chip('size', state.size ?? 'Size', Boolean(state.size))}
        {chip(
          'condition',
          state.condition ? humanize(state.condition) : 'Condition',
          Boolean(state.condition),
        )}
        {chip('city', state.city ?? 'Location', Boolean(state.city))}
        {chip('sort', SORTS.find(([s]) => s === state.sort)?.[1] ?? 'Sort', state.sort !== 'relevance')}
      </ChipRow>
      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open === 'all' || open === null ? 'Filters' : SECTION_TITLE[open]}
        placement="bottom"
        footer={
          <Button className="w-full" onClick={() => setOpen(null)}>
            Show results
          </Button>
        }
      >
        <Sections
          state={state}
          onChange={onChange}
          categories={categories}
          hide={hide}
          only={open === 'all' ? undefined : (open ?? undefined)}
        />
      </Sheet>
    </div>
  );
}

const SECTION_TITLE: Record<Section, string> = {
  all: 'Filters',
  category: 'Category',
  price: 'Price',
  size: 'Size',
  condition: 'Condition',
  city: 'Location',
  sort: 'Sort by',
};

function Sections({ state, onChange, categories, hide = [], only }: Props & { only?: Section }) {
  const show = (s: Section) => !hide.includes(s) && (!only || only === s);
  return (
    <div className="space-y-6">
      {show('sort') && (
        <Group title="Sort by" hideTitle={only === 'sort'}>
          {SORTS.map(([value, label]) => (
            <Chip key={value} selected={state.sort === value} onClick={() => onChange({ sort: value })}>
              {label}
            </Chip>
          ))}
        </Group>
      )}
      {show('category') && categories && (
        <Group title="Category" hideTitle={only === 'category'}>
          <Chip selected={!state.category} onClick={() => onChange({ category: undefined })}>
            All
          </Chip>
          {categories.map((c) => (
            <Chip
              key={c.slug}
              selected={state.category === c.slug}
              onClick={() => onChange({ category: c.slug })}
            >
              {c.name.en}
            </Chip>
          ))}
        </Group>
      )}
      {show('price') && <PriceSection state={state} onChange={onChange} hideTitle={only === 'price'} />}
      {show('size') && (
        <Group title="Size" hideTitle={only === 'size'}>
          {SIZES.map((s) => (
            <Chip
              key={s}
              selected={state.size === s}
              onClick={() => onChange({ size: state.size === s ? undefined : s })}
            >
              {s}
            </Chip>
          ))}
        </Group>
      )}
      {show('condition') && (
        <Group title="Condition" hideTitle={only === 'condition'}>
          {CONDITIONS.map((c) => (
            <Chip
              key={c}
              selected={state.condition === c}
              onClick={() => onChange({ condition: state.condition === c ? undefined : c })}
            >
              {humanize(c)}
            </Chip>
          ))}
        </Group>
      )}
      {show('city') && (
        <Group title="Location" hideTitle={only === 'city'}>
          {CITIES.map((c) => (
            <Chip
              key={c}
              selected={state.city === c}
              onClick={() => onChange({ city: state.city === c ? undefined : c })}
            >
              {c}
            </Chip>
          ))}
        </Group>
      )}
    </div>
  );
}

function PriceSection({
  state,
  onChange,
  hideTitle,
}: {
  state: SearchState;
  onChange(p: Patch): void;
  hideTitle?: boolean;
}) {
  const [min, setMin] = useState(state.min?.toString() ?? '');
  const [max, setMax] = useState(state.max?.toString() ?? '');
  useEffect(() => {
    setMin(state.min?.toString() ?? '');
    setMax(state.max?.toString() ?? '');
  }, [state.min, state.max]);
  const lo = min ? Number(min) : undefined;
  const hi = max ? Number(max) : undefined;
  const error = lo !== undefined && hi !== undefined && lo > hi ? 'Min must be below max' : undefined;
  const apply = () => !error && onChange({ min: lo, max: hi });
  return (
    <Group title="Price" hideTitle={hideTitle}>
      {PRICE_PRESETS.map((p) => {
        const on = state.min === p.min && state.max === p.max;
        return (
          <Chip
            key={p.label}
            selected={on}
            onClick={() => onChange(on ? { min: undefined, max: undefined } : { min: p.min, max: p.max })}
          >
            {p.label}
          </Chip>
        );
      })}
      <div className="grid w-full grid-cols-2 gap-2 pt-1">
        <Field
          label="Min"
          prefix="Rs"
          inputMode="numeric"
          value={min}
          onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 7))}
          onBlur={apply}
          onKeyDown={(e) => e.key === 'Enter' && apply()}
        />
        <Field
          label="Max"
          prefix="Rs"
          inputMode="numeric"
          value={max}
          onChange={(e) => setMax(e.target.value.replace(/\D/g, '').slice(0, 7))}
          onBlur={apply}
          onKeyDown={(e) => e.key === 'Enter' && apply()}
          error={error}
        />
      </div>
    </Group>
  );
}

function Group({ title, children, hideTitle }: { title: string; children: ReactNode; hideTitle?: boolean }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className={clsx('mb-2.5 text-title-s', hideTitle && 'sr-only')}>{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
