'use client';

import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Report {
  id: string;
  targetType: 'listing' | 'seller' | 'user' | 'message';
  targetId: string;
  reason: string;
  details: string | null;
  createdAt: string;
}

const ACTIONS: {
  action: string;
  label: string;
  variant: 'secondary' | 'danger';
  only?: Report['targetType'];
}[] = [
  { action: 'dismiss', label: 'Dismiss', variant: 'secondary' },
  { action: 'remove_listing', label: 'Remove listing', variant: 'danger', only: 'listing' },
  { action: 'suspend_seller', label: 'Suspend seller', variant: 'danger' },
  { action: 'ban_user', label: 'Ban user', variant: 'danger' },
];

export default function ReportsPage() {
  const { list, act } = useQueue<Report>('reports', '/admin/reports');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Reports</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">No open reports.</p>}
      {list.data?.map((r) => (
        <Card key={r.id} className="space-y-2">
          <p className="font-semibold capitalize">
            {r.reason} · {r.targetType}
          </p>
          <p className="font-mono text-xs text-muted">{r.targetId}</p>
          {r.details && <p className="text-sm">{r.details}</p>}
          <div className="flex flex-wrap gap-2">
            {ACTIONS.filter((a) => !a.only || a.only === r.targetType).map((a) => (
              <Button
                key={a.action}
                variant={a.variant}
                onClick={() => {
                  const note = askNote(`Note for "${a.label}" (audited)`);
                  if (note)
                    act.mutate({ url: `/admin/reports/${r.id}/resolve`, body: { action: a.action, note } });
                }}
              >
                {a.label}
              </Button>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
