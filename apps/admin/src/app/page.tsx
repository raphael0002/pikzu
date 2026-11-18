'use client';

import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';
import { Card } from '@/components/ui';
import { useOverview } from '@/lib/hooks';

const SLA: Record<string, string> = {
  moderation: 'review within 2 hours',
  disputes: 'decide within 15 days',
  refunds: 'refund within 7 days',
  grievances: 'respond within 15 days',
};

export default function OverviewPage() {
  const { data } = useOverview();
  if (!data) return <p className="text-muted">Loading…</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Overview</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-muted">Orders today (Nepal time)</p>
          <p className="text-2xl font-bold">{data.today.orders}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">GMV today</p>
          <p className="text-2xl font-bold tabular-nums">{formatNpr(data.today.gmvPaisa)}</p>
        </Card>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['GMV, last 30 days', formatNpr(data.totals.gmv30dPaisa)],
          ['Orders, last 30 days', data.totals.orders30d],
          ['Users', data.totals.users],
          ['Sellers', data.totals.sellers],
          ['Live listings', data.totals.liveListings],
          ['Unique views', data.totals.views],
          ['Ads running', data.totals.activeAds],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <p className="text-sm text-muted">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>
      <h2 className="text-lg font-semibold">Queues</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(data.queues).map(([name, count]) => {
          const late = (data.overdue as Record<string, number>)[name] ?? 0;
          return (
            <Card key={name} className={clsx(late > 0 && 'ring-1 ring-danger')}>
              <p className="text-sm capitalize text-muted">{name}</p>
              <p className="text-2xl font-bold">{count}</p>
              {SLA[name] && (
                <p className={clsx('text-xs', late ? 'text-danger' : 'text-muted')}>
                  {late ? `${late} past SLA — ` : ''}
                  {SLA[name]}
                </p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
