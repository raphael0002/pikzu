'use client';

import { formatNpr } from '@pikzu/contracts';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  Camera,
  Clock,
  ChevronRight,
  Hash,
  LayoutGrid,
  PlaySquare,
  ImageIcon,
  Search,
  SearchX,
  Store,
  TrendingUp,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { CATEGORY_TINTS, categoryIcon } from '@/lib/categories';
import { useBack, useDebounced, useFollow } from '@/lib/hooks';
import { searchByPhoto } from '@/lib/photo-search';
import { clearSearches, recentSearches, rememberSearch } from '@/lib/recent-searches';
import {
  apiSearchParams,
  parseSearch,
  serializeSearch,
  type SearchState,
  type SearchTab,
} from '@/lib/search-filters';
import type { Category, ListingCard, Suggestions, TrendingTag } from '@/lib/types';
import { CategoryBanner } from '../ads';
import { FilterChipBar, FilterPanel, ResultsBar } from '../filters';
import { useGridAds } from '../ads';
import { Masonry } from '../masonry';
import { VerifiedBadge } from '../trust';
import {
  Alert,
  Avatar,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  GridSkeleton,
  Img,
  ListRowsSkeleton,
  SectionHeader,
  TabsUnderline,
  type TabItem,
  useToast,
} from '../ui';

interface ShopHit {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  city: string | null;
  verified: boolean;
  followers: number;
  liveListings: number;
  following?: boolean;
}
interface Unified {
  shops: ShopHit[];
  videos: ListingCard[];
  hashtags: TrendingTag[];
  total: number;
}
interface ListingResults {
  items: ListingCard[];
  total: number;
  relaxed: boolean;
}

const PAGE = 24;

/**
 * /search (§6.4): live query, photo search, Top · Shops · Videos · Hashtags, filters in a
 * sticky left panel (desktop) or a chip bar with sheets (phones). All state is in the URL.
 */
