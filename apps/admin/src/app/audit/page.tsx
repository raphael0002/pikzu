'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Field } from '@/components/ui';
import { api } from '@/lib/api';

interface AuditItem {
  id: number;
  action: string;
  targetType: string;
  targetId: string;
  metadata: unknown;
  ip: string | null;
  at: string;
  actor: { email?: string } | null;
}

/** Append-only record of staff actions (kept 5 years). */
export default function AuditPage() {
  const [action, setAction] = useState('');
  const log = useInfiniteQuery({
    queryKey: ['audit', action],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (action) params.set('action', action);
      if (pageParam) params.set('before', String(pageParam));
      return api<{ items: AuditItem[]; nextBefore: number | null }>(`/admin/audit-log?${params}`);
    },
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items = log.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Audit log</h1>
      <div className="max-w-sm">
        <Field
          label="Action starts with"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="payout."
        />
      </div>
      <table className="w-full text-left text-sm">
        <thead className="text-muted">
          <tr>
            <th className="py-2">When</th>
            <th>Who</th>
            <th>Action</th>
            <th>Target</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="border-t border-border align-top">
              <td className="whitespace-nowrap py-2">{new Date(i.at).toLocaleString('en-GB')}</td>
              <td>{i.actor?.email ?? 'system'}</td>
              <td className="font-mono">{i.action}</td>
              <td className="font-mono text-xs">
                {i.targetType}/{i.targetId}
              </td>
              <td className="max-w-md truncate font-mono text-xs">{JSON.stringify(i.metadata)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {log.hasNextPage && (
        <Button variant="secondary" onClick={() => log.fetchNextPage()}>
          Older entries
        </Button>
      )}
    </div>
  );
}
