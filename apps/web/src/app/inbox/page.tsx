'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Page } from '@/components/ui';
import { api } from '@/lib/api';

interface ConversationSummary {
  id: string;
  role: 'buyer' | 'seller';
  listing: { id: string; title: string };
  counterpart: { name: string; handle?: string };
  lastMessage: { body: string; createdAt: string } | null;
}

export default function InboxPage() {
  const inbox = useQuery({
    queryKey: ['inbox'],
    queryFn: () => api<ConversationSummary[]>('/conversations'),
  });
  return (
    <Page title="Inbox">
      {inbox.data?.length === 0 && (
        <p className="text-muted">No messages yet. Tap Offer on a clip to start.</p>
      )}
      <ul className="space-y-2">
        {inbox.data?.map((c) => (
          <li key={c.id}>
            <Link href={`/inbox/${c.id}`} className="block rounded-card bg-surface p-4">
              <span className="block font-medium">
                {c.counterpart.handle ? `@${c.counterpart.handle}` : c.counterpart.name} · {c.listing.title}
              </span>
              <span className="line-clamp-1 text-sm text-muted">
                {c.lastMessage?.body ?? 'No messages yet'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