export function SearchView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = useMemo(() => parseSearch(new URLSearchParams(params.toString())), [params]);
  const [text, setText] = useState(state.q);
  const debounced = useDebounced(text.trim(), 300);
  const [photo, setPhoto] = useState<{ url: string; items: ListingCard[] } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const back = useBack('/explore');
  const [focused, setFocused] = useState(false);
  const suggestTerm = useDebounced(text.trim(), 150);
  const suggest = useQuery({
    queryKey: ['suggest', suggestTerm],
    queryFn: () => api<Suggestions>(`/search/suggest?q=${encodeURIComponent(suggestTerm)}`),
    enabled: focused && suggestTerm.length >= 1,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const commit = (q: string) => {
    rememberSearch(q);
    setText(q);
    update({ q: q.trim() });
    input.current?.blur();
  };
  // Phones open the search page to type: focus the field when nothing is searched yet.
  useEffect(() => {
    if (!params.toString() && matchMedia('(max-width: 1023px)').matches) input.current?.focus();
    // Only on arrival.
  }, []);

  const update = (patch: Partial<SearchState>) =>
    router.replace(`${pathname}?${serializeSearch({ ...state, ...patch })}`, { scroll: false });

  useEffect(() => setText(state.q), [state.q]);
  useEffect(() => {
    if (debounced !== state.q) update({ q: debounced });
    // Only the debounced text should trigger a URL update.
  }, [debounced]);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });
  // A chosen sort (e.g. Explore's filter button) means "browse everything", not the landing.
  const hasQuery =
    state.q.length > 0 ||
    Boolean(state.category) ||
    state.min !== undefined ||
    state.max !== undefined ||
    Boolean(state.size || state.condition || state.city) ||
    state.sort !== 'relevance';
  // Browsing one category without words (/c/slug lands here): breadcrumbs, title and banner.
  const browsing = !state.q ? categories.data?.find((c) => c.slug === state.category) : undefined;
  // Same query (and cache) as the item grid: feeds the "Showing N results" bar.
  const listing = useListingSearch(state, hasQuery && (state.tab === 'top' || state.tab === 'videos'));

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    setPhotoBusy(true);
    try {
      const items = await searchByPhoto(f);
      setPhoto({ url: URL.createObjectURL(f), items });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    } finally {
      setPhotoBusy(false);
      if (file.current) file.current.value = '';
    }
  };

  return (
    <div className="w-full space-y-5 px-4 pb-12 pt-3 sm:px-6 lg:pt-8">
      <div className="relative z-20 flex items-center gap-2">
        <button
          type="button"
          aria-label="Back"
          onClick={back}
          className="press -ml-1 flex size-12 shrink-0 items-center justify-center rounded-full hover:bg-surface-2 lg:hidden"
        >
          <ArrowLeft size={22} aria-hidden />
        </button>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            commit(text);
          }}
          className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border-strong/50 bg-surface pl-4 pr-1 focus-within:border-secondary"
        >
          <Search size={20} className="shrink-0 text-muted" aria-hidden />
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            // Let a tap on a suggestion land before the panel closes.
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => e.key === 'Escape' && input.current?.blur()}
            placeholder="Search items, shops, #tags"
            aria-label="Search"
            className="h-full min-w-0 flex-1 bg-transparent text-body-l outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              aria-label="Clear"
              onClick={() => setText('')}
              className="press flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-2"
            >
              <X size={18} aria-hidden />
            </button>
          )}
          <Button
            variant="tonal"
            size="sm"
            loading={photoBusy}
            icon={<Camera size={17} aria-hidden />}
            onClick={() => file.current?.click()}
            aria-label="Search by photo"
            className="w-10 !px-0 sm:w-auto sm:!px-4"
          >
            <span className="hidden sm:inline">Photo</span>
          </Button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void onPhoto(e.target.files?.[0])}
          />
        </form>
        {focused && text.trim() && suggest.data && (
          <SuggestPanel
            data={suggest.data}
            categories={categories.data}
            onQuery={commit}
            onCategory={(slug) => {
              update({ category: slug });
              input.current?.blur();
            }}
          />
        )}
      </div>

      {photo ? (
        <PhotoResults photo={photo} onClear={() => setPhoto(null)} />
      ) : !hasQuery ? (
        <Landing categories={categories.data} onPick={(q) => update({ q })} />
      ) : (
        <>
          {browsing && <CategoryHeader category={browsing} />}
          {/* Result types: edge to edge, sticky while scrolling results (app parity). */}
          <div className="sticky top-0 z-10 -mx-4 border-b border-border bg-bg/95 backdrop-blur sm:-mx-6 lg:top-16">
            <TabsUnderline<SearchTab>
              label="Result type"
              stretch
              value={state.tab}
              onChange={(tab) => update({ tab })}
              items={RESULT_TABS}
              className="px-2 sm:px-4 lg:max-w-2xl lg:px-6"
            />
          </div>
          {state.tab === 'top' || state.tab === 'videos' ? (
            <div className="lg:grid lg:grid-cols-[288px_minmax(0,1fr)] xl:grid-cols-[312px_minmax(0,1fr)] lg:gap-8">
              <FilterPanel state={state} onChange={update} categories={categories.data} />
              <div className="min-w-0 space-y-5">
                <FilterChipBar state={state} onChange={update} categories={categories.data} />
                {browsing && <CategoryBanner slug={browsing.slug} />}
                <ResultsBar
                  state={state}
                  onChange={update}
                  categories={categories.data}
                  total={listing.data?.pages[0]?.total}
                  failed={listing.isError}
                />
                {state.tab === 'top' ? (
                  <TopResults state={state} categories={categories.data} onQuery={(q) => update({ q })} />
                ) : (
                  <ItemResults state={state} categories={categories.data} hideCount />
                )}
              </div>
            </div>
          ) : state.tab === 'shops' ? (
            <ShopResults q={state.q} category={state.category} />
          ) : (
            <TagResults q={state.q} category={state.category} />
          )}
        </>
      )}
    </div>
  );
}

/** Home › Explore › Category and the category's name (one results page for all). */
function CategoryHeader({ category }: { category: Category }) {
  return (
    <header className="space-y-3">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-body-s text-muted">
          <li>
            <Link href="/" className="hover:text-text hover:underline">
              Home
            </Link>
          </li>
          <ChevronRight size={14} aria-hidden />
          <li>
            <Link href="/explore" className="hover:text-text hover:underline">
              Explore
            </Link>
          </li>
          <ChevronRight size={14} aria-hidden />
          <li aria-current="page" className="text-text">
            {category.name.en}
          </li>
        </ol>
      </nav>
      <h1 className="text-headline-m lg:text-headline-l">{category.name.en}</h1>
    </header>
  );
}

/** Result types (search and category pages). */
export const RESULT_TABS: TabItem<SearchTab>[] = [
  { value: 'top', label: <TabLabel icon={LayoutGrid}>Top</TabLabel> },
  { value: 'shops', label: <TabLabel icon={Store}>Shops</TabLabel> },
  { value: 'videos', label: <TabLabel icon={PlaySquare}>Videos</TabLabel> },
  { value: 'hashtags', label: <TabLabel icon={Hash}>Hashtags</TabLabel> },
];

