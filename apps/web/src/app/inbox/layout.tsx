'use client';

import clsx from 'clsx';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { InboxList } from '@/components/chat/inbox-list';

/**
 * Inbox shell (§6.11): list | thread from 768 px (list | thread | item from 1280 px);
 * phones show the list, then the thread full screen.
 */
export default function InboxLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inThread = pathname !== '/inbox';
  return (
    <div className={clsx('flex lg:h-[calc(100dvh-64px)]', inThread ? 'h-dvh' : 'h-[calc(100dvh-56px)]')}>
      <div
        className={clsx(
          'h-full w-full min-w-0 md:w-[340px] md:shrink-0 md:border-r md:border-border lg:w-[380px]',
          inThread && 'hidden md:block',
        )}
      >
        <InboxList />
      </div>
      <div className={clsx('h-full min-w-0 flex-1', !inThread && 'hidden md:flex')}>{children}</div>
    </div>
  );
}
