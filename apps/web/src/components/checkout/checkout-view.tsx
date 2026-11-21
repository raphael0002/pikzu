'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { CheckCircle2, Lock, ShieldCheck, Tag, Truck, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { normalizePromo } from '@/lib/address';
import { useAppConfig } from '@/lib/config';
import { api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import { courierName } from '@/lib/order-states';
import { useMe } from '@/lib/hooks';
import type { CheckoutInstruction, ListingCard, OrderView, Quote } from '@/lib/types';
import { AddressBook, useAddresses } from '../address-book';
import { PaymentLogo } from '../payment-logo';
import { Price } from '../price';
import {
  Alert,
  Button,
  ButtonLink,
  Chip,
  EmptyState,
  FormSkeleton,
  Img,
  SignInPrompt,
  Skeleton,
} from '../ui';

type Method = 'esewa' | 'khalti' | 'cod';
const METHODS: { id: Method; label: string; note: string }[] = [
  { id: 'esewa', label: 'eSewa', note: 'Pay from your eSewa wallet' },
  { id: 'khalti', label: 'Khalti', note: 'Pay from your Khalti wallet' },
  { id: 'cod', label: 'Cash on delivery', note: 'Check the item at the door, then pay the courier' },
];

interface FullQuote extends Quote {
  discountPaisa?: number;
  promo?: { code: string; fundedBy: 'seller' | 'platform'; discountPaisa: number } | null;
  deliverTo?: { district: string; municipality: string };
  courierName?: string;
}

/**
 * Checkout (§6.9): item summary (offer checkout via ?offer=), address book, payment methods
 * (COD only when the quote allows it and the buyer is eligible), promo codes with public-code
 * chips, and a sticky summary with "Held by Pikzu until you confirm". Phones get a sticky Pay
 * bar. One idempotency key per screen so retries never create two orders.
 */
export function CheckoutView({ listingId }: { listingId: string }) {
  const offerId = useSearchParams().get('offer') ?? undefined;
  const me = useMe();
  // One key per distinct checkout (items, address, method, offer, promo): a retry of the same
  // tap can't create two orders, and changing a choice is a new request, not a "reused key".
  const idempotencyKeys = useRef(new Map<string, string>());
  const addresses = useAddresses();
  const [addressId, setAddressId] = useState<string>();
  const [method, setMethod] = useState<Method>('esewa');
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<string | undefined>();
  const cfg = useAppConfig();
  // Wallets the platform has switched on (COD is decided by the quote).
  const methods = METHODS.filter((m) => m.id === 'cod' || cfg.payments[m.id]);

  const listing = useQuery({
    queryKey: ['listing', listingId],
    queryFn: () => api<ListingCard>(`/listings/${listingId}`),
  });
  const selected = addressId ?? addresses.data?.find((a) => a.isDefault)?.id ?? addresses.data?.[0]?.id;
  const quote = useQuery({
    queryKey: ['quote', listingId, selected, offerId, promo],
    enabled: Boolean(selected && me.data),
    retry: false,
    queryFn: () =>
      api<FullQuote>('/orders/quote', {
        method: 'POST',
        json: { listingIds: [listingId], addressId: selected, offerId, promoCode: promo },
      }),
  });
  const promoError = promo && quote.isError ? errorMessage(quote.error) : null;
  const q = quote.data;
  const codOk = Boolean(q?.codAvailable && me.data?.buyer.codEligible);
  useEffect(() => {
    const wallet = methods.find((m) => m.id !== 'cod')?.id;
    if (method === 'cod' && q && !codOk && wallet) setMethod(wallet);
    else if (!methods.some((m) => m.id === method) && methods[0]) setMethod(methods[0].id);
  }, [method, q, codOk, methods]);

  const place = useMutation({
    mutationFn: async () => {
      const body = {
        listingIds: [listingId],
        addressId: selected,
        paymentMethod: method,
        offerId,
        promoCode: promo,
      };
      const signature = JSON.stringify(body);
      if (!idempotencyKeys.current.has(signature))
        idempotencyKeys.current.set(signature, crypto.randomUUID());
      const order = await api<OrderView>('/orders', {
        method: 'POST',
        headers: { 'idempotency-key': idempotencyKeys.current.get(signature)! },
        json: body,
      });
      if (method === 'cod') return { order };
      const instruction = await api<CheckoutInstruction>('/payments/initiate', {
        method: 'POST',
        json: { orderId: order.id, gateway: method },
      });
      return { order, instruction };
    },
    onSuccess: ({ order, instruction }) => {
      if (instruction) continueToWallet(instruction);
      else window.location.assign(`/orders/${order.id}?placed=1`);
    },
  });

  if (me.data === null)
    return (
      <SignInPrompt
        title="Sign in to buy"
        body="Your money stays protected until you confirm the item."
        next={`/checkout/${listingId}`}
      />
    );
  if (listing.isPending || addresses.isPending || me.isPending)
    return (
      <Shell>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <FormSkeleton fields={5} />
          <Skeleton className="h-80 rounded-card" />
        </div>
      </Shell>
    );
  if (listing.isError || !listing.data)
    return (
      <EmptyState
        title="This item isn't available"
        body="It may have sold. Explore similar finds."
        action={<ButtonLink href="/explore">Explore</ButtonLink>}
      />
    );
  const l = listing.data;
  // The buyer's own unpaid order holds it (left the wallet without paying): let them finish.
  if (l.status !== 'active' && !l.pendingOrderId && !offerId)
    return (
      <EmptyState
        title={l.status === 'sold' ? 'This item has sold' : 'This item is reserved'}
        body="Someone got there first."
        action={<ButtonLink href="/explore">Find similar</ButtonLink>}
      />
    );

  const blocked = !selected
    ? 'Add a delivery address'
    : !q
      ? quote.isPending || quote.isFetching
        ? 'Getting your total…'
        : 'Fix the issue above to continue'
      : null;
  const payLabel = method === 'cod' ? 'Place order' : 'Pay securely';
  const cta = blocked ?? `${payLabel} · ${formatNpr(q!.totalPaisa)}`;

  return (
    <Shell>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
        <div className="space-y-6">
          <Step n={1} title="Deliver to">
            <AddressBook selected={selected} onSelect={setAddressId} />
            {q?.deliverTo && (
              <p className="mt-3 flex items-center gap-2 text-body-s text-muted">
                <Truck size={16} aria-hidden /> {q.courierName ?? courierName(q.courier)} delivers to{' '}
                {q.deliverTo.municipality} in about {q.etaDays} {q.etaDays === 1 ? 'day' : 'days'}.
              </p>
            )}
          </Step>

          <Step n={2} title="Pay with">
            <div role="radiogroup" aria-label="Payment method" className="grid gap-2.5 sm:grid-cols-3">
              {methods.map((m) => {
                const disabled = m.id === 'cod' && !codOk;
                const on = method === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={disabled}
                    onClick={() => setMethod(m.id)}
                    className={clsx(
                      'press flex items-center gap-3 rounded-card border-2 bg-surface p-3.5 text-left disabled:opacity-50 sm:flex-col sm:items-start',
                      on
                        ? 'border-accent shadow-e2'
                        : 'border-transparent shadow-e1 hover:border-border-strong/50',
                    )}
                  >
                    <PaymentLogo method={m.id} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-title-s">
                        {m.label}
                        {on && <CheckCircle2 size={16} className="fill-accent text-ink" aria-hidden />}
                      </span>
                      <span className="block text-body-s text-muted">{m.note}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {q && !codOk && (
              <p className="mt-2 text-body-s text-muted">
                {!me.data?.buyer.codEligible
                  ? 'Cash on delivery is paused on your account. Pay by wallet; it unlocks again after completed orders.'
                  : 'Cash on delivery isn’t available for this order (shop, category, area or total).'}
              </p>
            )}
          </Step>

          {cfg.promos && (
            <Step n={3} title="Promo code">
              {offerId ? (
                <p className="text-body-m text-muted">
                  Promo codes can’t be combined with an accepted offer.
                </p>
              ) : promo && q?.promo ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-protected/10 px-4 py-3 text-protected">
                  <span className="flex items-center gap-2 text-title-s">
                    <Tag size={17} aria-hidden /> {q.promo.code} applied · −{formatNpr(q.promo.discountPaisa)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPromo(undefined);
                      setPromoInput('');
                    }}
                    className="press inline-flex items-center gap-1 text-title-s hover:underline"
                  >
                    <X size={15} aria-hidden /> Remove
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (promoInput.length >= 3) setPromo(promoInput);
                    }}
                  >
                    <input
                      value={promoInput}
                      onChange={(e) => setPromoInput(normalizePromo(e.target.value))}
                      placeholder="Enter code"
                      aria-label="Promo code"
                      aria-invalid={Boolean(promoError) || undefined}
                      className="h-12 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-3.5 text-body-l uppercase tracking-wide outline-none placeholder:normal-case placeholder:tracking-normal focus:border-secondary aria-invalid:border-danger"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={promoInput.length < 3}
                      loading={Boolean(promo) && quote.isFetching}
                    >
                      Apply
                    </Button>
                  </form>
                  {promoError && (
                    <p role="alert" className="text-body-s text-danger">
                      {promoError}
                    </p>
                  )}
                  {!!l.offers?.length && (
                    <div className="flex flex-wrap gap-2">
                      {l.offers.map((o) => (
                        <Chip
                          key={o.code}
                          icon={<Tag size={14} aria-hidden />}
                          onClick={() => {
                            setPromoInput(o.code);
                            setPromo(o.code);
                          }}
                        >
                          {o.code} · {o.label}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Step>
          )}
          {quote.isError && !promo && <Alert tone="error">{errorMessage(quote.error)}</Alert>}
        </div>

        <aside className="lg:sticky lg:top-[88px] lg:self-start">
          <section aria-label="Order summary" className="space-y-4 rounded-card bg-surface p-5 shadow-e1">
            <div className="flex gap-3">
              <span className="relative size-20 shrink-0 overflow-hidden rounded-photo bg-surface-2">
                <Img src={l.cover ?? l.media?.poster} alt="" fill sizes="80px" className="object-cover" />
              </span>
              <div className="min-w-0">
                <p className="line-clamp-2 text-title-s">{l.title}</p>
                <p className="text-body-s text-muted">@{l.seller.handle}</p>
                {offerId ? (
                  <p className="text-label text-protected">Accepted offer price</p>
                ) : (
                  <Price listing={l} size="sm" />
                )}
              </div>
            </div>
            {q ? (
              <dl className="space-y-2 border-t border-border pt-3 text-body-m">
                <Row label="Item" value={formatNpr(q.itemPaisa)} />
                <Row label="Pikzu Protection" value={formatNpr(q.protectionFeePaisa)} />
                <Row
                  label={`Delivery · ${q.courierName ?? courierName(q.courier)}, ~${q.etaDays} ${q.etaDays === 1 ? 'day' : 'days'}`}
                  value={formatNpr(q.deliveryFeePaisa)}
                />
                {q.promo && (
                  <Row
                    label={`Promo ${q.promo.code}`}
                    value={`−${formatNpr(q.promo.discountPaisa)}`}
                    tone="good"
                  />
                )}
                <div className="flex items-baseline justify-between border-t border-border pt-3">
                  <dt className="text-title-m">Total</dt>
                  <dd className="text-headline-s tabular-nums">{formatNpr(q.totalPaisa)}</dd>
                </div>
              </dl>
            ) : (
              <div className="space-y-2 border-t border-border pt-3">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-4 w-full" />
                ))}
              </div>
            )}
            <p className="flex items-start gap-2 rounded-2xl bg-protected/10 p-3 text-body-s text-protected">
              <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
              Held by Pikzu until you confirm the item.
            </p>
            {place.isError && <Alert tone="error">{errorMessage(place.error)}</Alert>}
            <Button
              size="lg"
              className="hidden w-full lg:inline-flex"
              disabled={Boolean(blocked)}
              loading={place.isPending}
              icon={<Lock size={17} aria-hidden />}
              onClick={() => place.mutate()}
            >
              {cta}
            </Button>
          </section>
        </aside>
      </div>

      {/* Phone sticky Pay bar. */}
      <div className="acrylic fixed inset-x-0 bottom-0 z-30 border-t border-border px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 lg:hidden">
        <Button
          size="lg"
          className="w-full"
          disabled={Boolean(blocked)}
          loading={place.isPending}
          icon={<Lock size={17} aria-hidden />}
          onClick={() => place.mutate()}
        >
          {cta}
        </Button>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-32 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
      <header className="flex animate-rise-in items-center justify-between gap-3">
        <h1 className="text-headline-l">Checkout</h1>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-protected/12 px-3 py-1 text-label text-protected">
          <ShieldCheck size={15} aria-hidden /> Buyer Protection
        </span>
      </header>
      {children}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`step-${n}`}
      className="animate-rise-in space-y-3"
      style={{ animationDelay: `${n * 50}ms` }}
    >
      <h2 id={`step-${n}`} className="flex items-center gap-2.5 text-title-l">
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-label text-bg">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'good' }) {
  return (
    <div className={clsx('flex justify-between gap-3', tone === 'good' ? 'text-protected' : 'text-muted')}>
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