/** Tab label with an icon from desktop up (phones keep text only to fit four tabs). */
function TabLabel({ icon: Icon, children }: { icon: typeof Hash; children: string }) {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <Icon size={18} className="hidden lg:block" aria-hidden />
      {children}
    </span>
  );
}

/** Live suggestions under the search field: searches, shops, categories and items. */
function SuggestPanel({
  data,
  categories,
  onQuery,
  onCategory,
}: {
  data: Suggestions;
  categories?: Category[];
  onQuery(q: string): void;
  onCategory(slug: string): void;
}) {
  const cats = data.categories
    .map((slug) => categories?.find((c) => c.slug === slug))
    .filter((c): c is Category => Boolean(c))
    .slice(0, 3);
  const empty = !data.queries.length && !data.shops.length && !cats.length && !data.listings.length;
  if (empty) return null;
  const row = 'press flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left hover:bg-surface-2';
  return (
    <div
      role="listbox"
      aria-label="Suggestions"
      // Keep focus in the field while tapping a row.
      onMouseDown={(e) => e.preventDefault()}
      className="absolute inset-x-0 top-[calc(100%+8px)] max-h-[70dvh] z-30 animate-scale-in overflow-y-auto rounded-card bg-surface p-2 shadow-e3"
    >
      {data.queries.slice(0, 5).map((q) => (
        <button
          key={q}
          type="button"
          role="option"
          aria-selected={false}
          className={row}
          onClick={() => onQuery(q)}
        >
          <Search size={17} className="shrink-0 text-muted" aria-hidden />
          <span className="truncate text-body-l">{q}</span>
        </button>
      ))}
      {cats.map((c) => {
        const Icon = categoryIcon(c.slug);
        return (
          <button
            key={c.slug}
            type="button"
            role="option"
            aria-selected={false}
            className={row}
            onClick={() => onCategory(c.slug)}
          >
            <Icon size={17} className="shrink-0 text-muted" aria-hidden />
            <span className="truncate text-body-l">
              in <b className="font-semibold">{c.name.en}</b>
            </span>
          </button>
        );
      })}
      {data.shops.slice(0, 3).map((s) => (
        <Link key={s.handle} href={`/@${s.handle}`} role="option" aria-selected={false} className={row}>
          {s.avatarUrl ? (
            <Avatar name={s.displayName} src={s.avatarUrl} size={28} />
          ) : (
            <Store size={17} className="shrink-0 text-muted" aria-hidden />
          )}
          <span className="min-w-0 truncate">
            <span className="text-title-s">{s.displayName}</span>{' '}
            <span className="text-body-s text-muted">@{s.handle}</span>
          </span>
        </Link>
      ))}
      {data.listings.slice(0, 4).map((l) => (
        <Link key={l.id} href={`/listings/${l.id}`} role="option" aria-selected={false} className={row}>
          <span className="relative size-10 shrink-0 overflow-hidden rounded-xl bg-surface-2">
            {l.cover && <Img src={l.cover} alt="" fill sizes="40px" className="object-cover" />}
          </span>
          <span className="min-w-0 flex-1 truncate text-body-m">{l.title}</span>
          <span className="shrink-0 text-title-s tabular-nums">{formatNpr(l.pricePaisa)}</span>
        </Link>
      ))}
    </div>
  );
}

