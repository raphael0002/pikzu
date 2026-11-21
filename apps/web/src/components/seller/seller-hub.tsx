'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Archive,
  BadgeCheck,
  ChevronRight,
  Eye,
  Heart,
  Megaphone,
  Package,
  PackageCheck,
  Plus,
  Share2,
  ShoppingBag,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { compactCount } from '@/lib/price';
import type { ListingCard } from '@/lib/types';
import { PaymentLogo } from '../payment-logo';
import { SellFlow } from '../sell/sell-flow';
import {
  Avatar,
  BarChart,
  Button,
  ButtonLink,
  Card,
  Chip,
  Confirm,
  DashboardSkeleton,
  ErrorState,
  Field,
  SegmentedTabs,
  ShareSheet,
  StatCard,
  Switch,
  useToast,
} from '../ui';

interface SellerMe {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  type: string;
  kycStatus: string;
  isPro: boolean;
  acceptsCod: boolean;
  listingLimit: number | null;
}
interface Earnings {
  series: { day: string; views: number; orders: number; salesPaisa: number }[];
  heldPaisa: number;
  availablePaisa: number;
  paidOutPaisa: number;
  payouts: {
    id: string;
    amountPaisa: number;
    method: string;
    status: string;
    batchDate: string;
    paidAt: string | null;
  }[];
  stats: {
    views: number;
    saves: number;
    liveListings: number;
    ordersToShip: number;
    completedOrders: number;
  };
}
interface SaleSummary {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  title: string;
  counterpart: string;
}

const KYC: Record<string, string> = {
  verified: 'Verified',
  pending: 'In review',
  rejected: 'Needs changes',
  none: 'Not verified',
};

