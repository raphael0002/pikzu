'use client';

import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

type Submit = { url: string; body: unknown };

/** Fallbacks when a courier API is down or not connected, plus COD settlement entry. */
export default function LogisticsPage() {
  const [message, setMessage] = useState<string>();
  const run = useMutation({
    mutationFn: ({ url, body }: Submit) => api(url, { method: 'POST', json: body }),
    onSuccess: () => setMessage('Saved.'),
  });
  const form = (build: (f: Record<string, string>) => Submit) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMessage(undefined);
    run.mutate(build(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>));
  };
  const courierSelect = (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">Courier</span>
      <select name="courier" className="tap w-full rounded-card border border-border bg-surface px-3">
        <option value="pathao">Pathao</option>
        <option value="ncm">NCM</option>
      </select>
    </label>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">Logistics</h1>
      {message && <Alert tone="success">{message}</Alert>}
      {run.isError && <Alert tone="error">{errorMessage(run.error)}</Alert>}

      <Card className="space-y-3">
        <h2 className="font-semibold">Record a manual booking</h2>
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={form((f) => ({
            url: '/admin/shipments/book-manual',
            body: { orderId: f.orderId, courier: f.courier, courierRef: f.courierRef },
          }))}
        >
          <Field label="Order ID" name="orderId" required />
          {courierSelect}
          <Field label="Courier reference" name="courierRef" required />
          <Button type="submit">Save booking</Button>
        </form>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Record a status the courier gave by phone</h2>
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={form((f) => ({
            url: `/admin/shipments/${f.orderId}/events`,
            body: { status: f.status, note: f.note || undefined },
          }))}
        >
          <Field label="Order ID" name="orderId" required />
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Status</span>
            <select name="status" className="tap w-full rounded-card border border-border bg-surface px-3">
              {['picked_up', 'in_transit', 'delivered', 'failed', 'returned', 'cancelled'].map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <Field label="Note" name="note" />
          <Button type="submit">Apply status</Button>
        </form>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">COD remittance</h2>
        <p className="text-sm text-muted">
          One line per order: ORDER_NUMBER,collected_rupees,deduction_rupees
        </p>
        <form
          className="space-y-3"
          onSubmit={form((f) => ({
            url: '/admin/cod-remittances',
            body: {
              courier: f.courier,
              reference: f.reference,
              receivedAt: new Date().toISOString(),
              items: (f.lines ?? '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l) => {
                  const [orderNumber, collected, deduction] = l.split(',').map((x) => x.trim());
                  return {
                    orderNumber,
                    collectedPaisa: Math.round(Number(collected) * 100),
                    deductionPaisa: Math.round(Number(deduction ?? 0) * 100),
                  };
                }),
            },
          }))}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {courierSelect}
            <Field label="Remittance reference" name="reference" required />
          </div>
          <textarea
            name="lines"
            rows={5}
            required
            className="w-full rounded-card border border-border bg-surface p-3 font-mono text-sm"
            aria-label="Remittance lines"
            placeholder="PZ100001,1385,115"
          />
          <Button type="submit">Record remittance</Button>
        </form>
      </Card>
    </div>
  );
}
