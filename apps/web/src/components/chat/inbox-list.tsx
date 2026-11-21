'use client';

import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { BellOff, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { inboxTime, preview, type Conversation } from '@/lib/chat';
import { useMe } from '@/lib/hooks';
import { Avatar, ButtonLink, Chip, ChipRow, EmptyState, ErrorState, Img, ListRowsSkeleton } from '../ui';

type Filter = 'all' | 'unread' | 'buying' | 'selling' | 'archived';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['buying', 'Buying'],
  ['selling', 'Selling'],
  ['archived', 'Archived'],
];

export function useInbox(archived = false) {
  return useQuery({
    queryKey: ['inbox', archived ? 'archived' : 'all'],
    queryFn: () => api<Conversation[]>(`/conversations${archived ? '?archived=true' : ''}`),
    refetchInterval: 30_000,
  });
}

/** Inbox list (§6.11): filter chips and rich rows; the open thread is highlighted. */
export function InboxList() {
  const pathname = usePathname();
  const me = useMe();
  const [filter, setFilter] = useState<Filter>('all');
  const inbox = useInbox(filter === 'archived');
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const rows = (inbox.data ?? []).filter((c) =>
    filter === 'unread'
      ? c.unreadCount > 0
      : filter === 'buying'
        ? c.role === 'buyer'
        : filter === 'selling'
          ? c.role === 'seller'
          : true,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 px-4 pb-3 pt-5 md:pt-4">
        <h1 className="text-headline-m">Messages</h1>
        <ChipRow label="Filter conversations" bleed={false}>
          {FILTERS.map(([value, label]) => (
            <Chip key={value} selected={filter === value} onClick={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
        </ChipRow>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-28 md:pb-4">
        {inbox.isPending ? (
          <div className="px-2">
            <ListRowsSkeleton rows={7} />
          </div>
        ) : inbox.isError && !inbox.data ? (
          // A failed refresh keeps the conversations already on screen; only a first load
          // that failed (after retries) shows the error.
          <ErrorState compact onRetry={() => void inbox.refetch()} />
        ) : !rows.length ? (
          <EmptyState
            compact
            icon={MessageCircle}
            title={filter === 'all' ? 'No messages yet' : 'Nothing here'}
            body={
              filter === 'all' ? 'Tap Ask or Make offer on an item to start a chat.' : 'Try another filter.'
            }
            action={filter === 'all' ? <ButtonLink href="/explore">Explore items</ButtonLink> : undefined}
          />
        ) : (
          <ul className="stagger space-y-0.5">
            {rows.map((c, i) => {
              const active = pathname === `/inbox/${c.id}`;
              const unread = c.unreadCount > 0;
              const who = c.counterpart.handle ? `@${c.counterpart.handle}` : c.counterpart.name;
              return (
                <li key={c.id} style={{ ['--i' as string]: i }}>
                  <Link
                    href={`/inbox/${c.id}`}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'press flex items-center gap-3 rounded-2xl p-2.5',
                      active ? 'bg-surface-2' : 'hover:bg-surface-2/70',
                    )}
                  >
                    <span className="relative shrink-0">
                      <span className="relative block size-14 overflow-hidden rounded-photo bg-surface-2">
                        <Img src={c.listing.poster} alt="" fill sizes="56px" className="object-cover" />
                      </span>
                      <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-bg">
                        <Avatar name={who} size={24} shape="circle" />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={clsx('truncate text-body-l', unread ? 'font-bold' : 'font-medium')}>
                          {who}
                        </span>
                        <span
                          className={clsx(
                            'shrink-0 text-body-s',
                            unread ? 'font-semibold text-text' : 'text-muted',
                          )}
                        >
                          {inboxTime(c.lastMessageAt)}
                        </span>
                      </span>
                      <span className="block truncate text-body-s text-muted">
                        {c.listing.title} ·{' '}
                        <span className="tabular-nums">{formatNpr(c.listing.pricePaisa)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span
                          className={clsx(
                            'min-w-0 flex-1 truncate text-body-m',
                            unread ? 'text-text' : 'text-muted',
                          )}
                        >
                          {preview(c, me.data?.id)}
                        </span>
                        {c.muted && <BellOff size={14} className="shrink-0 text-muted" aria-label="Muted" />}
                        {unread && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-label text-accent-ink tabular-nums">
                            {c.unreadCount}
                            <span className="sr-only"> unread</span>
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