function Landing({ categories, onPick }: { categories?: Category[]; onPick(q: string): void }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(recentSearches()), []);
  const trending = useQuery({
    queryKey: ['hashtags', 'trending'],
    queryFn: () => api<TrendingTag[]>('/hashtags/trending'),
    staleTime: 300_000,
  });
  return (
    <div className="animate-fade-in space-y-8">
      {recent.length > 0 && (
        <section className="space-y-3">
          <SectionHeader
            title="Recent searches"
            action={
              <button
                type="button"
                className="text-title-s text-secondary hover:underline"
                onClick={() => {
                  clearSearches();
                  setRecent([]);
                }}
              >
                Clear
              </button>
            }
          />
          <ChipRow wrap label="Recent searches">
            {recent.map((r) => (
              <Chip key={r} icon={<Clock size={15} aria-hidden />} onClick={() => onPick(r)}>
                {r}
              </Chip>
            ))}
          </ChipRow>
        </section>
      )}
      {!!trending.data?.length && (
        <section className="space-y-3">
          <SectionHeader title="Trending" />
          <ChipRow wrap label="Trending hashtags">
            {trending.data.slice(0, 12).map((t) => (
              <Link
                key={t.tag}
                href={`/tag/${encodeURIComponent(t.tag)}`}
                className="press inline-flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-title-s shadow-e1 hover:bg-surface-2"
              >
                <TrendingUp size={15} className="text-muted" aria-hidden /> #{t.tag}
                <span className="text-body-s text-muted tabular-nums">{t.count}</span>
              </Link>
            ))}
          </ChipRow>
        </section>
      )}
      {!!categories?.length && (
        <section className="space-y-3">
          <SectionHeader title="Browse categories" />
          <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((c, i) => {
              const Icon = categoryIcon(c.slug);
              return (
                <li key={c.slug} style={{ ['--i' as string]: i }}>
                  <Link
                    href={`/c/${c.slug}`}
                    className="press lift flex h-full items-center gap-3 rounded-card bg-surface p-3.5 shadow-e1"
                  >
                    <span
                      className={clsx(
                        'cookie flex size-12 shrink-0 items-center justify-center text-ink',
                        CATEGORY_TINTS[i % CATEGORY_TINTS.length],
                      )}
                    >
                      <Icon size={22} aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-title-s">{c.name.en}</span>
                      <span className="text-body-s text-muted">
                        {c.liveCount
                          ? `${c.liveCount} ${c.liveCount === 1 ? 'item' : 'items'}`
                          : 'Be the first to sell'}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export function useListingSearch(state: SearchState, enabled = true) {
  return useInfiniteQuery({
    enabled,
    queryKey: ['search', serializeSearch({ ...state, tab: 'top' })],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<ListingResults>(`/search?${apiSearchParams(state, pageParam, PAGE)}`),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0);
      return last.items.length === PAGE && loaded < last.total ? loaded : undefined;
    },
  });
}

export function ItemResults({
  state,
  categories,
  priorityCount,
  hideCount = false,
}: {
  state: SearchState;
  categories?: Category[];
  /** 0 where the grid starts below the fold, so its images don't compete with the LCP. */
  priorityCount?: number;
  /** A {@link ResultsBar} above already shows the count. */
  hideCount?: boolean;
}) {
  const q = useListingSearch(state);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const { ads, lead } = useGridAds({ category: state.category, q: state.q });
  const first = q.data?.pages[0];
  const cat = categories?.find((c) => c.slug === state.category)?.name.en;
  if (q.isPending) return <GridSkeleton count={12} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!items.length)
    return (
      <EmptyState
        icon={SearchX}
        title="No matches"
        body="Try fewer words, another spelling or remove a filter."
        compact
      />
    );
  return (
    <div className="space-y-4">
      {first?.relaxed && <Alert tone="info">No exact matches. Here are the closest items.</Alert>}
      <p className={clsx('text-body-m text-muted', hideCount && 'hidden')}>
        <span className="tabular-nums text-text">{first?.total.toLocaleString('en-IN')}</span>{' '}
        {first?.total === 1 ? 'item' : 'items'}
        {cat ? ` in ${cat}` : ''}
      </p>
      <Masonry
        items={items}
        ads={ads}
        lead={lead}
        priorityCount={priorityCount}
        hasMore={q.hasNextPage}
        loading={q.isFetchingNextPage}
        onLoadMore={() => void q.fetchNextPage()}
      />
    </div>
  );
}

function TopResults({
  state,
  categories,
  onQuery,
}: {
  state: SearchState;
  categories?: Category[];
  onQuery(q: string): void;
}) {
  const top = useQuery({
    queryKey: ['search-all', state.q, 'top'],
    queryFn: () => api<Unified>(`/search/all?${new URLSearchParams({ q: state.q, tab: 'top', limit: '6' })}`),
    enabled: state.q.length > 0,
  });
  const related = useQuery({
    queryKey: ['suggest', state.q],
    queryFn: () => api<Suggestions>(`/search/suggest?q=${encodeURIComponent(state.q)}`),
    enabled: state.q.length > 0,
    staleTime: 60_000,
  });
  const queries = (related.data?.queries ?? []).filter((x) => x !== state.q.toLowerCase()).slice(0, 8);
  return (
    <div className="space-y-6">
      {!!top.data?.shops.length && (
        <section className="space-y-3">
          <SectionHeader title="Shops" />
          <ul className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {top.data.shops.slice(0, 3).map((s, i) => (
              <li key={s.handle} style={{ ['--i' as string]: i }}>
                <ShopCard shop={s} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {queries.length > 0 && (
        <ChipRow label="Related searches">
          {queries.map((x) => (
            <Chip key={x} icon={<Search size={14} aria-hidden />} onClick={() => onQuery(x)}>
              {x}
            </Chip>
          ))}
        </ChipRow>
      )}
      <ItemResults state={state} categories={categories} hideCount />
    </div>
  );
}

function ShopCard({ shop }: { shop: ShopHit }) {
  const follow = useFollow(shop.handle, shop.following ?? false);
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface p-3.5 shadow-e1">
      <Link href={`/@${shop.handle}`} className="press">
        <Avatar name={shop.displayName} src={shop.avatarUrl} size={52} ring />
      </Link>
      <Link href={`/@${shop.handle}`} className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-title-s">
          <span className="truncate">{shop.displayName}</span>
          {shop.verified && <VerifiedBadge size={14} />}
        </span>
        <span className="block truncate text-body-s text-muted">
          @{shop.handle}
          {shop.city ? ` · ${shop.city}` : ''}
        </span>
        <span className="block text-body-s text-muted tabular-nums">
          {shop.followers} {shop.followers === 1 ? 'follower' : 'followers'} · {shop.liveListings} live
        </span>
      </Link>
      <Button size="sm" variant={follow.following ? 'tonal' : 'primary'} onClick={() => void follow.toggle()}>
        {follow.following ? 'Following' : 'Follow'}
      </Button>
    </div>
  );
}

/** `/search/all` params: the words, or (browsing a category without words) the category. */
function unifiedParams(q: string, category: string | undefined, tab: string, limit: number) {
  return new URLSearchParams({ q, tab, limit: String(limit), ...(category ? { category } : {}) });
}

function ShopResults({ q, category }: { q: string; category?: string }) {
  const res = useQuery({
    queryKey: ['search-all', q, category, 'shops'],
    queryFn: () => api<Unified>(`/search/all?${unifiedParams(q, category, 'shops', 40)}`),
  });
  if (res.isPending) return <ListRowsSkeleton />;
  if (res.isError) return <ErrorState onRetry={() => void res.refetch()} />;
  if (!res.data.shops.length) return <EmptyState icon={SearchX} title="No shops match" compact />;
  return (
    <ul className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {res.data.shops.map((s, i) => (
        <li key={s.handle} style={{ ['--i' as string]: i }}>
          <ShopCard shop={s} />
        </li>
      ))}
    </ul>
  );
}

function TagResults({ q, category }: { q: string; category?: string }) {
  const res = useQuery({
    queryKey: ['search-all', q, category, 'hashtags'],
    queryFn: () => api<Unified>(`/search/all?${unifiedParams(q, category, 'hashtags', 40)}`),
  });
  if (res.isPending) return <ListRowsSkeleton />;
  if (res.isError) return <ErrorState onRetry={() => void res.refetch()} />;
  if (!res.data.hashtags.length) return <EmptyState icon={Hash} title="No hashtags match" compact />;
  return (
    <ul className="stagger grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {res.data.hashtags.map((t, i) => (
        <li key={t.tag} style={{ ['--i' as string]: i }}>
          <Link
            href={`/tag/${encodeURIComponent(t.tag)}`}
            className="press lift flex items-center gap-3 rounded-card bg-surface p-3.5 shadow-e1"
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-surface-2">
              <Hash size={20} aria-hidden />
            </span>
            <span className="flex-1 text-title-s">{t.tag}</span>
            <span className="text-body-s text-muted tabular-nums">
              {t.count} {t.count === 1 ? 'item' : 'items'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PhotoResults({ photo, onClear }: { photo: { url: string; items: ListingCard[] }; onClear(): void }) {
  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex items-center gap-3 rounded-card bg-surface p-3 shadow-e1">
        {/* A local blob: preview of the user's own photo; next/image can't optimise blob URLs. */}
        <img src={photo.url} alt="Your photo" className="size-16 shrink-0 rounded-photo object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-title-m">
            <ImageIcon size={17} aria-hidden /> Similar to your photo
          </p>
          <p className="text-body-s text-muted">{photo.items.length} items look alike</p>
        </div>
        <Button variant="tonal" size="sm" onClick={onClear}>
          Clear
        </Button>
      </div>
      {photo.items.length ? (
        <Masonry items={photo.items} />
      ) : (
        <EmptyState
          icon={SearchX}
          title="Nothing looks like that yet"
          body="Try a clearer photo of a single item."
          compact
        />
      )}
    </div>
  );
}
