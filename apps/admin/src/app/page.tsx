'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CircleDollarSign,
  Eye,
  Megaphone,
  Package,
  ShoppingCart,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { compact, Donut, RankBars, SERIES, StatCard, TrendChart } from '@/components/charts';
import { Card, PageHeader } from '@/components/kit';
import { api } from '@/lib/api';
import { change, formatNpr, humanize, METHOD } from '@/lib/format';
import { useHydrated, useOverview } from '@/lib/hooks';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface Stats {
  days: number;
  series: {
    day: string;
    orders: number;
    sold: number;
    gmvPaisa: number;
    signups: number;
    listings: number;
    newSellers?: number;
  }[];
  totals: {
    orders: number;
    sold: number;
    gmvPaisa: number;
    averageOrderPaisa: number;
    signups: number;
    listings: number;
    cancelRate: number;
    refundRate: number;
  };
  previous?: { orders: number; sold: number; gmvPaisa: number; signups: number; listings: number };
  paymentMix: { method: string; orders: number; gmvPaisa: number }[];
  topCategories: { category: string; orders: number; gmvPaisa: number }[];
  topSellers?: { handle: string; displayName: string; orders: number; gmvPaisa: number }[];
  states: { state: string; orders: number }[];
}

const QUEUES: { key: string; label: string; href: string; sla?: string }[] = [
  { key: 'moderation', label: 'Moderation', href: '/moderation', sla: 'review within 2 h' },
  { key: 'reports', label: 'Reports', href: '/reports' },
  { key: 'kyc', label: 'KYC', href: '/kyc' },
  { key: 'disputes', label: 'Disputes', href: '/disputes', sla: 'decide within 15 days' },
  { key: 'tickets', label: 'Help desk', href: '/tickets' },
  { key: 'grievances', label: 'Grievances', href: '/grievances', sla: 'respond within 15 days' },
  { key: 'refunds', label: 'Refunds', href: '/refunds', sla: 'refund within 7 days' },
  { key: 'payouts', label: 'Payouts', href: '/payouts' },
  { key: 'ads', label: 'Boosts to review', href: '/ads' },
];

const PERIODS = [7, 30, 90, 365] as const;
const nprCompact = (paisa: number) => `Rs ${compact(paisa / 100)}`;
const shortDay = (d: string) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

