'use client';

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table';
import { format, parseISO } from 'date-fns';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  Inbox,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DateRange } from 'react-day-picker';
import { Button as UiButton } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Calendar } from '@/components/ui/calendar';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select as UiSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { Button, EmptyState, Skeleton } from './kit';
import { Menu, type MenuAction } from './overlay';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Extra classes for th/td (width, alignment, hide on phones: 'hidden md:table-cell'). */
    className?: string;
    align?: 'right' | 'center';
  }
}

export const PAGE_SIZES = [10, 25, 50, 100] as const;

/* ───────────────────────── URL-backed table state ───────────────────────── */

export interface TableParams {
  q: string;
  page: number;
  size: number;
  sort: string;
  dir: 'asc' | 'desc';
  /** Any other filter (status, method, from, to …). Empty string = not set. */
  [filter: string]: string | number;
}

/**
 * Table state lives in the URL (shareable, survives reload and back). Changing any filter
 * resets to page 1. `defaults` also lists which filter keys exist.
 */
export function useTableParams(
  defaults: Partial<Record<string, string>> & { sort?: string; dir?: 'asc' | 'desc'; size?: number } = {},
) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const params = useMemo<TableParams>(() => {
    const out: TableParams = {
      q: search.get('q') ?? '',
      page: Math.max(1, Number(search.get('page')) || 1),
      size: PAGE_SIZES.includes(Number(search.get('size')) as 25)
        ? Number(search.get('size'))
        : (defaults.size ?? 25),
      sort: search.get('sort') ?? defaults.sort ?? '',
      dir: (search.get('dir') as 'asc' | 'desc') ?? defaults.dir ?? 'desc',
    };
    for (const [k, v] of Object.entries(defaults)) {
      if (['sort', 'dir', 'size'].includes(k)) continue;
      out[k] = search.get(k) ?? (v as string) ?? '';
    }
    return out;
  }, [search]);

  const set = useCallback(
    (patch: Partial<Record<string, string | number>>) => {
      const next = new URLSearchParams(search.toString());
      // `open` (the record shown in a sheet) keeps the page; any other filter goes back to page 1.
      const resetsPage = Object.keys(patch).some((k) => k !== 'page' && k !== 'open');
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v === undefined || v === null) next.delete(k);
        else next.set(k, String(v));
      }
      if (resetsPage && !('page' in patch)) next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [search, router, pathname],
  );

  const reset = useCallback(() => router.replace(pathname, { scroll: false }), [router, pathname]);

  return { params, set, reset };
}

/** `limit/offset/q/sort/dir` + the given filter keys → API query string. */
export function toQuery(params: TableParams, filters: string[] = []) {
  const qs = new URLSearchParams({
    limit: String(params.size),
    offset: String((params.page - 1) * params.size),
  });
  if (params.q) qs.set('q', params.q);
  if (params.sort) {
    qs.set('sort', params.sort);
    qs.set('dir', params.dir);
  }
  for (const f of filters) if (params[f] !== '' && params[f] !== undefined) qs.set(f, String(params[f]));
  return qs.toString();
}

/** Same paging/search/sort, in memory, for small lists the API returns whole. */
export function pageLocally<T>(
  rows: T[] | undefined,
  params: TableParams,
  opts: { search?: (row: T) => string; sortValue?: (row: T, key: string) => unknown } = {},
): { items: T[]; total: number } | undefined {
  if (!rows) return undefined;
  const q = params.q.trim().toLowerCase();
  let out = q && opts.search ? rows.filter((r) => opts.search!(r).toLowerCase().includes(q)) : rows;
  if (params.sort) {
    const get = opts.sortValue ?? ((r: T, k: string) => (r as Record<string, unknown>)[k]);
    const sign = params.dir === 'asc' ? 1 : -1;
    out = [...out].sort((a, b) => {
      const x = get(a, params.sort) as string | number;
      const y = get(b, params.sort) as string | number;
      return x === y ? 0 : x > y ? sign : -sign;
    });
  }
  const start = (params.page - 1) * params.size;
  return { items: out.slice(start, start + params.size), total: out.length };
}

/* ───────────────────────── Filter bar ───────────────────────── */

/** Debounced search (300 ms; Enter searches now): shadcn InputGroup. */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
}: {
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <InputGroup className={cn('h-9 min-w-0 basis-full sm:basis-auto sm:flex-1 sm:max-w-sm', className)}>
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={placeholder}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onChange(text.trim());
        }}
        className="[&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label="Clear search"
            onClick={() => {
              setText('');
              onChange('');
            }}
          >
            <X />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/** Radix Select can't hold an empty value; this stands for "no filter". */
const ALL = '__all';

/** Filter select (shadcn Select). Empty value = no filter. */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange(v: string): void;
  options: readonly (string | { value: string; label: string })[];
  allLabel?: string;
}) {
  const items = options.map((o) =>
    typeof o === 'string'
      ? {
          value: o,
          label: o
            .replace(/_/g, ' ')
            .toLowerCase()
            .replace(/^\w/, (c) => c.toUpperCase()),
        }
      : o,
  );
  return (
    <UiSelect value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)}>
      <SelectTrigger
        aria-label={label}
        className={cn('h-9 min-w-36', value && 'border-primary/50 text-primary')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel ?? `All ${label.toLowerCase()}`}</SelectItem>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </UiSelect>
  );
}

