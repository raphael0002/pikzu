'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, use, useEffect, useState } from 'react';
import posthog from 'posthog-js';
import { PriceBreakdown } from '@/components/trust';
import { Alert, Button, Card, Page } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { continueToWallet } from '@/lib/checkout';
import { stateLabel, TIMELINE, TIMELINE_LABEL, timeLeft } from '@/lib/order-states';
import type { CheckoutInstruction, OrderView } from '@/lib/types';

const INVOICED = [
  'PAID_HELD',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
  'RELEASED',
  'DISPUTED',
  'REFUNDED',
];

/** Upload an unboxing video from the browser (iPhone buyers) and open a claim. */
function DisputeForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [file, setFile] = useState<File>();
  const [description, setDescription] = useState('');
  const open = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Add your uncut unboxing video');
      const contentType = file.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
      const session = await api<{ assetId: string; uploadUrl: string; headers: Record<string, string> }>(
        '/media/uploads',
        { method: 'POST', json: { kind: 'dispute_clip', contentType } },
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
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Item not as described?</h2>
      <p className="text-sm text-muted">Upload your uncut unboxing video. We decide within 15 days.</p>
      <input
        type="file"
        accept="video/mp4,video/quicktime"
        onChange={(e) => setFile(e.target.files?.[0])}
        className="text-sm"
        aria-label="Unboxing video"
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="What is different from the clip?"
        className="w-full rounded-card border border-border bg-bg p-3 text-sm"
        rows={3}
        aria-label="What is different from the clip"
      />
      {open.isError && <Alert tone="error">{errorMessage(open.error)}</Alert>}
      <Button
        variant="danger"
        disabled={open.isPending || description.trim().length < 10}
        onClick={() => open.mutate()}
      >
        {open.isPending ? 'Uploading…' : 'Open a claim'}
      </Button>
    </Card>
  );
}

function OrderDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const payment = useSearchParams().get('payment');
  const order = useQuery({
    queryKey: ['order', id],
    queryFn: () => api<OrderView>(`/orders/${id}`),
    // Wallet callbacks may land a moment before the status settles.
    refetchInterval: (q) => (q.state.data?.state === 'PAYMENT_PENDING' ? 4000 : false),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['order', id] });
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const confirm = useMutation({
    mutationFn: () => api(`/orders/${id}/confirm-receipt`, { method: 'POST' }),
    onSuccess: () => {
      posthog.capture('order_delivery_confirmed');
      void refresh();
    },
  });
  const pay = useMutation({
    mutationFn: (gateway: string) =>
      api<CheckoutInstruction>('/payments/initiate', { method: 'POST', json: { orderId: id, gateway } }),
    onSuccess: (instruction, gateway) => {
      posthog.capture('order_payment_retried', { payment_gateway: gateway });
      continueToWallet(instruction);
    },
  });

  if (!order.data) {
    return (
      <Page title="Order">
        {order.isError ? (
          <Alert tone="error">Order not found.</Alert>
        ) : (
          <p className="text-muted">Loading…</p>
        )}
      </Page>
    );
  }
  const o = order.data;
  const reached = new Set(o.timeline.map((e) => e.to));
  const left = o.state === 'DELIVERED' ? timeLeft(o.releaseAt) : null;

  return (
    <Page title={`Order ${o.number}`}>
      {payment === 'success' && (
        <Alert tone="success">Payment received. The seller has been asked to pack your item.</Alert>
      )}
      {payment === 'failed' && (
        <Alert tone="error">Payment didn&apos;t go through. You can try again below.</Alert>
      )}
      <Card className="space-y-4">
        <p className="font-semibold">{stateLabel(o.state, o.paymentMethod)}</p>
        <ol className="grid grid-cols-4 gap-2 text-center text-xs">
          {TIMELINE.map((step) => (
            <li key={step} className="space-y-1">
              <span
                className={clsx(
                  'mx-auto flex h-7 w-7 items-center justify-center rounded-full',
                  reached.has(step)
                    ? step === 'RELEASED'
                      ? 'bg-protected text-bg'
                      : 'bg-progress text-bg'
                    : 'bg-surface-2 text-muted',
                )}
              >
                {reached.has(step) ? <Check size={14} aria-hidden /> : null}
              </span>
              {TIMELINE_LABEL[step]}
            </li>
          ))}
        </ol>
        {left && (
          <p className="text-sm">
            You have <strong>{left}</strong> to check the item. If it doesn&apos;t match the clip, open a
            claim before then.
          </p>
        )}
      </Card>

      <Card>
        <ul className="mb-3 space-y-1 text-sm">
          {o.items.map((i) => (
            <li key={i.listingId} className="flex justify-between">
              <span>{i.title}</span>
              <span className="tabular-nums">{formatNpr(i.pricePaisa)}</span>
            </li>
          ))}
        </ul>
        <PriceBreakdown
          itemPaisa={o.itemPaisa}
          protectionFeePaisa={o.protectionFeePaisa}
          deliveryPaisa={o.deliveryFeePaisa}
          deliveryLabel="Delivery"
        />
        <p className="mt-2 text-xs text-muted">
          Sold by @{o.seller.handle} · Paid with {o.paymentMethod}
        </p>
      </Card>

      {(o.state === 'CREATED' || o.state === 'PAYMENT_PENDING') && o.paymentMethod !== 'cod' && (
        <div className="flex gap-2">
          {['esewa', 'khalti'].map((g) => (
            <Button
              key={g}
              disabled={pay.isPending}
              onClick={() => pay.mutate(g)}
              variant={g === o.paymentMethod ? 'primary' : 'secondary'}
            >
              Pay with {g === 'esewa' ? 'eSewa' : 'Khalti'}
            </Button>
          ))}
        </div>
      )}
      {pay.isError && <Alert tone="error">{errorMessage(pay.error)}</Alert>}

      {o.state === 'DELIVERED' && (
        <>
          <Button className="w-full" disabled={confirm.isPending} onClick={() => confirm.mutate()}>
            Everything is fine — release payment
          </Button>
          <DisputeForm orderId={id} onDone={refresh} />
        </>
      )}
      {INVOICED.includes(o.state) && (
        <a
          href={`/v1/orders/${id}/invoice.html`}
          target="_blank"
          rel="noreferrer"
          className="block text-sm underline"
        >
          View e-invoice
        </a>
      )}
      <Link href="/help" className="block text-sm text-muted underline">
        Need help? Help desk
      </Link>
    </Page>
  );
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense>
      <OrderDetail id={id} />
    </Suspense>
  );
}