/** Dashboard: KPIs with change vs previous period, trends, mix, and the work queues. */
export default function DashboardPage() {
  const overview = useOverview();
  const hydrated = useHydrated();
  const data = hydrated ? overview.data : undefined;
  const [days, setDays] = useState<number>(30);
  const [metric, setMetric] = useState<'gmv' | 'orders'>('gmv');
  const stats = useQuery({
    queryKey: ['stats', days],
    queryFn: () => api<Stats>(`/admin/stats?days=${days}`),
    enabled: Boolean(data),
  });
  const s = stats.data;
  const series = s?.series.map((d) => ({ ...d, gmv: d.gmvPaisa / 100 }));
  const trend = (k: keyof Stats['series'][number]) => s?.series.map((d) => Number(d[k] ?? 0));
  const queues = data
    ? QUEUES.map((q) => ({
        ...q,
        count: (data.queues as Record<string, number>)[q.key] ?? 0,
        late: (data.overdue as Record<string, number>)[q.key] ?? 0,
      }))
    : undefined;
  const open = queues?.reduce((n, q) => n + q.count, 0) ?? 0;
  const late = queues?.reduce((n, q) => n + q.late, 0) ?? 0;

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          data ? (
            <>
              Today (Nepal time): <span className="text-text">{data.today.orders} orders</span> ·{' '}
              <span className="text-text">{formatNpr(data.today.gmvPaisa)}</span> in sales
            </>
          ) : (
            'Loading today…'
          )
        }
        actions={
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Period"
            value={String(days)}
            onValueChange={(v) => v && setDays(Number(v))}
          >
            {PERIODS.map((d) => (
              <ToggleGroupItem key={d} value={String(d)} className="px-3">
                {d === 365 ? '1 year' : `${d} days`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />

      <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Sales (GMV)"
          icon={CircleDollarSign}
          value={s ? nprCompact(s.totals.gmvPaisa) : '—'}
          delta={s ? change(s.totals.gmvPaisa, s.previous?.gmvPaisa) : undefined}
          hint={`last ${days} days`}
          trend={trend('gmvPaisa')}
          color={SERIES[0]}
          href="/orders"
        />
        <StatCard
          label="Orders sold"
          icon={ShoppingCart}
          value={s ? s.totals.sold.toLocaleString() : '—'}
          delta={s ? change(s.totals.sold, s.previous?.sold) : undefined}
          hint={s ? `avg ${formatNpr(s.totals.averageOrderPaisa)}` : undefined}
          trend={trend('sold')}
          color={SERIES[1]}
          href="/orders"
        />
        <StatCard
          label="New users"
          icon={UserPlus}
          value={s ? s.totals.signups.toLocaleString() : '—'}
          delta={s ? change(s.totals.signups, s.previous?.signups) : undefined}
          hint={data ? `${compact(data.totals.users)} total` : undefined}
          trend={trend('signups')}
          color={SERIES[2]}
          href="/users"
        />
        <StatCard
          label="New listings"
          icon={Package}
          value={s ? s.totals.listings.toLocaleString() : '—'}
          delta={s ? change(s.totals.listings, s.previous?.listings) : undefined}
          hint={data ? `${compact(data.totals.liveListings)} live` : undefined}
          trend={trend('listings')}
          color={SERIES[3]}
          href="/listings"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title={metric === 'gmv' ? 'Sales' : 'Orders'}
          description={`Per day, last ${days} days (Nepal time)`}
          actions={
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              aria-label="Chart"
              value={metric}
              onValueChange={(v) => v && setMetric(v as 'gmv' | 'orders')}
            >
              <ToggleGroupItem value="gmv">Sales</ToggleGroupItem>
              <ToggleGroupItem value="orders">Orders</ToggleGroupItem>
            </ToggleGroup>
          }
        >
          {metric === 'gmv' ? (
            <TrendChart
              data={series}
              x="day"
              formatX={shortDay}
              series={[{ key: 'gmv', name: 'Sales' }]}
              format={(v) => `Rs ${v.toLocaleString('en-IN')}`}
            />
          ) : (
            <TrendChart
              data={series}
              x="day"
              formatX={shortDay}
              series={[
                { key: 'orders', name: 'Placed', color: SERIES[1] },
                { key: 'sold', name: 'Sold', color: SERIES[3] },
              ]}
            />
          )}
        </Card>
        <Card title="Health" description="Share of orders in the period">
          <div className="grid grid-cols-2 gap-3">
            <Health label="Cancelled" value={s?.totals.cancelRate} warn={0.15} />
            <Health label="Refunded" value={s?.totals.refundRate} warn={0.05} />
          </div>
          <div className="mt-4 space-y-2.5 text-sm">
            <Row icon={Store} label="Sellers" value={data?.totals.sellers} />
            <Row icon={Users} label="Users" value={data?.totals.users} />
            <Row icon={Eye} label="Listing views" value={data?.totals.views} />
            <Row icon={Megaphone} label="Active ads" value={data?.totals.activeAds} />
            <Row
              icon={Banknote}
              label="Sales, 30 days"
              value={data ? formatNpr(data.totals.gmv30dPaisa) : undefined}
            />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Growth" description="New users and listings per day">
          <TrendChart
            kind="bar"
            data={series}
            x="day"
            formatX={shortDay}
            height={220}
            series={[
              { key: 'signups', name: 'New users', color: SERIES[2] },
              { key: 'listings', name: 'New listings', color: SERIES[3] },
            ]}
          />
        </Card>
        <Card title="Orders by state" description="Where orders from this period are now">
          <Donut
            centerLabel="orders"
            data={
              s
                ? [...s.states]
                    .sort((a, b) => b.orders - a.orders)
                    .map((x) => ({ name: humanize(x.state), value: x.orders }))
                : undefined
            }
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Payment mix" description="By sales value">
          <Donut
            format={nprCompact}
            centerLabel="sales"
            data={s?.paymentMix.map((m) => ({ name: METHOD[m.method] ?? m.method, value: m.gmvPaisa }))}
          />
        </Card>
        <Card title="Top categories" description="By sales value">
          <RankBars
            format={nprCompact}
            data={s?.topCategories.map((c) => ({
              name: c.category,
              value: c.gmvPaisa,
              sub: `${c.orders} orders`,
            }))}
          />
        </Card>
        <Card title="Top shops" description="By sales value">
          <RankBars
            format={nprCompact}
            data={
              s
                ? (s.topSellers ?? []).map((t) => ({
                    name: `@${t.handle}`,
                    value: t.gmvPaisa,
                    sub: `${t.orders} orders`,
                  }))
                : undefined
            }
          />
        </Card>
      </div>

      <Card
        title="Work queues"
        description={
          queues ? (
            <>
              {open} open{late > 0 && <span className="text-danger"> · {late} past their deadline</span>}
            </>
          ) : undefined
        }
      >
        <div className="stagger grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(queues ?? QUEUES.map((q) => ({ ...q, count: undefined, late: 0 }))).map((q) => (
            <Link
              key={q.key}
              href={q.href}
              className={clsx(
                'group flex items-center gap-3 rounded-control border p-3 transition hover:bg-surface-2',
                q.late ? 'border-danger/40 bg-danger/5' : 'border-border',
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{q.label}</p>
                <p className={clsx('truncate text-xs', q.late ? 'text-danger' : 'text-muted-foreground')}>
                  {q.late ? (
                    <>
                      <AlertTriangle className="mr-1 inline size-3" aria-hidden />
                      {q.late} overdue
                    </>
                  ) : (
                    (q.sla ?? 'No deadline')
                  )}
                </p>
              </div>
              <span className={clsx('text-xl font-bold tabular-nums', !q.count && 'text-muted-foreground')}>
                {q.count ?? '—'}
              </span>
              <ArrowRight
                className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-text"
                aria-hidden
              />
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Health({ label, value, warn }: { label: string; value: number | undefined; warn: number }) {
  const bad = value !== undefined && value > warn;
  return (
    <div className="rounded-control bg-surface-2 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={clsx('mt-1 text-xl font-bold tabular-nums', bad ? 'text-danger' : 'text-text')}>
        {value === undefined ? '—' : `${(value * 100).toFixed(1)}%`}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div
          className={clsx(
            'h-full origin-left animate-[grow_700ms_var(--pz-ease-enter)_both] rounded-full',
            bad ? 'bg-danger' : 'bg-protected',
          )}
          style={{ width: `${Math.min(100, (value ?? 0) * 100)}%` }}
        />
      </div>
    </div>
  );
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Store;
  label: string;
  value: number | string | undefined;
}) {
  return (
    <p className="flex items-center gap-3">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      <span className="flex-1 text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">
        {value === undefined ? '—' : typeof value === 'number' ? value.toLocaleString() : value}
      </span>
    </p>
  );
}
