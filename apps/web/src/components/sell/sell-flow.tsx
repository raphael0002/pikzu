'use client';

import { useAppConfig } from '@/lib/config';
import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Hash,
  LocateFixed,
  PartyPopper,
  Plus,
  Store,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, errorMessage } from '@/lib/api';
import { CATEGORY_TINTS, categoryIcon } from '@/lib/categories';
import { uploadClip } from '@/lib/clip-upload';
import { useDebounced, useMe } from '@/lib/hooks';
import { idbDel, idbGet, idbSet } from '@/lib/idb';
import {
  DESCRIPTION_MAX,
  HANDLE_RE,
  MAX_TAGS,
  TITLE_MAX,
  handleFromName,
  normalizeTag,
  salePrice,
  type DiscountMode,
} from '@/lib/sell';
import type { Category, TrendingTag } from '@/lib/types';
import { NEPAL_BOUNDS } from '../map/map-style';
import {
  Alert,
  Button,
  ButtonLink,
  Chip,
  EmptyState,
  Field,
  FormSkeleton,
  SegmentedTabs,
  Skeleton,
  Switch,
  TextArea,
  useToast,
} from '../ui';
import { CategoryForm, missingSpecs } from './category-form';
import { PhotoGrid, PlacePicker, VideoPicker, type ClipState, type PhotoItem } from './media-pickers';

