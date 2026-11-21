import { Suspense } from 'react';
import { PromotionsView } from '@/components/seller/promotions-view';
import { PageSkeleton } from '@/components/ui';

export const metadata = { title: 'Promotions' };

export default function PromotionsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PromotionsView />
    </Suspense>
  );
}
