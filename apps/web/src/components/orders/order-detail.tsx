'use client';

import { canTransition, formatNpr, type OrderState, type PaymentMethod } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CircleHelp,
  FileText,
  MapPin,
  MessageCircle,
  PackageCheck,
  ShieldCheck,
  Timer,
  Truck,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import { useMe, useStartChat } from '@/lib/hooks';
import { askPushAfter } from '@/lib/push';
import {
  PICKUP_WEIGHTS,
  courierName,
  paymentName,
  stateLabel,
  stateTone,
  timeLeft,
} from '@/lib/order-states';
import { useNow } from '../price';
import type { CheckoutInstruction, OrderView } from '@/lib/types';
import { PaymentLogo } from '../payment-logo';
import {
  Alert,
  Button,
  ButtonLink,
  Chip,
  Confirm,
  DetailSkeleton,
  ErrorState,
  Sheet,
  TextArea,
  useToast,
} from '../ui';
import { OrderTracker } from './tracker';

type Order = OrderView & {
  buyer?: { name: string };
  courier?: string | null;
  courierName?: string | null;
  trackingUrl?: string | null;
  /** The seller marked it packed for a courier Pikzu books by hand. */
  pickupRequestedAt?: string | null;
  shipment?: { trackingRef?: string | null; courierRef?: string | null; status?: string | null } | null;
  shippingAddress?: Record<string, string | number>;
  cancelReason?: string | null;
};

const TONE = {
  good: 'bg-protected/12 text-protected',
  progress: 'bg-progress/12 text-progress',
  danger: 'bg-danger/12 text-danger',
  muted: 'bg-surface-2 text-muted',
} as const;

const EVENT_LABEL: Record<string, string> = {
  PAID_HELD: 'Payment received and held by Pikzu',
  READY_FOR_PICKUP: 'Packed and pickup booked',
  IN_TRANSIT: 'Picked up by the courier',
  DELIVERED: 'Delivered',
  RELEASED: 'Payment released to the seller',
  DISPUTED: 'Claim opened',
  REFUNDED: 'Refunded',
  CANCELLED: 'Cancelled',
  CREATED: 'Order placed',
  PAYMENT_PENDING: 'Waiting for payment',
};

