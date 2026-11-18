'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { authClient } from '@/lib/auth-client';
import { useOverview, type Overview } from '@/lib/hooks';

type Area = { href: string; label: string; roles: string[]; count?: keyof Overview['queues'] };

const AREAS: Area[] = [
  { href: '/', label: 'Overview', roles: ['moderator', 'support', 'finance'] },
  { href: '/moderation', label: 'Moderation', roles: ['moderator'], count: 'moderation' },
  { href: '/reports', label: 'Reports', roles: ['moderator'], count: 'reports' },
  { href: '/ads', label: 'Ads & banners', roles: ['moderator'], count: 'ads' },
  { href: '/listings', label: 'Listings & tags', roles: ['moderator'] },
  { href: '/promos', label: 'Promo codes', roles: ['admin'] },
  { href: '/categories', label: 'Categories', roles: ['admin'] },
  { href: '/disputes', label: 'Disputes', roles: ['support'], count: 'disputes' },
  { href: '/kyc', label: 'KYC', roles: ['support'], count: 'kyc' },
  { href: '/tickets', label: 'Help desk', roles: ['support'], count: 'tickets' },
  { href: '/grievances', label: 'Grievances', roles: ['support'], count: 'grievances' },
  { href: '/logistics', label: 'Logistics', roles: ['support', 'finance'] },
  { href: '/refunds', label: 'Refunds', roles: ['finance', 'support'], count: 'refunds' },
  { href: '/payouts', label: 'Payouts', roles: ['finance'], count: 'payouts' },
  { href: '/users', label: 'Users & roles', roles: ['support'] },
  { href: '/audit', label: 'Audit log', roles: ['admin'] },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const overview = useOverview();
  if (pathname === '/sign-in') return <>{children}</>;

  const roles = overview.data?.roles ?? [];
  const allowed = (area: Area) => roles.includes('admin') || area.roles.some((r) => roles.includes(r));
  return (
    <div className="grid min-h-dvh grid-cols-[220px_1fr]">
      <aside className="flex flex-col gap-1 border-r border-border p-3">
        <p className="mb-4 px-3 text-lg font-extrabold">
          Pikzu<span className="text-accent">.</span> admin
        </p>
        {AREAS.filter(allowed).map((area) => {
          const count = area.count ? overview.data?.queues[area.count] : undefined;
          return (
            <Link
              key={area.href}
              href={area.href}
              className={clsx(
                'tap flex items-center justify-between rounded-card px-3 text-sm',
                pathname === area.href ? 'bg-surface-2' : 'text-muted hover:bg-surface hover:text-text',
              )}
            >
              {area.label}
              {count ? (
                <span className="rounded-full bg-progress/20 px-2 text-xs text-progress">{count}</span>
              ) : null}
            </Link>
          );
        })}
        <button
          type="button"
          className="tap mt-auto rounded-card px-3 text-left text-sm text-muted hover:text-text"
          onClick={async () => {
            await authClient.signOut();
            router.replace('/sign-in');
          }}
        >
          Sign out
        </button>
      </aside>
      <main className="min-w-0 p-6">
        {overview.isError ? (
          <p className="text-danger">This account has no staff access. Ask an admin to grant a role.</p>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