/** Date range as YYYY-MM-DD strings, picked in a shadcn Popover + Calendar. */
export function DateRangeFilter({
  from,
  to,
  onChange,
  label = 'Any date',
}: {
  from: string;
  to: string;
  onChange(range: { from: string; to: string }): void;
  label?: string;
}) {
  const selected: DateRange | undefined = from
    ? { from: parseISO(from), to: to ? parseISO(to) : undefined }
    : undefined;
  const text = from
    ? `${format(parseISO(from), 'd MMM')} – ${to ? format(parseISO(to), 'd MMM yyyy') : '…'}`
    : label;
  const ymd = (d?: Date) => (d ? format(d, 'yyyy-MM-dd') : '');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <UiButton
          variant="outline"
          className={cn(
            'h-9 justify-start gap-2 font-normal',
            from ? 'border-primary/50 text-primary' : 'text-muted-foreground',
          )}
        >
          <CalendarDays />
          {text}
        </UiButton>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={2}
          selected={selected}
          defaultMonth={selected?.from}
          disabled={{ after: new Date() }}
          onSelect={(r) => onChange({ from: ymd(r?.from), to: ymd(r?.to ?? r?.from) })}
        />
        {from && (
          <div className="flex justify-end border-t p-2">
            <UiButton variant="ghost" size="sm" onClick={() => onChange({ from: '', to: '' })}>
              Clear dates
            </UiButton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function FilterBar({
  children,
  onReset,
  active,
  end,
}: {
  children: ReactNode;
  onReset?(): void;
  active?: boolean;
  end?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {active && onReset && (
        <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onReset}>
          Reset
        </Button>
      )}
      {end && <div className="ml-auto flex items-center gap-2">{end}</div>}
    </div>
  );
}

/* ───────────────────────── Tabs (shadcn Tabs, segmented) ───────────────────────── */

export interface TabItem {
  value: string;
  label: string;
  count?: number;
}

/**
 * Segmented tabs (shadcn Tabs): a raised pill slides under the active item. Scrolls sideways on
 * phones and keeps the active item in view. Used for page sections and status views alike.
 */
export function TabBar({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: TabItem[];
  value: string;
  onChange(v: string): void;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const place = () => {
      const active = el.querySelector<HTMLElement>('[data-state=active]');
      if (!active) return setPill(null);
      setPill({ left: active.offsetLeft, width: active.offsetWidth });
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
    // Counts change widths, so re-measure when they arrive.
  }, [value, tabs.map((t) => `${t.label}${t.count ?? ''}`).join('|')]);

  return (
    <Tabs value={value} onValueChange={onChange} className={cn('min-w-0 gap-0', className)}>
      <div className="scrollbar-none max-w-full overflow-x-auto">
        <TabsList
          ref={list}
          className="relative h-10 w-max justify-start gap-0.5 rounded-xl bg-muted p-1 group-data-horizontal/tabs:h-10"
        >
          {pill && (
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-0 rounded-lg bg-surface-3 shadow-md ring-1 ring-white/10 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
            />
          )}
          {tabs.map((t) => (
            <TabsTrigger
              key={t.value}
              value={t.value}
              className={cn(
                'relative z-10 h-full flex-none rounded-lg border-0 px-3.5 text-sm transition-colors',
                'data-active:bg-transparent data-active:shadow-none dark:data-active:border-transparent dark:data-active:bg-transparent',
                'text-muted-foreground hover:text-foreground data-active:text-foreground',
              )}
            >
              {t.label}
              {t.count !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[11px] font-semibold tabular-nums transition-colors',
                    t.value === value
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background/60 text-muted-foreground',
                  )}
                >
                  {t.count > 999 ? '999+' : t.count}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

/* ───────────────────────── Table (shadcn Table + TanStack) ───────────────────────── */

export function DataTable<T>({
  columns,
  data,
  total,
  params,
  setParams,
  loading,
  error,
  onRowClick,
  rowActions,
  getRowId,
  empty,
  selectedId,
}: {
  columns: ColumnDef<T, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  data: T[] | undefined;
  total: number | undefined;
  params: TableParams;
  setParams(patch: Partial<Record<string, string | number>>): void;
  loading?: boolean;
  error?: ReactNode;
  onRowClick?(row: T): void;
  rowActions?(row: T): MenuAction[];
  getRowId?(row: T): string;
  empty?: { title: string; body?: ReactNode };
  selectedId?: string | null;
}) {
  const allColumns = useMemo<ColumnDef<T, unknown>[]>(
    () =>
      rowActions
        ? [
            ...columns,
            {
              id: '_actions',
              header: () => <span className="sr-only">Actions</span>,
              meta: { className: 'w-12', align: 'right' },
              cell: ({ row }) => <Menu actions={rowActions(row.original)} />,
            },
          ]
        : columns,
    [columns, rowActions],
  );

  const table = useReactTable({
    data: data ?? [],
    columns: allColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    getRowId: getRowId as never,
  });

  const first = !data && loading;
  const pages = Math.max(1, Math.ceil((total ?? 0) / params.size));
  const align = (a?: 'right' | 'center') =>
    a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '';

  return (
    <div className="min-w-0">
      <div className="relative">
        {loading && data && (
          <div className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-primary/20" aria-hidden>
            <div className="h-full w-1/3 animate-[indeterminate_1.1s_ease-in-out_infinite] bg-primary" />
          </div>
        )}
        <Table className="min-w-[640px]">
          <TableHeader className="bg-muted/40">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => {
                  const meta = h.column.columnDef.meta;
                  // Opt-in: only columns with `enableSorting: true` map to an API sort key.
                  const sortable = h.column.columnDef.enableSorting === true;
                  const sorted = params.sort === h.column.id ? params.dir : null;
                  return (
                    <TableHead
                      key={h.id}
                      aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
                      className={cn(
                        'h-10 px-3 text-xs first:pl-4 last:pr-4',
                        align(meta?.align),
                        meta?.className,
                      )}
                    >
                      {sortable ? (
                        <UiButton
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setParams({ sort: h.column.id, dir: sorted === 'desc' ? 'asc' : 'desc' })
                          }
                          className={cn(
                            '-ml-2 h-7 px-2 text-xs',
                            sorted ? 'text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sorted === 'asc' ? (
                            <ArrowUp />
                          ) : sorted === 'desc' ? (
                            <ArrowDown />
                          ) : (
                            <ChevronsUpDown className="opacity-50" />
                          )}
                        </UiButton>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={cn(loading && data && 'opacity-60 transition-opacity')}>
            {first &&
              Array.from({ length: Math.min(params.size, 8) }, (_, i) => (
                <TableRow key={i} className="hover:bg-transparent">
                  {allColumns.map((_c, j) => (
                    <TableCell key={j} className="h-14 px-3 first:pl-4 last:pr-4">
                      <Skeleton className="h-4 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={selectedId && row.id === selectedId ? 'selected' : undefined}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(row.original);
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(onRowClick && 'cursor-pointer outline-none focus-visible:bg-muted/60')}
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn('h-14 px-3 first:pl-4 last:pr-4', align(meta?.align), meta?.className)}
                      onClick={cell.column.id === '_actions' ? (e) => e.stopPropagation() : undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {error && <div className="border-t p-4 text-sm text-destructive">{error}</div>}
      {!first && !error && data && data.length === 0 && (
        <EmptyState
          icon={Inbox}
          title={empty?.title ?? (params.q ? `Nothing matches “${params.q}”` : 'Nothing here yet')}
          body={empty?.body ?? (params.q ? 'Try another search or clear the filters.' : undefined)}
        />
      )}

      {total !== undefined && total > 0 && (
        <Pagination
          page={Math.min(params.page, pages)}
          pages={pages}
          size={params.size}
          total={total}
          onPage={(p) => setParams({ page: p })}
          onSize={(s) => setParams({ size: s })}
        />
      )}
    </div>
  );
}

export function Pagination({
  page,
  pages,
  size,
  total,
  onPage,
  onSize,
}: {
  page: number;
  pages: number;
  size: number;
  total: number;
  onPage(p: number): void;
  onSize(s: number): void;
}) {
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
      <div className="flex items-center gap-4">
        <span className="tabular-nums">
          {from.toLocaleString()}–{to.toLocaleString()} of{' '}
          <span className="font-medium text-foreground">{total.toLocaleString()}</span>
        </span>
        <div className="hidden items-center gap-2 sm:flex">
          <span>Rows per page</span>
          <UiSelect value={String(size)} onValueChange={(v) => onSize(Number(v))}>
            <SelectTrigger size="sm" className="w-18" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {PAGE_SIZES.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </UiSelect>
        </div>
      </div>
      <nav aria-label="Pagination" className="flex items-center gap-3">
        <span className="tabular-nums">
          Page <span className="font-medium text-foreground">{page}</span> of {pages}
        </span>
        <ButtonGroup>
          <UiButton
            variant="outline"
            size="icon"
            aria-label="First page"
            disabled={page <= 1}
            onClick={() => onPage(1)}
          >
            <ChevronsLeft />
          </UiButton>
          <UiButton
            variant="outline"
            size="icon"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            <ChevronLeft />
          </UiButton>
          <UiButton
            variant="outline"
            size="icon"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            <ChevronRight />
          </UiButton>
          <UiButton
            variant="outline"
            size="icon"
            aria-label="Last page"
            disabled={page >= pages}
            onClick={() => onPage(pages)}
          >
            <ChevronsRight />
          </UiButton>
        </ButtonGroup>
      </nav>
    </div>
  );
}

/** A card that holds tabs + filter bar + table, edge to edge. */
export function TableCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn('overflow-hidden rounded-xl border bg-card text-card-foreground', className)}>
      {children}
    </section>
  );
}
