'use client';

import { isoFromLocal, localDateTime } from '@/lib/datetime';
import { useAppConfig } from '@/lib/config';
import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Megaphone, Rocket, Tag, Ticket, Timer } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { normalizePromo } from '@/lib/address';
import { api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import { priceNow } from '@/lib/price';
import type { CheckoutInstruction, ListingCard } from '@/lib/types';
import { DealTimer, Price } from '../price';
import { PaymentLogo } from '../payment-logo';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Img,
  ListRowsSkeleton,
  Page,
  SegmentedTabs,
  Select,
  Sheet,
  Switch,
  useToast,
} from '../ui';

type Tab = 'deals' | 'codes' | 'ads';
interface Promo {
  id: string;
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  minOrderPaisa: number;
  maxUses: number | null;
  uses: number;
  active: boolean;
  public: boolean;
  endsAt: string | null;
  discountGivenPaisa: number;
}
interface Boost {
  id: string;
  status: string;
  tier: string;
  amountPaisa: number;
  impressions: number;
  startsAt?: string | null;
  endsAt: string | null;
  listing?: { title: string };
}
interface Tier {
  tier: 'quick' | 'standard' | 'max';
  hours: number;
  pricePaisa: number;
}

const BOOST_STATUS: Record<string, string> = {
  pending_payment: 'Waiting for payment',
  pending_review: 'In review',
  in_review: 'In review',
  active: 'Running',
  running: 'Running',
  rejected: 'Rejected',
  ended: 'Ended',
  expired: 'Ended',
};

/** Promotions (§6.13): Deals (6 h / 24 h / 3 d), promo codes (create, usage, switch) and Ads. */
export function PromotionsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = (
    ['deals', 'codes', 'ads'].includes(params.get('tab') ?? '') ? params.get('tab') : 'deals'
  ) as Tab;
  const mine = useQuery({
    queryKey: ['listings', 'mine'],
    queryFn: () => api<ListingCard[]>('/listings/mine'),
  });
  const active = (mine.data ?? []).filter((l) => l.status === 'active');
  return (
    <Page
      title="Promotions"
      subtitle="Sell faster with deals, codes and sponsored placement."
      wide
      className="max-w-5xl"
    >
      <SegmentedTabs<Tab>
        label="Promotion type"
        value={tab}
        onChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
        items={[
          { value: 'deals', label: 'Deals' },
          { value: 'codes', label: 'Promo codes' },
          { value: 'ads', label: 'Ads' },
        ]}
      />
      <div key={tab} className="animate-fade-in">
        {tab === 'deals' ? (
          <Deals listings={active} loading={mine.isPending} />
        ) : tab === 'codes' ? (
          <Codes listings={active} />
        ) : (
          <Ads listings={active} preselect={params.get('boost')} />
        )}
      </div>
    </Page>
  );
}