const PickupMap = dynamic(() => import('../map/pickup-map'), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

export type SellStep = 'category' | 'details' | 'media' | 'done';
const STEPS: SellStep[] = ['category', 'details', 'media'];
const DRAFT_KEY = 'sell-draft';

interface Draft {
  category?: string;
  title: string;
  rupees: string;
  description: string;
  specs: Record<string, unknown>;
  discount: DiscountMode;
  discountValue: string;
  negotiable: boolean;
  tags: string[];
  city: string;
  location?: { lat: number; lng: number };
  photos: string[];
  video?: File;
  savedAt?: number;
}
const EMPTY: Draft = {
  title: '',
  rupees: '',
  description: '',
  specs: {},
  discount: 'none',
  discountValue: '',
  negotiable: true,
  tags: [],
  city: '',
  photos: [],
};

/**
 * Sell flow (§6.12, SellScreen.kt): signed-out hero → BecomeSeller (first time) → Category →
 * Details (title, price, server-driven fields, discount, offers, hashtags, location) → Video &
 * photos (resumable upload that runs while you keep editing) → Submit for review. The whole
 * flow autosaves to IndexedDB and offers to continue a draft.
 */
export function SellFlow({ step }: { step: SellStep }) {
  const me = useMe();
  const cfg = useAppConfig();
  if (!cfg.selling)
    return (
      <Frame step={step}>
        <EmptyState
          title="Selling is paused"
          body="Listing new items is paused for a short while. Your drafts are safe; please try again later."
          action={<ButtonLink href="/explore">Browse items</ButtonLink>}
        />
      </Frame>
    );
  if (me.isPending)
    return (
      <Frame step={step}>
        <FormSkeleton fields={4} />
      </Frame>
    );
  if (!me.data) return <SellHero />;
  if (!me.data.seller) return <BecomeSeller />;
  return <Flow step={step} />;
}

function SellHero() {
  return (
    <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:py-20">
      <div className="space-y-5 animate-rise-in">
        <p className="text-label uppercase text-muted">Sell on Pikzu</p>
        <h1 className="text-display-l">Sell in minutes. You keep 100%.</h1>
        <p className="measure text-body-l text-muted">
          Film a short video of your item, set a price and go live after a quick review. Buyers pay a small
          protection fee, not you.
        </p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/sign-in?next=/sell" size="lg">
            Sign in to sell
          </ButtonLink>
          <ButtonLink href="/sign-up" size="lg" variant="tonal">
            Create account
          </ButtonLink>
        </div>
      </div>
      <ul className="stagger grid gap-3">
        {[
          { icon: Video, t: 'Film a 8–30 s video', b: 'Show the real item; that is what sells it.' },
          { icon: Wallet, t: 'Keep 100% of your price', b: 'Paid to eSewa, Khalti or your bank.' },
          {
            icon: CheckCircle2,
            t: 'Protected payments',
            b: 'Buyers pay first; you ship with a booked pickup.',
          },
        ].map(({ icon: Icon, t, b }, i) => (
          <li
            key={t}
            className="flex items-center gap-4 rounded-card bg-surface p-5 shadow-e1"
            style={{ ['--i' as string]: i }}
          >
            <span
              className={clsx(
                'cookie flex size-12 shrink-0 items-center justify-center text-ink',
                CATEGORY_TINTS[i],
              )}
            >
              <Icon size={22} aria-hidden />
            </span>
            <span>
              <span className="block text-title-m">{t}</span>
              <span className="block text-body-m text-muted">{b}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BecomeSeller() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [handle, setHandle] = useState('');
  const [touched, setTouched] = useState(false);
  const check = useDebounced({ name: name.trim(), city, handle: handle || handleFromName(name) }, 400);
  const avail = useQuery({
    queryKey: ['handles', check],
    queryFn: () =>
      api<{ available: boolean; suggestions: string[] }>(
        `/sellers/handles?${new URLSearchParams({ name: check.name || check.handle, ...(check.city ? { city: check.city } : {}), handle: check.handle })}`,
      ),
    enabled: check.name.length > 0 && HANDLE_RE.test(check.handle),
  });
  const h = handle || handleFromName(name);
  const create = useMutation({
    mutationFn: () =>
      api('/sellers', {
        method: 'POST',
        json: { handle: h, displayName: name.trim(), type: 'individual', city },
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['me'] }),
  });
  const handleError =
    h && !HANDLE_RE.test(h)
      ? 'Use 3–24 letters, numbers or underscores'
      : avail.data && !avail.data.available
        ? 'That handle is taken'
        : undefined;
  const ok = name.trim().length >= 2 && city && HANDLE_RE.test(h) && avail.data?.available;
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 pb-16 pt-6 sm:px-6 lg:pt-10">
      <header className="space-y-2 animate-rise-in">
        <span className="prism cookie flex size-16 items-center justify-center text-ink">
          <Store size={28} aria-hidden />
        </span>
        <h1 className="text-headline-l">Create your shop</h1>
        <p className="text-body-l text-muted">One minute, then you can list your first item.</p>
      </header>
      <Field
        label="Shop name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
        placeholder="e.g. Patan Vintage"
      />
      <PlacePicker
        value={city}
        onChange={setCity}
        error={touched && !city ? 'Choose your city' : undefined}
      />
      <div className="space-y-2">
        <Field
          label="Handle"
          prefix="@"
          value={h}
          onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24))}
          error={handleError}
          hint={
            avail.data?.available
              ? `pikzu.com/@${h.toLowerCase()} is yours`
              : `pikzu.com/@${h.toLowerCase() || 'yourshop'}`
          }
        />
        {!!avail.data?.suggestions.length && !avail.data.available && (
          <div className="flex flex-wrap gap-2">
            {avail.data.suggestions.map((s) => (
              <Chip key={s} onClick={() => setHandle(s)}>
                @{s}
              </Chip>
            ))}
          </div>
        )}
      </div>
      {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
      <Button
        size="lg"
        className="w-full"
        disabled={!ok}
        loading={create.isPending}
        onClick={() => {
          setTouched(true);
          if (ok) create.mutate();
        }}
      >
        Create my shop
      </Button>
    </div>
  );
}

function Frame({
  step,
  children,
  onBack,
  footer,
}: {
  step: SellStep;
  children: ReactNode;
  onBack?: () => void;
  footer?: ReactNode;
}) {
  const n = STEPS.indexOf(step);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-32 pt-4 sm:px-6 lg:pb-16 lg:pt-8">
      <div className="sticky top-0 z-10 -mx-4 mb-5 bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:top-16">
        <div className="flex items-center gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="press flex size-10 items-center justify-center rounded-full hover:bg-surface-2"
            >
              <ArrowLeft size={20} aria-hidden />
            </button>
          ) : (
            <Link
              href="/"
              aria-label="Close"
              className="press flex size-10 items-center justify-center rounded-full hover:bg-surface-2"
            >
              <X size={20} aria-hidden />
            </Link>
          )}
          <div className="flex-1">
            {n >= 0 && <p className="text-label uppercase text-muted">Step {n + 1} of 3</p>}
            <div className="mt-1 flex gap-1.5" aria-hidden>
              {STEPS.map((s, i) => (
                <span
                  key={s}
                  className={clsx(
                    'h-1.5 flex-1 rounded-full transition-colors duration-500',
                    i <= n || step === 'done' ? 'bg-accent' : 'bg-surface-3',
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div key={step} className="animate-rise-in">
        {children}
      </div>
      {footer && (
        <div className="acrylic fixed inset-x-0 bottom-0 z-30 border-t border-border px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 lg:static lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="mx-auto max-w-3xl">{footer}</div>
        </div>
      )}
    </div>
  );
}

const stepFromPath = (path: string): SellStep => {
  const s = path.split('/')[2] as SellStep | undefined;
  return s && ['details', 'media', 'done'].includes(s) ? s : 'category';
};

function Flow({ step: initial }: { step: SellStep }) {
  // Steps change with history.pushState: Next keeps this tree (and the draft in memory), the
  // URL stays shareable, and Back walks through the steps.
  const pathname = usePathname();
  const step = pathname.startsWith('/sell') ? stepFromPath(pathname) : initial;
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(EMPTY);
  const [restore, setRestore] = useState<Draft | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [clip, setClip] = useState<ClipState>({ progress: 0, uploading: false });
  const [showErrors, setShowErrors] = useState(false);
  const uploadRun = useRef(0);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });
  const category = categories.data?.find((c) => c.slug === d.category);
  const go = (s: SellStep) => {
    window.history.pushState(null, '', s === 'category' ? '/sell' : `/sell/${s}`);
    window.scrollTo({ top: 0 });
  };
  const set = useCallback((patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch })), []);

  // Restore prompt, then autosave (photos as URLs, the video file itself).
  useEffect(() => {
    void idbGet<Draft>(DRAFT_KEY)
      .then((saved) => {
        if (saved && (saved.title || saved.category || saved.photos.length)) setRestore(saved);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded || restore) return;
    const t = setTimeout(() => {
      void idbSet(DRAFT_KEY, {
        ...d,
        photos: photos.filter((p) => p.url).map((p) => p.url!),
        video: clip.file,
        savedAt: Date.now(),
      }).catch(() => undefined);
    }, 600);
    return () => clearTimeout(t);
  }, [d, photos, clip.file, loaded, restore]);

  const startUpload = useCallback((file: File, durationSec?: number) => {
    const run = ++uploadRun.current;
    setClip({ file, preview: URL.createObjectURL(file), durationSec, progress: 0, uploading: true });
    uploadClip(file, (p) => run === uploadRun.current && setClip((c) => ({ ...c, progress: p })))
      .then(
        (assetId) =>
          run === uploadRun.current && setClip((c) => ({ ...c, assetId, uploading: false, progress: 1 })),
      )
      .catch(
        (e) =>
          run === uploadRun.current && setClip((c) => ({ ...c, uploading: false, error: errorMessage(e) })),
      );
  }, []);

  const applyRestore = (saved: Draft) => {
    setD({ ...EMPTY, ...saved });
    setPhotos(saved.photos.map((url) => ({ key: url, url, preview: url, state: 'done' })));
    if (saved.video) startUpload(saved.video);
    setRestore(null);
  };

  const price = Math.round(Number(d.rupees || 0) * 100);
  const sale = salePrice(price, d.discount, Number(d.discountValue || 0));
  const detailsProblems = useMemo(() => {
    const p: string[] = [];
    if (d.title.trim().length < 3) p.push('title');
    if (price < 100) p.push('price');
    if (!d.city) p.push('city');
    if (d.discount !== 'none' && sale === null) p.push('discount');
    if (category && missingSpecs(category, d.specs).length) p.push('specs');
    return p;
  }, [d, price, sale, category]);

  const submit = useMutation({
    mutationFn: () =>
      api<{ id: string; slug?: string }>('/listings', {
        method: 'POST',
        json: {
          categorySlug: d.category,
          title: d.title.trim(),
          description: d.description.trim(),
          pricePaisa: price,
          salePricePaisa: sale ?? undefined,
          negotiable: d.negotiable,
          hashtags: d.tags,
          specs: Object.fromEntries(Object.entries(d.specs).filter(([, v]) => v !== undefined && v !== '')),
          city: d.city,
          location: d.location,
          mediaAssetId: clip.assetId,
          images: photos.filter((p) => p.url).map((p) => p.url!),
        },
      }),
    onSuccess: () => {
      void idbDel(DRAFT_KEY);
      void qc.invalidateQueries({ queryKey: ['listings', 'mine'] });
      go('done');
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  if (!loaded || categories.isPending)
    return (
      <Frame step={step}>
        <FormSkeleton fields={4} />
      </Frame>
    );

  if (restore)
    return (
      <Frame step={step}>
        <EmptyState
          icon={Store}
          title="Continue your draft?"
          body={`“${restore.title || 'Untitled item'}” — saved ${restore.savedAt ? new Date(restore.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'earlier'}.`}
          action={
            <>
              <Button onClick={() => applyRestore(restore)}>Continue draft</Button>
              <Button
                variant="tonal"
                onClick={() => {
                  void idbDel(DRAFT_KEY);
                  setRestore(null);
                }}
              >
                Start fresh
              </Button>
            </>
          }
        />
      </Frame>
    );

  if (step === 'done')
    return (
      <Frame step="done">
        <EmptyState
          icon={PartyPopper}
          title="Sent for review"
          body="We check new listings quickly. You’ll get a notification when it’s live in the feed."
          action={
            <>
              <ButtonLink href="/seller">Go to Seller hub</ButtonLink>
              <ButtonLink
                href="/sell"
                variant="tonal"
                onClick={() => {
                  setD(EMPTY);
                  setPhotos([]);
                  setClip({ progress: 0, uploading: false });
                }}
              >
                List another
              </ButtonLink>
            </>
          }
        />
      </Frame>
    );

  if (step === 'category' || !category)
    return (
      <Frame step="category">
        <h1 className="mb-1 text-headline-m">What are you selling?</h1>
        <p className="mb-5 text-body-m text-muted">
          Pick a category; the next step asks only what matters for it.
        </p>
        <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(categories.data ?? []).map((c, i) => {
            const Icon = categoryIcon(c.slug);
            const on = d.category === c.slug;
            return (
              <li key={c.slug} style={{ ['--i' as string]: i }}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    set({ category: c.slug, specs: d.category === c.slug ? d.specs : {} });
                    go('details');
                  }}
                  className={clsx(
                    'press lift flex h-full w-full flex-col items-start gap-3 rounded-card border-2 bg-surface p-4 text-left shadow-e1',
                    on ? 'border-accent' : 'border-transparent',
                  )}
                >
                  <span
                    className={clsx(
                      i % 3 === 1 ? 'clover' : 'cookie',
                      'flex size-12 items-center justify-center text-ink',
                      CATEGORY_TINTS[i % CATEGORY_TINTS.length],
                    )}
                  >
                    <Icon size={22} aria-hidden />
                  </span>
                  <span className="text-title-s">{c.name.en}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Frame>
    );

  if (step === 'details')
    return (
      <Frame
        step="details"
        onBack={() => go('category')}
        footer={
          <Button
            size="lg"
            className="w-full"
            onClick={() => {
              setShowErrors(true);
              if (!detailsProblems.length) go('media');
              else
                requestAnimationFrame(() =>
                  document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
                );
            }}
          >
            Continue to video & photos
          </Button>
        }
      >
        <div className="space-y-8">
          <Section title="The basics" sub={category.name.en}>
            <Field
              label="Title"
              value={d.title}
              maxLength={TITLE_MAX}
              trailing={`${d.title.length}/${TITLE_MAX}`}
              onChange={(e) => set({ title: e.target.value })}
              error={showErrors && d.title.trim().length < 3 ? 'Give it a title (3+ characters)' : undefined}
              placeholder="e.g. Nike Air Force 1, size 42"
            />
            <Field
              label="Price"
              prefix="Rs"
              inputMode="numeric"
              value={d.rupees}
              onChange={(e) => set({ rupees: e.target.value.replace(/\D/g, '').slice(0, 9) })}
              hint="You keep 100%. Buyers pay a small protection fee on top."
              error={showErrors && price < 100 ? 'Set a price' : undefined}
            />
          </Section>

          <Section title="Details" sub="Buyers filter by these">
            <CategoryForm
              category={category}
              value={d.specs}
              onChange={(specs) => set({ specs })}
              showErrors={showErrors}
            />
            <TextArea
              label="Description (optional)"
              value={d.description}
              maxLength={DESCRIPTION_MAX}
              trailing={`${d.description.length}/${DESCRIPTION_MAX}`}
              onChange={(e) => set({ description: e.target.value })}
              placeholder="Size, fit, flaws, why you’re selling…"
            />
          </Section>

          <Section title="Price options">
            <SegmentedTabs<DiscountMode>
              label="Discount"
              value={d.discount}
              onChange={(discount) => set({ discount, discountValue: '' })}
              items={[
                { value: 'none', label: 'No discount' },
                { value: 'percent', label: '% off' },
                { value: 'rupees', label: 'Rs off' },
              ]}
            />
            {d.discount !== 'none' && (
              <Field
                label={d.discount === 'percent' ? 'Discount (1–90%)' : 'Discount in rupees'}
                inputMode="numeric"
                prefix={d.discount === 'rupees' ? 'Rs' : undefined}
                trailing={d.discount === 'percent' ? '%' : undefined}
                value={d.discountValue}
                onChange={(e) => set({ discountValue: e.target.value.replace(/\D/g, '').slice(0, 7) })}
                hint={sale !== null ? `Buyers pay ${formatNpr(sale)}` : undefined}
                error={showErrors && sale === null ? 'Enter a discount below the price' : undefined}
              />
            )}
            <div className="rounded-md bg-surface-2 px-4">
              <Switch
                label="Open to offers"
                description="Buyers can offer from 30% of your price; you accept, counter or decline."
                checked={d.negotiable}
                onChange={(negotiable) => set({ negotiable })}
              />
            </div>
          </Section>

          <Section title="Hashtags" sub={`Up to ${MAX_TAGS}; they help buyers find it`}>
            <Hashtags
              tags={d.tags}
              onChange={(tags) => set({ tags })}
              title={d.title}
              category={category.slug}
            />
          </Section>

          <Section title="Location" sub="Buyers see the area, never your address">
            <PlacePicker
              value={d.city}
              onChange={(city) => set({ city })}
              error={showErrors && !d.city ? 'Choose your city' : undefined}
            />
            <PickupArea value={d.location} onChange={(location) => set({ location })} />
          </Section>
        </div>
      </Frame>
    );

  // Media.
  const hasMedia = Boolean(clip.assetId) || photos.some((p) => p.url);
  const busy = clip.uploading || photos.some((p) => p.state === 'uploading');
  return (
    <Frame
      step="media"
      onBack={() => go('details')}
      footer={
        <Button
          size="lg"
          className="w-full"
          disabled={!hasMedia || busy || detailsProblems.length > 0}
          loading={submit.isPending}
          onClick={() => submit.mutate()}
        >
          {busy ? 'Waiting for uploads…' : !hasMedia ? 'Add a video or a photo' : 'Submit for review'}
        </Button>
      }
    >
      <div className="space-y-8">
        <Section title="Proof video" sub="Recommended: listings with video sell faster">
          <VideoPicker
            clip={clip}
            minSec={category.minVideoSec ?? 8}
            maxSec={category.maxVideoSec ?? 30}
            prompts={((category as unknown as { videoPrompts?: { en: string }[] }).videoPrompts ?? []).map(
              (p) => p.en,
            )}
            onPick={(f, s) => startUpload(f, s)}
            onRemove={() => {
              uploadRun.current++;
              setClip({ progress: 0, uploading: false });
            }}
          />
        </Section>
        <Section title="Photos" sub="Up to 8">
          <PhotoGrid items={photos} onChange={setPhotos} />
        </Section>
        <Section title="Summary">
          <dl className="divide-y divide-border rounded-card bg-surface px-4 shadow-e1">
            {[
              ['Category', category.name.en],
              ['Title', d.title || '—'],
              ['Price', price ? formatNpr(price) : '—'],
              ...(sale !== null ? [['Buyers pay', formatNpr(sale)]] : []),
              ['Offers', d.negotiable ? 'Open to offers' : 'Fixed price'],
              ['Location', d.city || '—'],
              ['Hashtags', d.tags.length ? d.tags.map((t) => `#${t}`).join(' ') : '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-3">
                <dt className="text-body-m text-muted">{k}</dt>
                <dd className="text-right text-title-s">{v}</dd>
              </div>
            ))}
          </dl>
          {detailsProblems.length > 0 && (
            <Alert tone="warning">Some details are missing. Go back and finish them first.</Alert>
          )}
        </Section>
      </div>
    </Frame>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-title-l">{title}</h2>
        {sub && <p className="text-body-s text-muted">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

export function Hashtags({
  tags,
  onChange,
  title,
  category,
}: {
  tags: string[];
  onChange(t: string[]): void;
  title: string;
  category: string;
}) {
  const [text, setText] = useState('');
  const q = useDebounced(normalizeTag(text), 250);
  const deb = useDebounced(title, 600);
  const typeahead = useQuery({
    queryKey: ['hashtags', 'search', q],
    queryFn: () => api<TrendingTag[]>(`/hashtags/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 0,
  });
  const ideas = useQuery({
    queryKey: ['hashtags', 'suggest', deb, category],
    queryFn: () => api<string[]>(`/hashtags/suggest?${new URLSearchParams({ title: deb, category })}`),
    staleTime: 60_000,
  });
  const add = (raw: string) => {
    const t = normalizeTag(raw);
    if (!t || tags.includes(t) || tags.length >= MAX_TAGS) return;
    onChange([...tags, t]);
    setText('');
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <Chip key={t} selected onRemove={() => onChange(tags.filter((x) => x !== t))}>
            #{t}
          </Chip>
        ))}
      </div>
      {tags.length < MAX_TAGS && (
        <div className="relative">
          <Field
            label="Add a hashtag"
            prefix="#"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
                e.preventDefault();
                add(text);
              }
            }}
            trailing={`${tags.length}/${MAX_TAGS}`}
          />
          {q && !!typeahead.data?.length && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-border bg-surface p-1 shadow-e3">
              {typeahead.data.slice(0, 6).map((t) => (
                <li key={t.tag}>
                  <button
                    type="button"
                    onClick={() => add(t.tag)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-surface-2"
                  >
                    <span className="flex items-center gap-1.5 text-title-s">
                      <Hash size={15} aria-hidden />
                      {t.tag}
                    </span>
                    <span className="text-body-s text-muted tabular-nums">{t.count} items</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!!ideas.data?.length && (
        <div className="flex flex-wrap gap-2">
          <span className="self-center text-body-s text-muted">Ideas:</span>
          {ideas.data
            .filter((t) => !tags.includes(t))
            .slice(0, 8)
            .map((t) => (
              <Chip key={t} icon={<Plus size={14} aria-hidden />} onClick={() => add(t)}>
                #{t}
              </Chip>
            ))}
        </div>
      )}
    </div>
  );
}

function PickupArea({
  value,
  onChange,
}: {
  value?: { lat: number; lng: number };
  onChange(v?: { lat: number; lng: number }): void;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const locate = () => {
    setBusy(true);
    setError(undefined);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        const [[w, s], [e, n]] = NEPAL_BOUNDS;
        const { latitude: lat, longitude: lng } = p.coords;
        if (lat < s || lat > n || lng < w || lng > e)
          return setError('You seem to be outside Nepal. Pick your city above instead.');
        onChange({ lat: +lat.toFixed(4), lng: +lng.toFixed(4) });
      },
      () => {
        setBusy(false);
        setError('Location is blocked. Allow it in the browser, or just pick your city.');
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  };
  return (
    <div className="space-y-3">
      {value ? (
        <div className="overflow-hidden rounded-card bg-surface shadow-e1">
          <div className="relative h-44">
            <PickupMap lat={value.lat} lng={value.lng} />
          </div>
          <div className="flex items-center justify-between gap-3 p-3">
            <p className="flex items-center gap-2 text-body-s text-muted">
              <Check size={16} className="text-protected" aria-hidden /> Pickup area set (about 1 km, never
              your exact spot)
            </p>
            <Button size="sm" variant="ghost" onClick={() => onChange(undefined)}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="tonal" icon={<LocateFixed size={17} aria-hidden />} loading={busy} onClick={locate}>
          Set pickup area from my location
        </Button>
      )}
      {error && (
        <p role="alert" className="text-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
