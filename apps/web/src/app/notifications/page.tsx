'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect } from 'react';
import { Page } from '@/components/ui';
import { api } from '@/lib/api';

interface Notice {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, string>;
  readAt: string | null;
  createdAt: string;
}

/** Where a notification opens (same rules as the app). */
function target(n: Notice): string | null {
  if (n.data.orderId) return `/orders/${n.data.orderId}`;
  if (n.data.conversationId) return `/inbox/${n.data.conversationId}`;
  if (n.data.ticketId) return `/help?ticket=${n.data.ticketId}`;
  return null;
}

export default function NotificationsPage() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['notifications'], queryFn: () => api<Notice[]>('/notifications') });
  const read = useMutation({
    mutationFn: () => api('/notifications/read', { method: 'POST', json: { ids: 'all' } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['notifications'] }),
  });
  // Opening the page marks everything read (after the list has shown which were new).
  useEffect(() => {
    if (list.data?.some((n) => !n.readAt)) {
      const id = setTimeout(() => read.mutate(), 1500);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [list.data]);
  return (
    <Page title="Notifications">
      {list.data?.length === 0 && <p className="text-muted">All caught up.</p>}
      <ul className="divide-y divide-border rounded-card bg-surface">
        {list.data?.map((n) => {
          const href = target(n);
          const body = (
            <span className="flex gap-3 p-4">
              <span
                className={clsx(
                  'mt-1.5 size-2 shrink-0 rounded-full',
                  n.readAt ? 'bg-transparent' : 'bg-accent',
                )}
              />
              <span className="min-w-0">
                <span className="block font-medium">{n.title}</span>
                <span className="block text-sm text-muted">{n.body}</span>
                <span className="block text-xs text-muted">
                  {new Date(n.createdAt).toLocaleString('en-GB')}
                </span>
              </span>
            </span>
          );
          return <li key={n.id}>{href ? <Link href={href}>{body}</Link> : body}</li>;
        })}
      </ul>
    </Page>
  );
}
