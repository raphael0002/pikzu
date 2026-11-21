import { Suspense } from 'react';
import { OrdersList } from '@/components/orders/orders-list';
import { OrdersSkeleton } from '@/components/ui';

export const metadata = { title: 'Orders' };

export default function OrdersPage() {
  return (
    <Suspense fallback={<OrdersSkeleton />}>
      <OrdersList />
    </Suspense>
  );
}
