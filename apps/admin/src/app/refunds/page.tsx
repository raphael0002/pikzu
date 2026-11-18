'use client';

import { formatNpr } from '@pikzu/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Refund {
  id: string;
  orderNumber: string;
  amountPaisa: number;
  reason: string;
  status: string;
  gateway: string | null;
  gatewayRef: string | null;
  dueBy: string;
  overdue: boolean;
  failureReason: string | null;
}

/** Execute the refund in the wallet's merchant portal, then record its reference here (7-day rule). */
export default function RefundsPage() {
  const { list, act } = useQueue<Refund>('refunds', '/admin/refunds');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Refunds</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">No refunds due.</p>}
      {list.data?.map((r) => (
        <Card key={r.id} className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-semibold">
              {r.orderNumber} · {formatNpr(r.amountPaisa)} · {r.gateway ?? 'COD'} {r.gatewayRef ?? ''}
            </p>
            <p className={r.overdue ? 'text-danger' : 'text-muted'}>
              {r.reason} · due {new Date(r.dueBy).toLocaleDateString('en-GB')} · {r.status}
              {r.failureReason ? ` · ${r.failureReason}` : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                const ref = askNote('Wallet/bank refund reference');
                if (ref) act.mutate({ url: `/admin/refunds/${r.id}/complete`, body: { gatewayRef: ref } });
              }}
            >
              Mark refunded
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const reason = askNote('Why did it fail?');
                if (reason) act.mutate({ url: `/admin/refunds/${r.id}/failed`, body: { reason } });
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
