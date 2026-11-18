'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card, Page } from '@/components/ui';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import type { Me } from '@/lib/types';
import { AccountSecurity, ReactivateBanner } from '@/components/account-security';

const LINKS = [
  { href: '/orders', label: 'My orders' },
  { href: '/saved', label: 'Saved' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/inbox', label: 'Messages' },
  { href: '/seller', label: 'Seller hub' },
  { href: '/help', label: 'Help desk' },
  { href: '/terms', label: 'Terms & privacy' },
];
const SELLER_LINKS = [
  { href: '/seller/promotions', label: 'Promotions (codes & ads)' },
  { href: '/seller/archived', label: 'Archived items' },
  { href: '/seller/verification', label: 'Verification' },
];

export default function AccountPage() {
  const router = useRouter();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });

  return (
    <Page title="Me">
      {me.data && (
        <Card>
          <p className="font-semibold">{me.data.name}</p>
          <p className="text-sm text-muted">{me.data.email}</p>
          {me.data.seller && <p className="mt-1 text-sm">Shop: @{me.data.seller.handle}</p>}
        </Card>
      )}
      {me.data?.deletionScheduledFor ? (
        <ReactivateBanner scheduledFor={me.data.deletionScheduledFor} />
      ) : (
        <>
          <nav className="divide-y divide-border rounded-card bg-surface">
            {[...LINKS, ...(me.data?.seller ? SELLER_LINKS : [])].map((l) => (
              <Link key={l.href} href={l.href} className="tap flex items-center px-4">
                {l.label}
              </Link>
            ))}
          </nav>
          {me.data && <AccountSecurity hasPassword={me.data.hasPassword ?? true} />}
        </>
      )}
      <Button
        variant="secondary"
        className="w-full"
        onClick={async () => {
          await authClient.signOut();
          router.replace('/');
          router.refresh();
        }}
      >
        Sign out
      </Button>
      <p className="text-center text-xs text-muted">Pikzu · Made in Nepal</p>
    </Page>
  );
}
