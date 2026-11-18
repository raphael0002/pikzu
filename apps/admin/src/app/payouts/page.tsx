'use client';

import { formatNpr } from '@pikzu/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Payout {
  id: string;
  amountPaisa: number;
  method: string;
  destination: { method: string; accountName: string; accountNumberMasked: string; bankName?: string };
  status: string;
  batchDate: string;
}

/** Daily batch: send the transfer, then record its reference. The ledger moves only on "paid". */
export default function PayoutsPage() {
  const { list, act } = useQueue<Payout>('payouts', '/admin/payouts?status=pending');
  const total = list.data?.reduce((s, p) => s + p.amountPaisa, 0) ?? 0;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Payouts</h1>
      <p className="text-muted">
        {list.data?.length ?? 0} pending · {formatNpr(total)}
      </p>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.map((p) => (
        <Card key={p.id} className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-semibold">
              {formatNpr(p.amountPaisa)} → {p.destination.accountName}
            </p>
            <p className="text-muted">
              {p.method} {p.destination.bankName ?? ''} {p.destination.accountNumberMasked} · batch{' '}
              {p.batchDate.slice(0, 10)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                const ref = askNote('Transfer reference');
                if (ref) act.mutate({ url: `/admin/payouts/${p.id}/paid`, body: { gatewayRef: ref } });
              }}
            >
              Mark paid
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const reason = askNote('Why did it fail?');
                if (reason) act.mutate({ url: `/admin/payouts/${p.id}/failed`, body: { reason } });
              }}
            >
              Failed
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