/** Seller hub (§6.13): earnings, stats, 14-day chart, tiles, orders to pack, COD, payouts, consignors. */
export function SellerHub() {
  const me = useMe();
  const isSeller = Boolean(me.data?.seller);
  const seller = useQuery({
    queryKey: ['seller', 'me'],
    queryFn: () => api<SellerMe>('/sellers/me'),
    enabled: isSeller,
  });
  const earnings = useQuery({
    queryKey: ['seller', 'earnings'],
    queryFn: () => api<Earnings>('/sellers/me/earnings'),
    enabled: isSeller,
  });
  const sales = useQuery({
    queryKey: ['orders', 'seller'],
    queryFn: () => api<SaleSummary[]>('/orders?role=seller'),
    enabled: isSeller,
  });
  const archived = useQuery({
    queryKey: ['listings', 'archived'],
    queryFn: () => api<ListingCard[]>('/listings/archived'),
    enabled: isSeller,
  });
  const [metric, setMetric] = useState<'views' | 'orders' | 'sales'>('views');
  const [share, setShare] = useState(false);

  if (me.isPending)
    return (
      <Wrap>
        <DashboardSkeleton />
      </Wrap>
    );
  if (!isSeller) return <SellFlow step="category" />;
  if (seller.isPending || earnings.isPending)
    return (
      <Wrap>
        <DashboardSkeleton />
      </Wrap>
    );
  if (seller.isError || earnings.isError)
    return (
      <Wrap>
        <ErrorState
          onRetry={() => {
            void seller.refetch();
            void earnings.refetch();
          }}
        />
      </Wrap>
    );
  const s = seller.data;
  const e = earnings.data;
  const toPack = (sales.data ?? []).filter(
    (o) => o.state === 'PAID_HELD' || (o.state === 'CREATED' && o.paymentMethod === 'cod'),
  );
  const series = e.series.map((d) => ({
    label: d.day,
    value: metric === 'views' ? d.views : metric === 'orders' ? d.orders : d.salesPaisa,
  }));

  return (
    <Wrap>
      <header className="flex animate-rise-in flex-wrap items-center gap-4">
        <Avatar name={s.displayName} src={s.avatarUrl} size={64} ring />
        <div className="min-w-0 flex-1">
          <h1 className="text-headline-l">Seller hub</h1>
          <p className="text-body-m text-muted">
            @{s.handle} · {KYC[s.kycStatus] ?? s.kycStatus}
            {s.isPro ? ' · Pro' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/sell" icon={<Plus size={18} aria-hidden />}>
            Sell an item
          </ButtonLink>
          <ButtonLink href={`/@${s.handle}`} variant="tonal" icon={<Store size={17} aria-hidden />}>
            View shop
          </ButtonLink>
          <Button
            variant="tonal"
            icon={<Share2 size={17} aria-hidden />}
            onClick={() => setShare(true)}
            aria-label="Share shop"
          />
        </div>
      </header>

      {/* Bento: earnings + stats + chart. */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="force-dark relative overflow-hidden rounded-card bg-ink p-6 text-white lg:row-span-2">
          <span
            className="cookie absolute -right-16 -top-16 size-56 animate-spin-slow bg-accent/20"
            aria-hidden
          />
          <p className="relative flex items-center gap-2 text-label uppercase text-white/70">
            <Wallet size={14} aria-hidden /> Available to pay out
          </p>
          <p className="relative mt-1 text-display-m tabular-nums">{formatNpr(e.availablePaisa)}</p>
          <dl className="relative mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/8 p-3">
              <dt className="text-body-s text-white/70">Held for open orders</dt>
              <dd className="text-title-l tabular-nums">{formatNpr(e.heldPaisa)}</dd>
            </div>
            <div className="rounded-2xl bg-white/8 p-3">
              <dt className="text-body-s text-white/70">Paid out</dt>
              <dd className="text-title-l tabular-nums">{formatNpr(e.paidOutPaisa)}</dd>
            </div>
          </dl>
          <div className="relative mt-5">
            <p className="mb-2 text-title-s">Recent payouts</p>
            {e.payouts.length ? (
              <ul className="space-y-1.5">
                {e.payouts.slice(0, 5).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 text-body-s">
                    <PaymentLogo method={p.method} size={28} />
                    <span className="flex-1 text-white/80">
                      {new Date(p.paidAt ?? p.batchDate).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <span
                      className={clsx(
                        'rounded-full px-2 text-label capitalize',
                        p.status === 'paid' ? 'bg-protected/25 text-protected' : 'bg-white/10 text-white/80',
                      )}
                    >
                      {p.status}
                    </span>
                    <span className="tabular-nums">{formatNpr(p.amountPaisa)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-s text-white/70">Payouts land here after buyers confirm their items.</p>
            )}
          </div>
        </section>
        <div className="stagger grid grid-cols-3 gap-3 lg:col-span-2">
          <StatCard
            label="To ship"
            value={e.stats.ordersToShip}
            icon={PackageCheck}
            tone={e.stats.ordersToShip ? 'accent' : 'default'}
          />
          <StatCard
            label="Live"
            value={s.listingLimit ? `${e.stats.liveListings}/${s.listingLimit}` : e.stats.liveListings}
            icon={Store}
          />
          <StatCard label="Sold" value={e.stats.completedOrders} icon={ShoppingBag} tone="protected" />
        </div>
        <Card className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title-l">Last 14 days</h2>
            <SegmentedTabs<'views' | 'orders' | 'sales'>
              label="Chart metric"
              value={metric}
              onChange={setMetric}
              items={[
                { value: 'views', label: 'Views' },
                { value: 'orders', label: 'Orders' },
                { value: 'sales', label: 'Sales' },
              ]}
            />
          </div>
          <BarChart
            key={metric}
            title={metric === 'views' ? 'Views' : metric === 'orders' ? 'Orders' : 'Sales'}
            data={series}
            format={metric === 'sales' ? (n) => formatNpr(n) : undefined}
          />
          <p className="mt-2 flex gap-4 text-body-s text-muted">
            <span className="inline-flex items-center gap-1">
              <Eye size={14} aria-hidden /> {compactCount(e.stats.views)} views all time
            </span>
            <span className="inline-flex items-center gap-1">
              <Heart size={14} aria-hidden /> {compactCount(e.stats.saves)} saves
            </span>
          </p>
        </Card>
      </div>

      {/* Tiles. */}
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile href={`/@${s.handle}`} icon={Store} title="My listings" note={`${e.stats.liveListings} live`} />
        <Tile href="/seller/promotions" icon={Megaphone} title="Promotions" note="Deals, codes and ads" />
        <Tile
          href="/seller/archived"
          icon={Archive}
          title="Archived"
          note={`${archived.data?.length ?? 0} items`}
        />
        <Tile
          href="/seller/verification"
          icon={BadgeCheck}
          title="Verification"
          note={KYC[s.kycStatus] ?? s.kycStatus}
        />
      </div>

      {/* Orders to pack. */}
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-title-l">Orders to pack</h2>
          <Link href="/orders?role=seller" className="text-title-s text-secondary hover:underline">
            All sales
          </Link>
        </div>
        {toPack.length ? (
          <ul className="divide-y divide-border">
            {toPack.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="press flex items-center gap-3 py-3">
                  <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-ink">
                    <Package size={18} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-title-s">{o.title}</span>
                    <span className="block text-body-s text-muted">
                      #{o.number} · {o.counterpart}
                      {o.paymentMethod === 'cod' ? ' · Cash on delivery' : ''}
                    </span>
                  </span>
                  <span className="text-title-s text-secondary">Book pickup</span>
                  <ChevronRight size={18} className="text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-m text-muted">Nothing to pack right now.</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <CodSetting on={s.acceptsCod} />
        <PayoutMethod />
      </div>
      {s.type === 'shop' && <Consignors />}

      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        content={{
          title: s.displayName,
          subtitle: `@${s.handle} on Pikzu`,
          path: `/@${s.handle}`,
          image: s.avatarUrl,
        }}
      />
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div className="w-full space-y-6 px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pt-8">{children}</div>;
}

function Tile({
  href,
  icon: Icon,
  title,
  note,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  note: string;
}) {
  return (
    <Link href={href} className="press lift flex items-center gap-3 rounded-card bg-surface p-4 shadow-e1">
      <span className="cookie flex size-11 shrink-0 items-center justify-center bg-surface-2">
        <Icon size={20} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-title-s">{title}</span>
        <span className="block truncate text-body-s text-muted">{note}</span>
      </span>
      <ChevronRight size={18} className="text-muted" aria-hidden />
    </Link>
  );
}

function CodSetting({ on }: { on: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const save = useMutation({
    mutationFn: (acceptsCod: boolean) => api('/sellers/me', { method: 'PATCH', json: { acceptsCod } }),
    onSuccess: (_d, v) => {
      setConfirm(false);
      void qc.invalidateQueries({ queryKey: ['seller', 'me'] });
      toast({ message: v ? 'Cash on delivery is on' : 'Cash on delivery is off', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  return (
    <Card>
      <h2 className="mb-1 text-title-l">Cash on delivery</h2>
      <Switch
        label={on ? 'On · orders under Rs 5,000' : 'Off'}
        description="Buyers check the item at the door, then pay the courier. More buyers, slightly slower payouts."
        checked={on}
        disabled={save.isPending}
        onChange={(v) => (v ? save.mutate(true) : setConfirm(true))}
      />
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => save.mutate(false)}
        loading={save.isPending}
        title="Turn off cash on delivery?"
        body="Buyers will have to pay by wallet. Orders already placed with COD are not affected."
        confirmLabel="Turn off"
      />
    </Card>
  );
}

function PayoutMethod() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const current = useQuery({
    queryKey: ['payout-method'],
    queryFn: () =>
      api<{ method: string; accountNumberMasked: string; accountName?: string } | null>(
        '/sellers/me/payout-method',
      ),
  });
  const [method, setMethod] = useState<'esewa' | 'khalti' | 'bank'>('esewa');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [bank, setBank] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (current.data?.method) setMethod(current.data.method as 'esewa' | 'khalti' | 'bank');
    setName(current.data?.accountName ?? me.data?.name ?? '');
  }, [current.data, me.data?.name]);
  const valid =
    name.trim().length >= 2 && /^\d{6,20}$/.test(number) && (method !== 'bank' || bank.trim().length >= 2);
  const label = (m: string) => (m === 'esewa' ? 'eSewa' : m === 'khalti' ? 'Khalti' : 'Bank');
  const save = useMutation({
    mutationFn: () =>
      api('/sellers/me/payout-method', {
        method: 'PUT',
        json: {
          method,
          accountName: name.trim(),
          accountNumber: number,
          ...(method === 'bank' ? { bankName: bank.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setConfirm(false);
      setNumber('');
      void qc.invalidateQueries({ queryKey: ['payout-method'] });
      toast({ message: 'Payout method saved', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-title-l">Payouts</h2>
        <p className="text-body-s text-muted">
          {current.data
            ? `Paying to ${label(current.data.method)} ${current.data.accountNumberMasked}`
            : 'Add where we send your money.'}
        </p>
      </div>
      <div role="radiogroup" aria-label="Payout method" className="flex flex-wrap gap-2">
        {(['esewa', 'khalti', 'bank'] as const).map((m) => (
          <Chip
            key={m}
            role="radio"
            aria-checked={method === m}
            selected={method === m}
            icon={<PaymentLogo method={m} size={22} />}
            onClick={() => setMethod(m)}
          >
            {label(m)}
          </Chip>
        ))}
      </div>
      <Field label="Account holder name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label={method === 'bank' ? 'Account number' : `${label(method)} ID (mobile)`}
        inputMode="numeric"
        value={number}
        onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 20))}
        hint="6–20 digits"
      />
      {method === 'bank' && (
        <>
          <Field
            label="Bank name"
            list="nepal-banks"
            autoComplete="off"
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            hint="Pick your bank or type its name as printed on your cheque book"
          />
          <datalist id="nepal-banks">
            {NEPAL_BANKS.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </>
      )}
      <Button disabled={!valid} onClick={() => setConfirm(true)}>
        Save payout method
      </Button>
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => save.mutate()}
        loading={save.isPending}
        title="Save this payout method?"
        body="Future payouts go here. Check the number carefully."
        confirmLabel="Save"
      />
    </Card>
  );
}

/** Nepal's commercial (class A) banks, after the 2020s mergers. Suggestions only: any name works. */
const NEPAL_BANKS = [
  'Agricultural Development Bank',
  'Citizens Bank International',
  'Everest Bank',
  'Global IME Bank',
  'Himalayan Bank',
  'Kumari Bank',
  'Laxmi Sunrise Bank',
  'Machhapuchchhre Bank',
  'Nabil Bank',
  'Nepal Bank',
  'Nepal Investment Mega Bank',
  'Nepal SBI Bank',
  'NIC Asia Bank',
  'NMB Bank',
  'Prabhu Bank',
  'Prime Commercial Bank',
  'Rastriya Banijya Bank',
  'Sanima Bank',
  'Siddhartha Bank',
  'Standard Chartered Bank Nepal',
];

function Consignors() {
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({
    queryKey: ['consignors'],
    queryFn: () =>
      api<{ id: string; name: string; phone?: string | null; defaultShareBps: number }[]>('/consignors'),
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [share, setShare] = useState(6000);
  const add = useMutation({
    mutationFn: () =>
      api('/consignors', {
        method: 'POST',
        json: { name: name.trim(), ...(phone ? { phone } : {}), defaultShareBps: share },
      }),
    onSuccess: () => {
      setName('');
      setPhone('');
      void qc.invalidateQueries({ queryKey: ['consignors'] });
      toast({ message: 'Consignor added', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const owner = (2000 * share) / 10000;
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-title-l">Consignors</h2>
        <p className="text-body-s text-muted">People whose items you sell. Pikzu splits each sale for you.</p>
      </div>
      {!!list.data?.length && (
        <ul className="divide-y divide-border">
          {list.data.map((c) => (
            <li key={c.id} className="flex justify-between py-2.5 text-body-m">
              <span>
                {c.name}
                {c.phone ? ` · ${c.phone}` : ''}
              </span>
              <span className="text-muted">Owner keeps {c.defaultShareBps / 100}%</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field
          label="Mobile (optional)"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          error={phone && !/^9[678]\d{8}$/.test(phone) ? 'Enter a 10-digit mobile number' : undefined}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {[5000, 6000, 7000, 8000].map((bps) => (
          <Chip key={bps} selected={share === bps} onClick={() => setShare(bps)}>
            Owner keeps {bps / 100}%
          </Chip>
        ))}
      </div>
      <p className="text-body-s text-muted">
        On a Rs 2,000 sale: owner {formatNpr(owner * 100)}, you {formatNpr((2000 - owner) * 100)}.
      </p>
      <Button
        variant="tonal"
        disabled={name.trim().length < 2 || (phone !== '' && !/^9[678]\d{8}$/.test(phone))}
        loading={add.isPending}
        onClick={() => add.mutate()}
      >
        Add consignor
      </Button>
    </Card>
  );
}
