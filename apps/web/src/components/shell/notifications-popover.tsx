'use client';

import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Badge, ListRowsSkeleton, Popover } from '@/components/ui';
import { api } from '@/lib/api';
import { useNotifications } from '@/lib/hooks';
import { notificationHref, notificationIcon, relativeTime } from '@/lib/notifications';

/** Header bell: latest 8 with "See all"; opening marks them read. */
export function NotificationsPopover({ count }: { count: number }) {
  const list = useNotifications();
  const qc = useQueryClient();
  const markAll = () => {
    if (!count) return;
    void api('/notifications/read', { method: 'POST', json: { ids: 'all' } }).then(() =>
      qc.invalidateQueries({ queryKey: ['notifications'] }),
    );
  };
  return (
    <Popover
      label="Notifications"
      trigger={({ toggle, open, ...aria }) => (
        <button
          type="button"
          {...aria}
          onClick={() => {
            if (!open) markAll();
            toggle();
          }}
          aria-label={`Notifications${count ? `, ${count} unread` : ''}`}
          className="press relative flex size-11 items-center justify-center rounded-full hover:bg-surface-2"
        >
          <Bell size={21} aria-hidden />
          <Badge count={count} />
        </button>
      )}
    >
      {(close) => (
        <div className="w-[380px]">
          <div className="flex items-center justify-between px-3 pb-1 pt-2">
            <p className="text-title-m">Notifications</p>
            <Link
              href="/notifications"
              onClick={close}
              className="text-body-s text-secondary hover:underline"
            >
              See all
            </Link>
          </div>
          {list.isPending ? (
            <div className="p-2">
              <ListRowsSkeleton rows={3} />
            </div>
          ) : !list.data?.length ? (
            <div className="px-3 py-8 text-center">
              <p className="text-title-s">You're all caught up</p>
              <p className="text-body-s text-muted">Order updates and messages show up here.</p>
            </div>
          ) : (
            <ul className="stagger max-h-[60dvh] overflow-y-auto">
              {list.data.slice(0, 8).map((n, i) => {
                const Icon = notificationIcon(n.type);
                const href = notificationHref(n);
                const body = (
                  <span className="flex gap-3 rounded-xl p-2.5 hover:bg-surface-2">
                    <span
                      className={clsx(
                        'flex size-10 shrink-0 items-center justify-center rounded-full',
                        n.readAt ? 'bg-surface-2 text-muted' : 'bg-accent text-accent-ink',
                      )}
                    >
                      <Icon size={18} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-title-s">{n.title}</span>
                        <span className="shrink-0 text-body-s text-muted">{relativeTime(n.createdAt)}</span>
                      </span>
                      <span className="line-clamp-2 text-body-s text-muted">{n.body}</span>
                    </span>
                    {!n.readAt && (
                      <span className="mt-2 size-2 shrink-0 rounded-full bg-accent">
                        <span className="sr-only">unread</span>
                      </span>
                    )}
                  </span>
                );
                return (
                  <li key={n.id} style={{ ['--i' as string]: i }}>
                    {href ? (
                      <Link href={href} onClick={close} className="block">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Popover>
  );
}
