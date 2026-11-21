import { Suspense } from 'react';
import { OrderDetail } from '@/components/orders/order-detail';
import { DetailSkeleton } from '@/components/ui';

export const metadata = { title: 'Order' };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <OrderDetail id={id} />
    </Suspense>
  );
}
