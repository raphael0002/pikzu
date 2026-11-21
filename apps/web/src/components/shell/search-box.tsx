'use client';

import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowUpLeft, Camera, Clock, Hash, Search, TrendingUp, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar, Img } from '@/components/ui';
import { api } from '@/lib/api';
import { categoryIcon } from '@/lib/categories';
import { useDebounced } from '@/lib/hooks';
import { clearSearches, recentSearches, rememberSearch } from '@/lib/recent-searches';
import type { Category, Suggestions, TrendingTag } from '@/lib/types';

interface Option {
  key: string;
  href: string;
  /** Remember as a recent search. */
  query?: string;
  render: ReactNode;
}

/**
 * Global search with autocomplete (§6.4): suggestions, categories, shops, items and
 * "Search for q" while typing (debounced 300 ms); recent searches, trending tags and
 * categories when empty. Arrow keys move, Enter opens, Esc closes. `onDone` lets the
 * phone full-screen sheet close itself.
 */
export function SearchBox({
  autoFocus = false,
  onDone,
  variant = 'header',
  onPhoto,
}: {
  autoFocus?: boolean;
  onDone?: () => void;
  variant?: 'header' | 'sheet';
  onPhoto?: () => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(variant === 'sheet');
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const term = useDebounced(q.trim(), 300);

  useEffect(() => setRecent(recentSearches()), [open]);
  useEffect(() => {
    if (!open || variant === 'sheet') return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, variant]);
  // "/" focuses search from anywhere (desktop convention).
  useEffect(() => {
    if (variant !== 'header') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [variant]);

  const suggest = useQuery({
    queryKey: ['suggest', term],
    queryFn: () => api<Suggestions>(`/search/suggest?q=${encodeURIComponent(term)}`),
    enabled: open && term.length > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const trending = useQuery({
    queryKey: ['hashtags', 'trending'],
    queryFn: () => api<TrendingTag[]>('/hashtags/trending'),
    enabled: open,
    staleTime: 300_000,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    enabled: open,
    staleTime: 300_000,
  });

  const groups = useMemo(() => {
    const out: { title: string; action?: ReactNode; options: Option[] }[] = [];
    if (!term) {
      if (recent.length)
        out.push({
          title: 'Recent',
          action: (
            <button
              type="button"
              className="text-body-s text-secondary hover:underline"
              onClick={() => {
                clearSearches();
                setRecent([]);
              }}
            >
              Clear
            </button>
          ),
          options: recent.map((r) => ({
            key: `r:${r}`,
            href: `/search?q=${encodeURIComponent(r)}`,
            query: r,
            render: <Row icon={<Clock size={18} />}>{r}</Row>,
          })),
        });
      if (trending.data?.length)
        out.push({
          title: 'Trending',
          options: trending.data.slice(0, 6).map((t) => ({
            key: `t:${t.tag}`,
            href: `/tag/${encodeURIComponent(t.tag)}`,
            render: (
              <Row icon={<TrendingUp size={18} />} meta={`${t.count} ${t.count === 1 ? 'item' : 'items'}`}>
                #{t.tag}
              </Row>
            ),
          })),
        });
      if (categories.data?.length)
        out.push({
          title: 'Browse categories',
          options: categories.data.slice(0, 6).map((c) => {
            const Icon = categoryIcon(c.slug);
            return {
              key: `c:${c.slug}`,
              href: `/c/${c.slug}`,
              render: (
                <Row
                  icon={<Icon size={18} />}
                  meta={c.liveCount ? `${c.liveCount} ${c.liveCount === 1 ? 'item' : 'items'}` : undefined}
                >
                  {c.name.en}
                </Row>
              ),
            };
          }),
        });
      return out;
    }
    const s = suggest.data;
    const queries = [...(s?.recent ?? []), ...(s?.queries ?? [])].slice(0, 6);
    out.push({
      title: 'Suggestions',
      options: [
        {
          key: 'q',
          href: `/search?q=${encodeURIComponent(term)}`,
          query: term,
          render: (
            <Row icon={<Search size={18} />}>
              Search for “<b>{term}</b>”
            </Row>
          ),
        },
        ...queries
          .filter((x) => x !== term.toLowerCase())
          .map((x) => ({
            key: `s:${x}`,
            href: `/search?q=${encodeURIComponent(x)}`,
            query: x,
            render: (
              <Row icon={<Search size={18} />} trailing={<ArrowUpLeft size={16} className="text-muted" />}>
                <Highlight text={x} term={term} />
              </Row>
            ),
          })),
      ],
    });
    const cats = (categories.data ?? []).filter(
      (c) => s?.categories.includes(c.slug) || c.name.en.toLowerCase().includes(term.toLowerCase()),
    );
    if (cats.length)
      out.push({
        title: 'Categories',
        options: cats.slice(0, 3).map((c) => {
          const Icon = categoryIcon(c.slug);
          return {
            key: `c:${c.slug}`,
            href: `/c/${c.slug}`,
            render: <Row icon={<Icon size={18} />}>{c.name.en}</Row>,
          };
        }),
      });
    if (s?.shops.length)
      out.push({
        title: 'Shops',
        options: s.shops.map((shop) => ({
          key: `h:${shop.handle}`,
          href: `/@${shop.handle}`,
          render: (
            <Row icon={<Avatar name={shop.handle} src={shop.avatarUrl} size={28} />} meta={shop.displayName}>
              @{shop.handle}
            </Row>
          ),
        })),
      });
    if (term.startsWith('#') || (trending.data ?? []).some((t) => t.tag.startsWith(term.toLowerCase()))) {
      const tags = (trending.data ?? []).filter((t) =>
        t.tag.startsWith(term.replace(/^#/, '').toLowerCase()),
      );
      if (tags.length)
        out.push({
          title: 'Hashtags',
          options: tags.slice(0, 3).map((t) => ({
            key: `t:${t.tag}`,
            href: `/tag/${encodeURIComponent(t.tag)}`,
            render: (
              <Row icon={<Hash size={18} />} meta={`${t.count} ${t.count === 1 ? 'item' : 'items'}`}>
                {t.tag}
              </Row>
            ),
          })),
        });
    }
    if (s?.listings.length)
      out.push({
        title: 'Items',
        options: s.listings.slice(0, 4).map((l) => ({
          key: `l:${l.id}`,
          href: `/search?q=${encodeURIComponent(l.title)}`,
          query: term,
          render: (
            <Row
              icon={
                <span className="relative block size-9 overflow-hidden rounded-md bg-surface-2">
                  <Img src={l.cover} alt="" fill sizes="36px" className="object-cover" />
                </span>
              }
              meta={formatNpr(l.pricePaisa)}
            >
              <span className="line-clamp-1">{l.title}</span>
            </Row>
          ),
        })),
      });
    return out;
  }, [term, recent, trending.data, categories.data, suggest.data]);

  const flat = groups.flatMap((g) => g.options);
  useEffect(() => setActive(-1), [term]);

  const go = (o?: Option) => {
    const target =
      o ??
      (q.trim() ? { key: 'q', href: `/search?q=${encodeURIComponent(q.trim())}`, query: q.trim() } : null);
    if (!target) return;
    if (target.query) rememberSearch(target.query);
    setOpen(false);
    input.current?.blur();
    onDone?.();
    router.push(target.href);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(flat.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(active >= 0 ? flat[active] : undefined);
    } else if (e.key === 'Escape') {
      if (variant === 'sheet') onDone?.();
      setOpen(false);
      input.current?.blur();
    }
  };

  let index = -1;
  const panel = (
    <div
      id={listId}
      role="listbox"
      aria-label="Search suggestions"
      className={clsx(
        'overflow-y-auto overscroll-contain',
        variant === 'header'
          ? 'absolute left-0 right-0 top-[calc(100%+8px)] z-40 max-h-[min(70dvh,560px)] animate-scale-in rounded-3xl border border-border bg-surface p-2 shadow-e3 origin-top'
          : 'mt-3 flex-1',
      )}
    >
      {groups.map((g) => (
        <div key={g.title} className="py-1">
          <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-label uppercase text-muted">{g.title}</span>
            {g.action}
          </div>
          {g.options.map((o) => {
            index += 1;
            const i = index;
            return (
              <a
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={active === i}
                href={o.href}
                onMouseEnter={() => setActive(i)}
                onClick={(e) => {
                  e.preventDefault();
                  go(o);
                }}
                className={clsx(
                  'block rounded-xl px-3',
                  active === i ? 'bg-surface-2' : 'hover:bg-surface-2',
                )}
              >
                {o.render}
              </a>
            );
          })}
        </div>
      ))}
      {term && suggest.isFetching && !suggest.data && (
        <p className="px-3 py-3 text-body-s text-muted">Searching…</p>
      )}
    </div>
  );

  return (
    <div ref={root} className={clsx('relative w-full', variant === 'sheet' && 'flex h-full flex-col')}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go(active >= 0 ? flat[active] : undefined);
        }}
        className={clsx(
          'group flex h-11 items-center gap-2 rounded-lg border bg-surface-2 pl-3.5 pr-1.5 transition-[border-color,box-shadow,background-color] duration-150',
          open && variant === 'header'
            ? 'border-secondary bg-surface shadow-e2'
            : 'border-transparent hover:bg-surface-3',
        )}
      >
        <Search size={19} className="shrink-0 text-muted" aria-hidden />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search items, shops, #tags"
          aria-label="Search Pikzu"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-body-l outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQ('');
              input.current?.focus();
            }}
            className="press flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-text"
          >
            <X size={17} aria-hidden />
          </button>
        )}
        {onPhoto && (
          <button
            type="button"
            aria-label="Search by photo"
            title="Search by photo"
            onClick={onPhoto}
            className="press flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-text"
          >
            <Camera size={18} aria-hidden />
          </button>
        )}
        {variant === 'header' && !q && (
          <kbd className="mr-2 hidden rounded-md border border-border px-1.5 text-label font-normal text-muted xl:inline">
            /
          </kbd>
        )}
      </form>
      {open && groups.some((g) => g.options.length) && panel}
    </div>
  );
}

function Row({
  icon,
  children,
  meta,
  trailing,
}: {
  icon: ReactNode;
  children: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <span className="flex min-h-11 items-center gap-3 py-1 text-body-m">
      <span className="flex w-9 shrink-0 justify-center text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {meta && <span className="shrink-0 text-body-s text-muted tabular-nums">{meta}</span>}
      {trailing}
    </span>
  );
}

function Highlight({ text, term }: { text: string; term: string }) {
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b>{text.slice(i, i + term.length)}</b>
      {text.slice(i + term.length)}
    </>
  );
}
