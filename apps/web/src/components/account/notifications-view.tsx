'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useMe, useNotifications } from '@/lib/hooks';
import { groupByAge, notificationHref, notificationIcon, relativeTime } from '@/lib/notifications';
import { Button, EmptyState, ErrorState, ListRowsSkeleton, Page, SignInPrompt } from '../ui';

/** Notifications (§6.15): grouped Today / This week / Earlier, per-type icons, deep links. */
export function NotificationsView() {
  const me = useMe();
  const qc = useQueryClient();
  const list = useNotifications(Boolean(me.data));
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read', { method: 'POST', json: { ids: 'all' } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  if (me.data === null)
    return (
      <SignInPrompt
        icon={Bell}
        title="Sign in for notifications"
        body="Order updates, messages and offers show up here."
        next="/notifications"
      />
    );
  const unread = list.data?.filter((n) => !n.readAt).length ?? 0;
  return (
    <Page
      title="Notifications"
      actions={
        unread > 0 && (
          <Button
            variant="tonal"
            size="sm"
            icon={<CheckCheck size={16} aria-hidden />}
            loading={readAll.isPending}
            onClick={() => readAll.mutate()}
          >
            Mark all read
          </Button>
        )
      }
    >
      {list.isPending || me.isPending ? (
        <ListRowsSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState
          icon={Bell}
          title="You're all caught up"
          body="Order updates, messages and offers show up here."
        />
      ) : (
        groupByAge(list.data).map(([group, items]) => (
          <section key={group} className="space-y-2">
            <h2 className="px-1 text-label uppercase text-muted">{group}</h2>
            <ul className="stagger overflow-hidden rounded-card bg-surface shadow-e1">
              {items.map((n, i) => {
                const Icon = notificationIcon(n.type);
                const href = notificationHref(n);
                const body = (
                  <span className={clsx('flex gap-3 p-4', href && 'hover:bg-surface-2')}>
                    <span
                      className={clsx(
                        'flex size-11 shrink-0 items-center justify-center rounded-full',
                        n.readAt ? 'bg-surface-2 text-muted' : 'bg-accent text-accent-ink',
                      )}
                    >
                      <Icon size={19} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={clsx('text-title-s', !n.readAt && 'font-bold')}>{n.title}</span>
                        <span className="shrink-0 text-body-s text-muted">{relativeTime(n.createdAt)}</span>
                      </span>
                      <span className="block text-body-m text-muted">{n.body}</span>
                    </span>
                    {!n.readAt && (
                      <span className="mt-2 size-2.5 shrink-0 rounded-full bg-accent">
                        <span className="sr-only">unread</span>
                      </span>
                    )}
                  </span>
                );
                return (
                  <li
                    key={n.id}
                    className="border-b border-border last:border-0"
                    style={{ ['--i' as string]: i }}
                  >
                    {href ? (
                      <Link href={href} className="block">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </Page>
  );
}
