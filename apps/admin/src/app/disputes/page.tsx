'use client';

import { formatNpr } from '@pikzu/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Dispute {
  id: string;
  orderNumber: string;
  totalPaisa: number;
  seller: { handle: string };
  description: string;
  sellerResponse: string | null;
  status: string;
  deadlineAt: string;
  overdue: boolean;
  evidence: { id: string; url: string; durationMs: number | null }[];
}

/** Decide within 15 days. Refunds go back to the buyer; releases pay the seller. */
export default function DisputesPage() {
  const { list, act } = useQueue<Dispute>('disputes', '/admin/disputes');
  const decide = (d: Dispute, outcome: 'refund' | 'release') => {
    const note = askNote(
      outcome === 'refund' ? 'Why is the buyer right?' : 'Why does the item match the clip?',
    );
    if (note) act.mutate({ url: `/admin/disputes/${d.id}/decision`, body: { outcome, note } });
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Disputes</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">No open disputes.</p>}
      {list.data?.map((d) => (
        <Card key={d.id} className="space-y-3">
          <p className="font-semibold">
            {d.orderNumber} · @{d.seller.handle} · {formatNpr(d.totalPaisa)}{' '}
            <span className={d.overdue ? 'text-danger' : 'text-muted'}>
              · decide by {new Date(d.deadlineAt).toLocaleDateString('en-GB')}
            </span>
          </p>
          <p className="text-sm">
            <strong>Buyer:</strong> {d.description}
          </p>
          <p className="text-sm">
            <strong>Seller:</strong> {d.sellerResponse ?? 'No response yet'}
          </p>
          <div className="flex flex-wrap gap-3">
            {d.evidence.map((e) => (
              <video key={e.id} src={e.url} controls className="h-64 rounded-card bg-bg" />
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="danger" onClick={() => decide(d, 'refund')}>
              Refund buyer
            </Button>
            <Button onClick={() => decide(d, 'release')}>Release to seller</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
