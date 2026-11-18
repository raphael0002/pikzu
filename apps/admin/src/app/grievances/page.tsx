'use client';

import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Grievance {
  id: string;
  category: string;
  description: string;
  orderId: string | null;
  dueAt: string;
  overdue: boolean;
}

/** ICT minimum standards: a recorded response to every complaint within 15 days. */
export default function GrievancesPage() {
  const { list, act } = useQueue<Grievance>('grievances', '/admin/grievances');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Grievance desk</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">No open complaints.</p>}
      {list.data?.map((g) => (
        <Card key={g.id} className="space-y-2">
          <p className="font-semibold capitalize">
            {g.category}{' '}
            <span className={g.overdue ? 'text-danger' : 'text-sm text-muted'}>
              · respond by {new Date(g.dueAt).toLocaleDateString('en-GB')}
            </span>
          </p>
          <p className="text-sm">{g.description}</p>
          {g.orderId && <p className="font-mono text-xs text-muted">order {g.orderId}</p>}
          <Button
            onClick={() => {
              const response = askNote('Response to the customer (they will be notified)');
              if (response) act.mutate({ url: `/admin/grievances/${g.id}/respond`, body: { response } });
            }}
          >
            Respond
          </Button>
        </Card>
      ))}
    </div>
  );
}