/** Order detail (§6.10): status hero + tracker, delivered actions, seller pickup, breakdown, history. */
export function OrderDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const placed = useSearchParams().get('placed') === '1';
  useEffect(() => {
    if (placed) askPushAfter('order');
  }, [placed]);
  const order = useQuery({
    queryKey: ['order', id],
    queryFn: () => api<Order>(`/orders/${id}`),
    refetchInterval: (q) => (q.state.data?.state === 'PAYMENT_PENDING' ? 4000 : false),
  });
  const chat = useStartChat();
  const [release, setRelease] = useState(false);
  const [claim, setClaim] = useState(false);
  const [pickup, setPickup] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['order', id] });

  const [cancelOpen, setCancelOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: (reason: string) => api(`/orders/${id}/cancel`, { method: 'POST', json: { reason } }),
    onSuccess: () => {
      setCancelOpen(false);
      toast({ message: 'Order cancelled', tone: 'success' });
      void refresh();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const confirm = useMutation({
    mutationFn: () => api(`/orders/${id}/confirm-receipt`, { method: 'POST' }),
    onSuccess: () => {
      setRelease(false);
      toast({ message: 'Payment released. Thanks for confirming!', tone: 'success' });
      void refresh();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const pay = useMutation({
    mutationFn: (gateway: string) =>
      api<CheckoutInstruction>('/payments/initiate', { method: 'POST', json: { orderId: id, gateway } }),
    onSuccess: continueToWallet,
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  if (order.isPending) return <DetailSkeleton />;
  if (order.isError)
    return (
      <Wrap>
        <ErrorState onRetry={() => void order.refetch()} />
      </Wrap>
    );
  const o = order.data;
  const isSeller = me.data?.seller?.id === o.seller.id;
  const tone = stateTone(o.state);
  const left = o.state === 'DELIVERED' ? timeLeft(o.releaseAt) : null;
  const awaitingPay = (o.state === 'CREATED' || o.state === 'PAYMENT_PENDING') && o.paymentMethod !== 'cod';
  // What the order state machine allows this person to do now.
  const canCancel = canTransition(
    { state: o.state as OrderState, paymentMethod: o.paymentMethod as PaymentMethod },
    isSeller ? 'SELLER_CANCEL' : 'BUYER_CANCEL',
  );
  const canBook =
    isSeller && (o.state === 'PAID_HELD' || (o.state === 'CREATED' && o.paymentMethod === 'cod'));
  const carrier = o.courierName ?? (o.courier ? courierName(o.courier) : 'the courier');

  return (
    <Wrap>
      <Link
        href={isSeller ? '/orders?role=seller' : '/orders'}
        className="press inline-flex h-10 items-center gap-1.5 rounded-full pr-3 text-title-s text-muted hover:text-text"
      >
        <ArrowLeft size={18} aria-hidden /> All orders
      </Link>
      {placed && o.state !== 'CREATED' && (
        <Alert tone="success">Order placed. The seller has been asked to pack your item.</Alert>
      )}

      {/* Status hero. */}
      <section className="animate-rise-in space-y-5 overflow-hidden rounded-card bg-surface p-5 shadow-e1 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <span
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label',
                TONE[tone],
              )}
            >
              {tone === 'good' ? (
                <ShieldCheck size={14} aria-hidden />
              ) : tone === 'danger' ? (
                <AlertTriangle size={14} aria-hidden />
              ) : (
                <Truck size={14} aria-hidden />
              )}
              {stateLabel(o.state, o.paymentMethod)}
            </span>
            <h1 className="text-headline-m">
              {o.items[0]?.title}
              {o.items.length > 1 && <span className="text-muted"> + {o.items.length - 1} more</span>}
            </h1>
            <p className="text-body-m text-muted">
              Order #{o.number} · {isSeller ? `for ${o.buyer?.name ?? 'buyer'}` : `from @${o.seller.handle}`}
            </p>
          </div>
          <p className="text-headline-s tabular-nums">{formatNpr(o.totalPaisa)}</p>
        </div>
        {o.state !== 'CANCELLED' && o.state !== 'REFUNDED' && (
          <OrderTracker state={o.state} paymentMethod={o.paymentMethod} />
        )}
        {o.cancelReason && <p className="text-body-m text-muted">Reason: {o.cancelReason}</p>}
        {canCancel && (
          <div className="flex justify-end">
            <Button variant="ghost" className="!text-danger" onClick={() => setCancelOpen(true)}>
              Cancel order
            </Button>
          </div>
        )}

        {awaitingPay && !isSeller && (
          <div className="space-y-2 rounded-2xl bg-surface-2 p-4">
            <p className="text-title-s">Finish paying to send this order to the seller</p>
            <div className="flex flex-wrap gap-2">
              {['esewa', 'khalti'].map((g) => (
                <Button
                  key={g}
                  variant="tonal"
                  loading={pay.isPending && pay.variables === g}
                  onClick={() => pay.mutate(g)}
                  icon={<PaymentLogo method={g} size={24} />}
                >
                  Pay with {paymentName(g)}
                </Button>
              ))}
            </div>
          </div>
        )}

        {o.state === 'DELIVERED' && !isSeller && (
          <div className="space-y-3 rounded-2xl bg-accent/15 p-4">
            {left && (
              <p className="flex items-center gap-2 text-title-m">
                <Timer size={18} aria-hidden /> <Countdown until={o.releaseAt} /> to check your item
              </p>
            )}
            <p className="text-body-m text-muted">
              If it matches the video, release the payment. If not, record the unboxing and open a claim
              before the timer ends; your money stays held.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="flex-1"
                icon={<CheckCircle2 size={18} aria-hidden />}
                onClick={() => setRelease(true)}
              >
                Item is as shown — release payment
              </Button>
              <Button
                variant="danger"
                className="flex-1"
                icon={<AlertTriangle size={18} aria-hidden />}
                onClick={() => setClaim(true)}
              >
                Something’s wrong
              </Button>
            </div>
          </div>
        )}

        {canBook && o.pickupRequestedAt ? (
          <div className="flex items-start gap-3 rounded-2xl bg-progress/12 p-4">
            <PackageCheck size={22} className="mt-0.5 shrink-0 text-progress" aria-hidden />
            <div>
              <p className="text-title-m">Packed · pickup being arranged</p>
              <p className="text-body-s text-muted">
                Pikzu is booking {carrier} for this delivery and will confirm the pickup time. Keep the item
                packed and your phone handy.
              </p>
            </div>
          </div>
        ) : (
          canBook && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent/15 p-4">
              <div>
                <p className="text-title-m">Pack it and book a pickup</p>
                <p className="text-body-s text-muted">The courier collects from your pickup area.</p>
              </div>
              <Button icon={<PackageCheck size={18} aria-hidden />} onClick={() => setPickup(true)}>
                Book pickup
              </Button>
            </div>
          )
        )}

        {o.dispute && (
          <Alert tone="warning">
            Claim {o.dispute.status.replace(/_/g, ' ').toLowerCase()}. Support replies within 48 hours.
          </Alert>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Payment breakdown. */}
        <section className="space-y-3 rounded-card bg-surface p-5 shadow-e1">
          <h2 className="text-title-l">Payment</h2>
          <div className="flex items-center gap-3">
            <PaymentLogo method={o.paymentMethod} size={36} />
            <span className="text-title-s">{paymentName(o.paymentMethod)}</span>
            {o.paymentMethod === 'cod' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-label">
                <Banknote size={12} aria-hidden /> Pay the courier
              </span>
            )}
          </div>
          <dl className="space-y-2 text-body-m">
            {o.items.map((it) => (
              <div key={it.listingId} className="flex justify-between gap-3 text-muted">
                <dt className="truncate">{it.title}</dt>
                <dd className="tabular-nums">{formatNpr(it.pricePaisa)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 text-muted">
              <dt>Pikzu Protection</dt>
              <dd className="tabular-nums">{formatNpr(o.protectionFeePaisa)}</dd>
            </div>
            <div className="flex justify-between gap-3 text-muted">
              <dt>Delivery{o.courier ? ` · ${carrier}` : ''}</dt>
              <dd className="tabular-nums">{formatNpr(o.deliveryFeePaisa)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-border pt-2 text-title-m">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatNpr(o.totalPaisa)}</dd>
            </div>
          </dl>
          <p className="flex items-start gap-2 text-body-s text-protected">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
            {awaitingPay
              ? 'Once paid, Pikzu holds the money until you confirm the item.'
              : 'Held by Pikzu until the buyer confirms the item.'}
          </p>
        </section>

        {/* Delivery + actions. */}
        <section className="space-y-4 rounded-card bg-surface p-5 shadow-e1">
          <h2 className="text-title-l">Delivery</h2>
          {o.shippingAddress && (
            <p className="flex items-start gap-2 text-body-m">
              <MapPin size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
              <span>
                {[
                  o.shippingAddress.recipientName,
                  o.shippingAddress.tole,
                  o.shippingAddress.municipality,
                  o.shippingAddress.district,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </p>
          )}
          {o.courier && (
            <p className="flex items-center gap-2 text-body-m">
              <Truck size={18} className="shrink-0 text-muted" aria-hidden />
              {carrier}
              {(o.shipment?.trackingRef ?? o.shipment?.courierRef) &&
                (o.trackingUrl ? (
                  <a
                    href={o.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-secondary underline-offset-4 hover:underline"
                  >
                    · track {o.shipment?.trackingRef ?? o.shipment?.courierRef}
                  </a>
                ) : (
                  <span className="text-muted">
                    · tracking {o.shipment?.trackingRef ?? o.shipment?.courierRef}
                  </span>
                ))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!isSeller && o.items[0] && (
              <Button
                variant="tonal"
                icon={<MessageCircle size={17} aria-hidden />}
                loading={chat.isPending}
                onClick={() => chat.mutate(o.items[0]!.listingId)}
              >
                Chat with seller
              </Button>
            )}
            {isSeller && (
              <ButtonLink href="/inbox" variant="tonal" icon={<MessageCircle size={17} aria-hidden />}>
                Messages
              </ButtonLink>
            )}
            <ButtonLink
              href={`/v1/orders/${id}/invoice.html`}
              target="_blank"
              rel="noopener"
              variant="tonal"
              icon={<FileText size={17} aria-hidden />}
            >
              Invoice
            </ButtonLink>
            <ButtonLink href="/help" variant="ghost" icon={<CircleHelp size={17} aria-hidden />}>
              Get help
            </ButtonLink>
          </div>
        </section>
      </div>

      {/* History. */}
      {!!o.timeline?.length && (
        <section className="rounded-card bg-surface p-5 shadow-e1">
          <h2 className="mb-4 text-title-l">History</h2>
          <ol className="relative space-y-4 border-l-2 border-border pl-5">
            {[...o.timeline].reverse().map((e, i) => (
              <li key={`${e.at}-${i}`} className="relative">
                <span
                  className={clsx(
                    'absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-surface',
                    i === 0 ? 'bg-accent' : 'bg-border-strong',
                  )}
                />
                <p className="text-title-s">{EVENT_LABEL[e.to] ?? e.event.replace(/_/g, ' ')}</p>
                <p className="text-body-s text-muted">
                  {new Date(e.at).toLocaleString('en-GB', {
                    timeZone: 'Asia/Kathmandu',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Confirm
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancel.mutate(isSeller ? 'Cancelled by the seller' : 'Cancelled by the buyer')}
        loading={cancel.isPending}
        danger
        title="Cancel this order?"
        body={
          isSeller
            ? o.paymentMethod === 'cod'
              ? 'The buyer is told and the item goes back on sale.'
              : 'The buyer gets a full refund and the item goes back on sale.'
            : 'The item goes back on sale. If you paid, you get a full refund.'
        }
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
      />
      <Confirm
        open={release}
        onClose={() => setRelease(false)}
        onConfirm={() => confirm.mutate()}
        loading={confirm.isPending}
        title="Release the payment?"
        body="Only do this if the item matches the video. After release, the seller is paid and claims close."
        confirmLabel="Release payment"
      />
      <ClaimSheet
        open={claim}
        onClose={() => setClaim(false)}
        orderId={id}
        onDone={() => {
          setClaim(false);
          void refresh();
        }}
      />
      <PickupSheet
        open={pickup}
        onClose={() => setPickup(false)}
        orderId={id}
        carrier={carrier}
        onDone={() => {
          setPickup(false);
          void refresh();
        }}
      />
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pb-12 pt-4 sm:px-6 lg:pt-6">{children}</div>;
}

function Countdown({ until }: { until: string | null }) {
  useNow(true, 30_000);
  return <span className="tabular-nums">{timeLeft(until) ?? '0h 00m'}</span>;
}

/** Reads a video's duration in the browser before uploading. */
function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration);
    };
    v.onerror = () => reject(new Error('That file is not a video we can read'));
    v.src = URL.createObjectURL(file);
  });
}

function ClaimSheet({
  open,
  onClose,
  orderId,
  onDone,
}: {
  open: boolean;
  onClose(): void;
  orderId: string;
  onDone(): void;
}) {
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState<string>();
  const [description, setDescription] = useState('');
  const submit = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Add your uncut unboxing video');
      const contentType = file.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
      const session = await api<{ assetId: string; uploadUrl: string; headers: Record<string, string> }>(
        '/media/uploads',
        {
          method: 'POST',
          json: { kind: 'dispute_clip', contentType },
        },
      );
      const put = await fetch(session.uploadUrl, { method: 'PUT', headers: session.headers, body: file });
      if (!put.ok) throw new Error('Upload failed. Check your connection and try again.');
      await api(`/media/uploads/${session.assetId}/complete`, { method: 'POST' });
      await api(`/orders/${orderId}/dispute`, {
        method: 'POST',
        json: { description, evidenceMediaIds: [session.assetId] },
      });
    },
    onSuccess: onDone,
  });
  const pick = async (f?: File) => {
    setFileError(undefined);
    setFile(undefined);
    if (!f) return;
    try {
      const s = await videoSeconds(f);
      if (s < 5 || s > 300) return setFileError('The unboxing video must be 5 seconds to 5 minutes, uncut.');
      setFile(f);
    } catch (e) {
      setFileError(errorMessage(e));
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Open a claim"
      description="Upload your uncut unboxing video and tell us what’s different. Support replies within 48 hours."
      footer={
        <Button
          variant="danger"
          className="w-full !bg-danger !text-ink"
          disabled={!file || description.trim().length < 10}
          loading={submit.isPending}
          onClick={() => submit.mutate()}
        >
          {submit.isPending ? 'Uploading…' : 'Open claim'}
        </Button>
      }
    >
      <div className="space-y-4">
        <label className="press flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-border-strong/70 p-6 text-center hover:bg-surface-2">
          <Upload size={24} className="text-muted" aria-hidden />
          <span className="text-title-s">{file ? file.name : 'Choose the unboxing video'}</span>
          <span className="text-body-s text-muted">MP4 or MOV, 5 seconds to 5 minutes</span>
          <input
            type="file"
            accept="video/mp4,video/quicktime"
            className="sr-only"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
        {fileError && (
          <p role="alert" className="text-body-s text-danger">
            {fileError}
          </p>
        )}
        <TextArea
          label="What’s different from the video?"
          value={description}
          maxLength={1000}
          trailing={`${description.trim().length}/10+`}
          onChange={(e) => setDescription(e.target.value)}
          hint="At least 10 characters."
        />
        {submit.isError && <Alert tone="error">{errorMessage(submit.error)}</Alert>}
      </div>
    </Sheet>
  );
}

function PickupSheet({
  open,
  onClose,
  orderId,
  carrier,
  onDone,
}: {
  open: boolean;
  onClose(): void;
  orderId: string;
  carrier: string;
  onDone(): void;
}) {
  const toast = useToast();
  const [weight, setWeight] = useState<number>(0.5);
  const book = useMutation({
    mutationFn: () =>
      api<{ status?: string }>(`/orders/${orderId}/ship`, { method: 'POST', json: { weightKg: weight } }),
    onSuccess: (r) => {
      toast({
        message:
          r?.status === 'awaiting_booking'
            ? `Thanks! Pikzu is booking ${carrier} and will confirm the pickup time.`
            : `Pickup booked. ${carrier} will collect it.`,
        tone: 'success',
      });
      onDone();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Book pickup"
      description="Pack the item securely. Choose the packed weight so the courier sends the right vehicle."
      size="sm"
      footer={
        <Button className="w-full" loading={book.isPending} onClick={() => book.mutate()}>
          Book pickup · {weight} kg
        </Button>
      }
    >
      <div role="radiogroup" aria-label="Packed weight" className="flex flex-wrap gap-2">
        {PICKUP_WEIGHTS.map((w) => (
          <Chip
            key={w}
            role="radio"
            aria-checked={weight === w}
            selected={weight === w}
            onClick={() => setWeight(w)}
          >
            {w} kg
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
