import { Suspense } from 'react';
import { CheckoutView } from '@/components/checkout/checkout-view';
import { FormSkeleton } from '@/components/ui';

export const metadata = { title: 'Checkout' };

export default async function CheckoutPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <FormSkeleton />
        </div>
      }
    >
      <CheckoutView listingId={listingId} />
    </Suspense>
  );
}
