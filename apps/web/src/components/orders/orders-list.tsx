'use client';

import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Banknote, CheckCircle2, PackageOpen, ShoppingBag, Truck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { isOpenOrder, stateLabel, stateTone } from '@/lib/order-states';
import {
  ButtonLink,
  EmptyState,
  ErrorState,
  Img,
  ListRowsSkeleton,
  SegmentedTabs,
  SignInPrompt,
  StatCard,
} from '../ui';
import { MiniTracker } from './tracker';

interface OrderSummary {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  totalPaisa: number;
  itemPaisa: number;
  itemCount: number;
  title: string;
  counterpart: string;
  poster: string | null;
  releaseAt: string | null;
  createdAt: string;
}

const TONE_DOT = {
  good: 'bg-protected',
  progress: 'bg-progress',
  danger: 'bg-danger',
  muted: 'bg-muted',
} as const;

/** Orders (§6.10): Buying | Selling, stat cards, cards with a 5-pill tracker. */
export function OrdersList() {
  const router = useRouter();
  const pathname = usePathname();
  const role = useSearchParams().get('role') === 'seller' ? 'seller' : 'buyer';
  const me = useMe();
  const orders = useQuery({
    queryKey: ['orders', role],
    queryFn: () => api<OrderSummary[]>(`/orders?role=${role}`),
    enabled: Boolean(me.data),
  });
  // Wallet checkouts left unpaid: not orders yet, so not counted; offered as "Finish paying".
  const unpaid = useQuery({
    queryKey: ['orders', 'unpaid'],
    queryFn: () => api<OrderSummary[]>('/orders/unpaid'),
    enabled: Boolean(me.data) && role === 'buyer',
  });

  if (me.data === null)
    return (
      <SignInPrompt
        icon={ShoppingBag}
        title="Sign in to see your orders"
        body="Track deliveries and confirm items here."
        next="/orders"
      />
    );

  const list = orders.data ?? [];
  const open = list.filter((o) => isOpenOrder(o.state));
  const done = list.filter((o) => o.state === 'RELEASED');
  const toShip = list.filter(
    (o) => o.state === 'PAID_HELD' || (o.state === 'CREATED' && o.paymentMethod === 'cod'),
  );
  const earned = done.reduce((s, o) => s + o.itemPaisa, 0);

  return (
    <div className="w-full space-y-6 px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pt-8">
      <header className="flex animate-rise-in flex-wrap items-end justify-between gap-3">
        <h1 className="text-headline-l">Orders</h1>
        {me.data?.seller && (
          <SegmentedTabs<'buyer' | 'seller'>
            label="Order side"
            value={role}
            onChange={(r) =>
              router.replace(r === 'seller' ? `${pathname}?role=seller` : pathname, { scroll: false })
            }
            items={[
              { value: 'buyer', label: 'Buying' },
              {
                value: 'seller',
                label: 'Selling',
                count: toShip.length && role === 'seller' ? toShip.length : undefined,
              },
            ]}
          />
        )}
      </header>

      <div className="stagger grid grid-cols-2 gap-3">
        {role === 'buyer' ? (
          <>
            <StatCard
              label="In progress"
              value={open.length}
              icon={Truck}
              tone="progress"
              caption="Money held until you confirm"
            />
            <StatCard label="Completed" value={done.length} icon={CheckCircle2} tone="protected" />
          </>
        ) : (
          <>
            <StatCard
              label="To ship"
              value={toShip.length}
              icon={PackageOpen}
              tone="accent"
              caption="Book a pickup for each"
            />
            <StatCard
              label="Earned"
              value={formatNpr(earned)}
              icon={Wallet}
              tone="protected"
              caption="From completed orders"
            />
          </>
        )}
      </div>

      {role === 'buyer' && !!unpaid.data?.length && (
        <section aria-labelledby="unpaid" className="space-y-2 rounded-card bg-progress/10 p-4">
          <h2 id="unpaid" className="flex items-center gap-2 text-title-m">
            <Wallet size={18} className="text-progress" aria-hidden /> Finish paying
          </h2>
          <p className="text-body-s text-muted">
            These items are held for you for 30 minutes. Pay to send the order to the seller.
          </p>
          <ul className="space-y-2">
            {unpaid.data.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/orders/${o.id}`}
                  className="press flex items-center gap-3 rounded-2xl bg-surface p-2.5 shadow-e1"
                >
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-surface-2">
                    <Img src={o.poster} alt="" fill sizes="48px" className="object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-title-s">{o.title}</span>
                    <span className="block text-body-s text-muted tabular-nums">
                      {formatNpr(o.totalPaisa)}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-title-s text-accent-ink">
                    Pay now
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {orders.isPending || me.isPending ? (
        <ListRowsSkeleton rows={5} />
      ) : orders.isError ? (
        <ErrorState onRetry={() => void orders.refetch()} />
      ) : !list.length ? (
        <EmptyState
          compact
          icon={ShoppingBag}
          title={role === 'buyer' ? 'No orders yet' : 'No sales yet'}
          body={
            role === 'buyer'
              ? 'Everything you buy shows up here with live tracking.'
              : 'Orders for your items show up here.'
          }
          action={
            role === 'buyer' ? (
              <ButtonLink href="/explore">Start exploring</ButtonLink>
            ) : (
              <ButtonLink href="/sell">Sell an item</ButtonLink>
            )
          }
        />
      ) : (
        <ul className="stagger grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">
          {list.map((o, i) => {
            const tone = stateTone(o.state);
            return (
              <li key={o.id} style={{ ['--i' as string]: i }}>
                <Link
                  href={`/orders/${o.id}`}
                  className="press lift flex gap-4 rounded-card bg-surface p-3.5 shadow-e1 sm:p-4"
                >
                  <span className="relative size-20 shrink-0 overflow-hidden rounded-photo bg-surface-2 sm:size-24">
                    <Img src={o.poster} alt="" fill sizes="96px" className="object-cover" />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-title-m">
                          {o.title}
                          {o.itemCount > 1 && <span className="text-muted"> + {o.itemCount - 1} more</span>}
                        </span>
                        <span className="block truncate text-body-s text-muted">
                          #{o.number} · {o.counterpart}
                        </span>
                      </span>
                      <span className="shrink-0 text-title-m tabular-nums">{formatNpr(o.totalPaisa)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-body-s">
                        <span className={clsx('size-2 rounded-full', TONE_DOT[tone])} aria-hidden />
                        {stateLabel(o.state, o.paymentMethod)}
                      </span>
                      {o.paymentMethod === 'cod' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-label">
                          <Banknote size={12} aria-hidden /> Cash on delivery
                        </span>
                      )}
                    </span>
                    {!['CANCELLED', 'REFUNDED'].includes(o.state) && (
                      <MiniTracker state={o.state} paymentMethod={o.paymentMethod} />
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
