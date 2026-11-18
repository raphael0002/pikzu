'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useRef, useState, type FormEvent } from 'react';
import posthog from 'posthog-js';
import { PriceBreakdown, ProtectedChip } from '@/components/trust';
import { Alert, Button, Card, Field, Page } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import type { Address, CheckoutInstruction, ListingCard, OrderView, Quote } from '@/lib/types';

type Method = 'esewa' | 'khalti' | 'connectips' | 'cod';
const METHODS: { id: Method; label: string; note: string }[] = [
  { id: 'esewa', label: 'eSewa', note: 'Wallet' },
  { id: 'khalti', label: 'Khalti by IME', note: 'Wallet' },
  // ConnectIPS is switched off for now (no merchant credentials); the API refuses it too.
  { id: 'cod', label: 'Check then pay', note: 'Inspect at the door, then pay the courier' },
];

function AddressForm({ onSaved }: { onSaved: (a: Address) => void }) {
  const [error, setError] = useState<string>();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    try {
      onSaved(
        await api<Address>('/addresses', {
          method: 'POST',
          json: {
            recipientName: f.get('recipientName'),
            phone: f.get('phone'),
            province: Number(f.get('province')),
            district: f.get('district'),
            municipality: f.get('municipality'),
            ward: Number(f.get('ward')),
            tole: f.get('tole'),
            landmark: f.get('landmark'),
          },
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {error && (
        <div className="sm:col-span-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <Field label="Recipient name" name="recipientName" required autoComplete="name" />
      <Field
        label="Mobile number"
        name="phone"
        required
        inputMode="tel"
        placeholder="98XXXXXXXX"
        autoComplete="tel"
      />
      <Field label="Province (1–7)" name="province" type="number" min={1} max={7} required defaultValue={3} />
      <Field label="District" name="district" required defaultValue="Kathmandu" />
      <Field label="Municipality" name="municipality" required placeholder="Kathmandu Metropolitan City" />
      <Field label="Ward" name="ward" type="number" min={1} max={35} required />
      <Field label="Tole / street" name="tole" required />
      {/* Nepali addresses rely on landmarks, so this one is required. */}
      <Field
        label="Near (landmark)"
        name="landmark"
        required
        placeholder="e.g. Near Bhat-Bhateni Supermarket"
      />
      <Button type="submit" className="sm:col-span-2">
        Save address
      </Button>
    </form>
  );
}

function Checkout({ listingId }: { listingId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const offerId = useSearchParams().get('offer') ?? undefined;
  // One key per checkout screen: retries and double taps never create two orders.
  const idempotencyKey = useRef(crypto.randomUUID());
  const [addressId, setAddressId] = useState<string>();
  const [method, setMethod] = useState<Method>('esewa');

  const listing = useQuery({
    queryKey: ['listing', listingId],
    queryFn: () => api<ListingCard>(`/listings/${listingId}`),
  });
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/addresses') });
  const selected = addressId ?? addresses.data?.[0]?.id;
  const quote = useQuery({
    queryKey: ['quote', listingId, selected, offerId],
    enabled: Boolean(selected),
    queryFn: () =>
      api<Quote>('/orders/quote', {
        method: 'POST',
        json: { listingIds: [listingId], addressId: selected, offerId },
      }),
  });

  const place = useMutation({
    mutationFn: async () => {
      const order = await api<OrderView>('/orders', {
        method: 'POST',
        headers: { 'idempotency-key': idempotencyKey.current },
        json: { listingIds: [listingId], addressId: selected, paymentMethod: method, offerId },
      });
      if (method === 'cod') return { order };
      const instruction = await api<CheckoutInstruction>('/payments/initiate', {
        method: 'POST',
        json: { orderId: order.id, gateway: method },
      });
      return { order, instruction };
    },
    onSuccess: ({ order, instruction }) => {
      posthog.capture('checkout_started', { payment_method: method, has_offer: Boolean(offerId) });
      if (instruction) continueToWallet(instruction);
      else router.push(`/orders/${order.id}`);
    },
  });

  if (listing.isPending || addresses.isPending) {
    return (
      <Page title="Checkout">
        <p className="text-muted">Loading…</p>
      </Page>
    );
  }
  if (listing.isError) {
    return (
      <Page title="Checkout">
        <Alert tone="error">This item is not available.</Alert>
      </Page>
    );
  }

  return (
    <Page title="Checkout">
      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{listing.data.title}</p>
          <p className="text-sm text-muted">@{listing.data.seller.handle}</p>
        </div>
        <ProtectedChip />
      </Card>

      <section className="space-y-3">
        <h2 className="font-semibold">Deliver to</h2>
        {addresses.data?.map((a) => (
          <label key={a.id} className="flex cursor-pointer gap-3 rounded-card bg-surface p-3">
            <input
              type="radio"
              name="address"
              checked={selected === a.id}
              onChange={() => setAddressId(a.id)}
            />
            <span className="text-sm">
              <strong>{a.recipientName}</strong> · {a.phone}
              <br />
              {a.tole}, near {a.landmark}, {a.municipality}-{a.ward}, {a.district}
            </span>
          </label>
        ))}
        {addresses.data?.length === 0 && (
          <AddressForm
            onSaved={(a) => {
              void queryClient.invalidateQueries({ queryKey: ['addresses'] });
              setAddressId(a.id);
            }}
          />
        )}
      </section>

      {quote.data && (
        <>
          <Card>
            <PriceBreakdown
              itemPaisa={quote.data.itemPaisa}
              protectionFeePaisa={quote.data.protectionFeePaisa}
              deliveryPaisa={quote.data.deliveryFeePaisa}
              deliveryLabel={`Delivery (${quote.data.courier}, ~${quote.data.etaDays} day${quote.data.etaDays > 1 ? 's' : ''})`}
            />
            <p className="mt-3 text-xs text-muted">This is the final price. Nothing is added later.</p>
          </Card>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">Pay with</legend>
            {METHODS.filter((m) => m.id !== 'cod' || quote.data.codAvailable).map((m) => (
              <label
                key={m.id}
                className="tap flex cursor-pointer items-center gap-3 rounded-card bg-surface px-3"
              >
                <input
                  type="radio"
                  name="method"
                  checked={method === m.id}
                  onChange={() => setMethod(m.id)}
                />
                <span>
                  <span className="font-medium">{m.label}</span>{' '}
                  <span className="text-sm text-muted">· {m.note}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {place.isError && <Alert tone="error">{errorMessage(place.error)}</Alert>}
          <Button className="w-full" disabled={place.isPending} onClick={() => place.mutate()}>
            {place.isPending ? 'Placing order…' : `Pay ${formatNpr(quote.data.totalPaisa)}`}
          </Button>
          <p className="text-xs text-muted">
            Your money is held until you confirm the item matches the clip, or the claim window ends.
          </p>
        </>
      )}
      {quote.isError && <Alert tone="error">{errorMessage(quote.error)}</Alert>}
    </Page>
  );
}

export default function CheckoutPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = use(params);
  return (
    <Suspense>
      <Checkout listingId={listingId} />
    </Suspense>
  );
}
