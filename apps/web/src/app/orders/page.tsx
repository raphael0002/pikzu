'use client';

import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Page } from '@/components/ui';
import { api } from '@/lib/api';
import { stateLabel } from '@/lib/order-states';

interface OrderSummary {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  totalPaisa: number;
  title: string;
  itemCount: number;
}

export default function OrdersPage() {
  const orders = useQuery({ queryKey: ['orders'], queryFn: () => api<OrderSummary[]>('/orders') });
  return (
    <Page title="My orders">
      {orders.data?.length === 0 && <p className="text-muted">No orders yet.</p>}
      <ul className="space-y-2">
        {orders.data?.map((o) => (
          <li key={o.id}>
            <Link
              href={`/orders/${o.id}`}
              className="flex items-center justify-between rounded-card bg-surface p-4"
            >
              <span>
                <span className="block font-medium">
                  {o.title}
                  {o.itemCount > 1 ? ` +${o.itemCount - 1}` : ''}
                </span>
                <span className="text-sm text-muted">
                  {o.number} · {stateLabel(o.state, o.paymentMethod)}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{formatNpr(o.totalPaisa)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