function Deals({ listings, loading }: { listings: ListingCard[]; loading: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<ListingCard | null>(null);
  const [pct, setPct] = useState(15);
  const [hours, setHours] = useState(24);
  const save = useMutation({
    mutationFn: ({ l, end }: { l: ListingCard; end?: boolean }) =>
      api(`/listings/${l.id}`, {
        method: 'PATCH',
        json: end
          ? { salePricePaisa: null, saleEndsAt: null }
          : {
              salePricePaisa: Math.round((l.pricePaisa * (100 - pct)) / 100 / 100) * 100,
              saleEndsAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
            },
      }),
    onSuccess: (_d, v) => {
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['listings', 'mine'] });
      toast({ message: v.end ? 'Deal ended' : 'Deal started · shown in Explore’s Deals', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  if (loading) return <ListRowsSkeleton rows={4} />;
  if (!listings.length)
    return (
      <EmptyState compact icon={Timer} title="No live items" body="Deals work on items that are live." />
    );
  return (
    <>
      <p className="mb-3 text-body-m text-muted">
        Deals are shown in Explore’s “Deals ending soon” with a live countdown.
      </p>
      <ul className="stagger space-y-2.5">
        {listings.map((l, i) => {
          const onDeal = l.salePricePaisa !== null && l.saleEndsAt;
          return (
            <li
              key={l.id}
              style={{ ['--i' as string]: i }}
              className="flex items-center gap-3 rounded-card bg-surface p-3 shadow-e1"
            >
              <span className="relative size-14 shrink-0 overflow-hidden rounded-photo bg-surface-2">
                <Img src={l.cover ?? l.media?.poster} alt="" fill sizes="56px" className="object-cover" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-title-s">{l.title}</span>
                <Price listing={l} size="sm" />
                {onDeal && <DealTimer endsAt={l.saleEndsAt} compact />}
              </span>
              {onDeal ? (
                <Button
                  size="sm"
                  variant="tonal"
                  loading={save.isPending && save.variables?.l.id === l.id}
                  onClick={() => save.mutate({ l, end: true })}
                >
                  End deal
                </Button>
              ) : (
                <Button size="sm" icon={<Timer size={16} aria-hidden />} onClick={() => setEditing(l)}>
                  Start deal
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Start a deal"
        description={editing?.title}
        size="sm"
        footer={
          <Button
            className="w-full"
            loading={save.isPending}
            onClick={() => editing && save.mutate({ l: editing })}
          >
            Start ·{' '}
            {editing ? formatNpr(Math.round((editing.pricePaisa * (100 - pct)) / 100 / 100) * 100) : ''}
          </Button>
        }
      >
        <div className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-title-s">Discount</legend>
            <div className="flex flex-wrap gap-2">
              {[10, 15, 20, 30, 40].map((p) => (
                <Chip key={p} selected={pct === p} onClick={() => setPct(p)}>
                  {p}% off
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-title-s">Runs for</legend>
            <div className="flex flex-wrap gap-2">
              {[
                [6, '6 hours'],
                [24, '24 hours'],
                [72, '3 days'],
              ].map(([h, label]) => (
                <Chip key={h} selected={hours === h} onClick={() => setHours(h as number)}>
                  {label}
                </Chip>
              ))}
            </div>
          </fieldset>
        </div>
      </Sheet>
    </>
  );
}

function Codes({ listings }: { listings: ListingCard[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const promos = useQuery({ queryKey: ['promos'], queryFn: () => api<Promo[]>('/sellers/me/promos') });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    code: '',
    kind: 'percent' as 'percent' | 'amount',
    value: '',
    minOrder: '',
    startsAt: localDateTime(new Date()),
    endsAt: localDateTime(new Date(Date.now() + 14 * 86_400_000)),
    maxUses: '',
    public: true,
    firstOrder: false,
    listingId: '',
  });
  const value = Number(f.value || 0);
  const dateError =
    f.startsAt && f.endsAt && new Date(f.endsAt) <= new Date(f.startsAt)
      ? 'Must end after it starts'
      : undefined;
  const valueError =
    f.value && (f.kind === 'percent' ? value < 1 || value > 90 : value < 1)
      ? f.kind === 'percent'
        ? '1–90%'
        : 'At least Rs 1'
      : undefined;
  const create = useMutation({
    mutationFn: () =>
      api('/sellers/me/promos', {
        method: 'POST',
        json: {
          code: f.code,
          kind: f.kind,
          value: f.kind === 'percent' ? value : value * 100,
          minOrderPaisa: Number(f.minOrder || 0) * 100,
          startsAt: isoFromLocal(f.startsAt),
          endsAt: isoFromLocal(f.endsAt),
          maxUses: f.maxUses ? Number(f.maxUses) : null,
          public: f.public,
          firstOrderOnly: f.firstOrder,
          listingId: f.listingId || null,
        },
      }),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['promos'] });
      toast({ message: 'Promo code created', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const toggle = useMutation({
    mutationFn: (p: Promo) =>
      api(`/sellers/me/promos/${p.id}`, { method: 'PATCH', json: { active: !p.active } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['promos'] }),
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-body-m text-muted">
          Public codes show on your items, the watch page and at checkout.
        </p>
        <Button icon={<Ticket size={17} aria-hidden />} onClick={() => setOpen(true)}>
          New code
        </Button>
      </div>
      {promos.isPending ? (
        <ListRowsSkeleton rows={3} />
      ) : !promos.data?.length ? (
        <EmptyState
          compact
          icon={Ticket}
          title="No promo codes yet"
          body="Create one to reward followers or clear stock."
        />
      ) : (
        <ul className="stagger grid gap-3 sm:grid-cols-2">
          {promos.data.map((p, i) => (
            <li key={p.id} style={{ ['--i' as string]: i }}>
              <Card className={clsx('space-y-3', !p.active && 'opacity-70')}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-2 text-title-l tracking-wide">
                      <Tag size={18} aria-hidden /> {p.code}
                    </p>
                    <p className="text-body-s text-muted">
                      {p.kind === 'percent' ? `${p.value}% off` : `${formatNpr(p.value)} off`}
                      {p.minOrderPaisa ? ` · min ${formatNpr(p.minOrderPaisa)}` : ''}
                      {p.public ? ' · Public' : ' · Private'}
                    </p>
                  </div>
                  <Switch label={`${p.code} active`} checked={p.active} onChange={() => toggle.mutate(p)} />
                </div>
                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-surface-2 p-2">
                    <dt className="text-label text-muted">Used</dt>
                    <dd className="text-title-s tabular-nums">
                      {p.uses}
                      {p.maxUses ? `/${p.maxUses}` : ''}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-surface-2 p-2">
                    <dt className="text-label text-muted">Given</dt>
                    <dd className="text-title-s tabular-nums">{formatNpr(p.discountGivenPaisa)}</dd>
                  </div>
                  <div className="rounded-xl bg-surface-2 p-2">
                    <dt className="text-label text-muted">Ends</dt>
                    <dd className="text-title-s">
                      {p.endsAt
                        ? new Date(p.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                        : 'Never'}
                    </dd>
                  </div>
                </dl>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="New promo code"
        footer={
          <Button
            className="w-full"
            disabled={f.code.length < 3 || !value || Boolean(valueError) || Boolean(dateError)}
            loading={create.isPending}
            onClick={() => create.mutate()}
          >
            Create code
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Code"
            value={f.code}
            onChange={(e) => setF({ ...f, code: normalizePromo(e.target.value).replace(/[^A-Z0-9]/g, '') })}
            hint="3–20 letters or digits"
            className="sm:col-span-2"
          />
          <div className="sm:col-span-2">
            <SegmentedTabs
              label="Discount type"
              value={f.kind}
              onChange={(kind) => setF({ ...f, kind, value: '' })}
              items={[
                { value: 'percent', label: '% off' },
                { value: 'amount', label: 'Rs off' },
              ]}
            />
          </div>
          <Field
            label={f.kind === 'percent' ? 'Percent (1–90)' : 'Rupees off'}
            inputMode="numeric"
            prefix={f.kind === 'amount' ? 'Rs' : undefined}
            value={f.value}
            onChange={(e) => setF({ ...f, value: e.target.value.replace(/\D/g, '').slice(0, 7) })}
            error={valueError}
          />
          <Field
            label="Minimum order (optional)"
            prefix="Rs"
            inputMode="numeric"
            value={f.minOrder}
            onChange={(e) => setF({ ...f, minOrder: e.target.value.replace(/\D/g, '') })}
          />
          <Field
            label="Starts"
            type="datetime-local"
            className="sm:col-span-2"
            value={f.startsAt}
            onChange={(e) => setF({ ...f, startsAt: e.target.value })}
          />
          <Field
            label="Ends (optional)"
            type="datetime-local"
            className="sm:col-span-2"
            value={f.endsAt}
            min={f.startsAt || undefined}
            onChange={(e) => setF({ ...f, endsAt: e.target.value })}
            error={dateError}
            hint="Leave empty to run until you switch it off."
          />
          <Field
            label="Max uses (optional)"
            inputMode="numeric"
            value={f.maxUses}
            onChange={(e) => setF({ ...f, maxUses: e.target.value.replace(/\D/g, '') })}
          />
          <Select
            label="Applies to"
            value={f.listingId}
            onChange={(e) => setF({ ...f, listingId: e.target.value })}
            className="sm:col-span-2"
          >
            <option value="">All my items</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </Select>
          <div className="rounded-md bg-surface-2 px-4 sm:col-span-2">
            <Switch
              label="Public"
              description="Show it on your items"
              checked={f.public}
              onChange={(v) => setF({ ...f, public: v })}
            />
            <Switch
              label="First order only"
              description="Only for a buyer’s first Pikzu order"
              checked={f.firstOrder}
              onChange={(v) => setF({ ...f, firstOrder: v })}
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
}

function Ads({ listings, preselect }: { listings: ListingCard[]; preselect: string | null }) {
  const toast = useToast();
  const cfg = useAppConfig();
  const boosts = useQuery({ queryKey: ['boosts'], queryFn: () => api<Boost[]>('/sellers/me/boosts') });
  const tiers = useQuery({
    queryKey: ['boosts', 'tiers'],
    queryFn: () => api<Tier[]>('/boosts/tiers'),
    staleTime: 3_600_000,
  });
  const [open, setOpen] = useState(Boolean(preselect));
  const [listingId, setListingId] = useState(preselect ?? '');
  const [tier, setTier] = useState<Tier['tier']>('standard');
  useEffect(() => {
    if (preselect) {
      setListingId(preselect);
      setOpen(true);
    }
  }, [preselect]);
  const buy = useMutation({
    mutationFn: () =>
      api<CheckoutInstruction>('/boosts', { method: 'POST', json: { listingId, tier, gateway: 'esewa' } }),
    onSuccess: continueToWallet,
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const selected = tiers.data?.find((t) => t.tier === tier);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-body-m text-muted">
          Boosted items show as Sponsored in the feed and in browse grids after a quick review.
        </p>
        <Button
          icon={<Rocket size={17} aria-hidden />}
          onClick={() => setOpen(true)}
          disabled={!listings.length || !cfg.boosts}
          title={cfg.boosts ? undefined : 'Boosts are paused right now'}
        >
          Boost an item
        </Button>
      </div>
      {boosts.isPending ? (
        <ListRowsSkeleton rows={3} />
      ) : !boosts.data?.length ? (
        <EmptyState
          compact
          icon={Megaphone}
          title="No ads yet"
          body="Boost an item to reach more buyers in For you and Nearby."
        />
      ) : (
        <ul className="stagger space-y-2.5">
          {boosts.data.map((b, i) => {
            const status = BOOST_STATUS[b.status] ?? b.status;
            const total =
              b.startsAt && b.endsAt ? new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime() : 0;
            const done = total ? Math.min(1, (Date.now() - new Date(b.startsAt!).getTime()) / total) : 0;
            return (
              <li
                key={b.id}
                style={{ ['--i' as string]: i }}
                className="space-y-2 rounded-card bg-surface p-4 shadow-e1"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-title-s">{b.listing?.title ?? 'Item'}</span>
                    <span className="block text-body-s text-muted">
                      {b.tier} · {formatNpr(b.amountPaisa)} · {b.impressions.toLocaleString('en-IN')}{' '}
                      impressions
                    </span>
                  </span>
                  <span
                    className={clsx(
                      'rounded-full px-2.5 py-0.5 text-label',
                      status === 'Running'
                        ? 'bg-protected/12 text-protected'
                        : status === 'Rejected'
                          ? 'bg-danger/12 text-danger'
                          : 'bg-surface-2 text-muted',
                    )}
                  >
                    {status}
                  </span>
                </div>
                {status === 'Running' && (
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-surface-3"
                    role="progressbar"
                    aria-valuenow={Math.round(done * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Time used"
                  >
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${done * 100}%` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Boost an item"
        description="Your item shows as Sponsored in the feed and browse grids. Pikzu reviews it first; you’re refunded if it’s rejected."
        footer={
          <Button
            className="w-full"
            disabled={!listingId || !selected}
            loading={buy.isPending}
            icon={<PaymentLogo method="esewa" size={22} />}
            onClick={() => buy.mutate()}
          >
            Pay {selected ? formatNpr(selected.pricePaisa) : ''} with eSewa
          </Button>
        }
      >
        <div className="space-y-5">
          <Select label="Item" value={listingId} onChange={(e) => setListingId(e.target.value)}>
            <option value="">Choose an item…</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} · {formatNpr(priceNow(l))}
              </option>
            ))}
          </Select>
          <div role="radiogroup" aria-label="Boost length" className="grid grid-cols-3 gap-2">
            {(tiers.data ?? []).map((t) => (
              <button
                key={t.tier}
                type="button"
                role="radio"
                aria-checked={tier === t.tier}
                onClick={() => setTier(t.tier)}
                className={clsx(
                  'press rounded-card border-2 p-3 text-left',
                  tier === t.tier ? 'border-accent bg-accent/10' : 'border-border bg-surface',
                )}
              >
                <span className="block text-title-s">
                  {t.hours < 24 ? `${t.hours} hours` : t.hours === 24 ? '24 hours' : `${t.hours / 24} days`}
                </span>
                <span className="block text-body-s text-muted tabular-nums">{formatNpr(t.pricePaisa)}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
