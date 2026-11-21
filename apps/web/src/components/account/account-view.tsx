'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Camera,
  ChevronRight,
  CircleHelp,
  FileText,
  Heart,
  Info,
  LogOut,
  MapPin,
  MessageCircle,
  Monitor,
  Pencil,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useBadges, useMe } from '@/lib/hooks';
import { cropImage } from '@/lib/image-crop';
import { disablePush } from '@/lib/push';
import type { ListingCard, Me } from '@/lib/types';
import { uploadImage } from '@/lib/upload';
import { AccountSecurity, ReactivateBanner } from '../account-security';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  DashboardSkeleton,
  Field,
  ShareSheet,
  Sheet,
  SignInPrompt,
  StatCard,
  useToast,
} from '../ui';

const KYC: Record<string, string> = {
  verified: 'Verified',
  pending: 'In review',
  rejected: 'Needs changes',
  none: 'Not verified',
};

/** You (§6.14): profile header, stats, seller card, menu, COD eligibility, security, sign out. */
export function AccountView() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const signedIn = Boolean(me.data);
  const badges = useBadges(signedIn);
  const orders = useQuery({
    queryKey: ['orders', 'buyer'],
    queryFn: () => api<{ state: string }[]>('/orders?role=buyer'),
    enabled: signedIn,
  });
  const saved = useQuery({
    queryKey: ['saved'],
    queryFn: () => api<ListingCard[]>('/listings/saved'),
    enabled: signedIn,
  });
  const [edit, setEdit] = useState(false);
  const [share, setShare] = useState(false);
  const avatar = useRef<HTMLInputElement>(null);
  const user = me.data as (Me & { image?: string | null }) | null | undefined;

  const changeAvatar = useMutation({
    mutationFn: async (f: File) => {
      const url = await uploadImage(await cropImage(f, 1, 512, 'avatar.webp'), 'avatar');
      await api('/me', { method: 'PATCH', json: { image: url } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast({ message: 'Photo updated', tone: 'success' });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  if (me.isPending)
    return (
      <Wrap>
        <DashboardSkeleton />
      </Wrap>
    );
  if (!user)
    return (
      <SignInPrompt
        title="Your Pikzu"
        body="Sign in to see orders, saved items and your shop."
        next="/account"
      />
    );
  const inProgress = (orders.data ?? []).filter(
    (o) => !['RELEASED', 'REFUNDED', 'CANCELLED'].includes(o.state),
  ).length;

  return (
    <Wrap>
      <header className="flex animate-rise-in items-center gap-4">
        <div className="relative">
          <Avatar name={user.name} src={user.image} size={84} ring />
          <button
            type="button"
            aria-label="Change photo"
            onClick={() => avatar.current?.click()}
            disabled={changeAvatar.isPending}
            className="press absolute -bottom-1 -right-1 flex size-9 items-center justify-center rounded-full bg-accent text-accent-ink shadow-e2"
          >
            <Camera size={16} aria-hidden />
          </button>
          <input
            ref={avatar}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) changeAvatar.mutate(f);
              e.target.value = '';
            }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-headline-m">{user.name}</h1>
          <p className="truncate text-body-m text-muted">{user.email}</p>
          <button
            type="button"
            onClick={() => setEdit(true)}
            className="mt-1 inline-flex items-center gap-1 text-title-s text-secondary hover:underline"
          >
            <Pencil size={14} aria-hidden /> Edit profile
          </button>
        </div>
        <Link
          href="/notifications"
          aria-label={`Notifications${badges.notifications ? `, ${badges.notifications} unread` : ''}`}
          className="press relative flex size-12 items-center justify-center rounded-full bg-surface shadow-e1"
        >
          <Bell size={21} aria-hidden />
          <Badge count={badges.notifications} />
        </Link>
      </header>

      {user.deletionScheduledFor && <ReactivateBanner scheduledFor={user.deletionScheduledFor} />}

      <div className="stagger grid grid-cols-2 gap-3">
        <Link href="/orders" className="press">
          <StatCard
            label="In progress"
            value={inProgress}
            icon={Truck}
            tone="progress"
            caption="Orders on the way"
          />
        </Link>
        <Link href="/saved" className="press">
          <StatCard label="Saved" value={saved.data?.length ?? 0} icon={Heart} caption="Items you hearted" />
        </Link>
      </div>

      {user.seller ? (
        <section className="relative overflow-hidden rounded-card bg-surface p-5 shadow-e1">
          <span className="prism cookie absolute -right-10 -top-10 size-36 opacity-60" aria-hidden />
          <p className="relative text-label uppercase text-muted">Your shop</p>
          <p className="relative text-title-l">@{user.seller.handle}</p>
          <p className="relative text-body-s text-muted">
            {KYC[user.seller.kycStatus] ?? user.seller.kycStatus}
            {user.seller.isPro ? ' · Pro' : ''}
          </p>
          <div className="relative mt-4 flex flex-wrap gap-2">
            <ButtonLink href="/seller" icon={<Store size={17} aria-hidden />}>
              Seller hub
            </ButtonLink>
            <ButtonLink href={`/@${user.seller.handle}`} variant="tonal">
              View shop
            </ButtonLink>
            <Button variant="tonal" icon={<Share2 size={17} aria-hidden />} onClick={() => setShare(true)}>
              Share
            </Button>
          </div>
        </section>
      ) : (
        <section className="prism relative overflow-hidden rounded-card p-5 text-ink">
          <p className="text-title-l">Turn your closet into cash</p>
          <p className="text-body-m opacity-80">Film it, list it in minutes and keep 100% of your price.</p>
          <ButtonLink href="/sell" variant="primary" className="mt-4">
            Start selling
          </ButtonLink>
        </section>
      )}

      <nav
        aria-label="Account"
        className="divide-y divide-border overflow-hidden rounded-card bg-surface shadow-e1"
      >
        <Row href="/orders" icon={ShoppingBag} label="Orders" />
        <Row href="/saved" icon={Heart} label="Saved" />
        <Row href="/inbox" icon={MessageCircle} label="Messages" badge={badges.inbox} />
        <Row href="/notifications" icon={Bell} label="Notifications" badge={badges.notifications} />
        <Row href="/account/addresses" icon={MapPin} label="Addresses" />
        <Row href="/account/settings" icon={Monitor} label="Display & preferences" />
        <Row href="/help" icon={CircleHelp} label="Help desk" />
      </nav>

      <section className="flex items-start gap-3 rounded-card bg-surface p-5 shadow-e1">
        <ShieldCheck
          size={22}
          className={user.buyer.codEligible ? 'text-protected' : 'text-progress'}
          aria-hidden
        />
        <div>
          <p className="text-title-s">Cash on delivery {user.buyer.codEligible ? 'available' : 'paused'}</p>
          <p className="text-body-s text-muted">
            {user.buyer.completedOrders} completed {user.buyer.completedOrders === 1 ? 'order' : 'orders'}.{' '}
            {user.buyer.codEligible
              ? 'Pay the courier after checking your item.'
              : 'Pay by wallet for now; it unlocks again after completed orders.'}
          </p>
        </div>
      </section>

      {!user.deletionScheduledFor && <AccountSecurity hasPassword={user.hasPassword ?? true} />}

      <nav
        aria-label="About"
        className="divide-y divide-border overflow-hidden rounded-card bg-surface shadow-e1"
      >
        <Row href="/terms" icon={FileText} label="Terms" />
        <Row href="/privacy" icon={ShieldCheck} label="Privacy" />
        <Row href="/about" icon={Info} label="About Pikzu" />
      </nav>

      <Button
        variant="danger"
        className="w-full"
        icon={<LogOut size={18} aria-hidden />}
        onClick={async () => {
          await disablePush().catch(() => undefined);
          await authClient.signOut();
          qc.clear();
          router.replace('/');
          router.refresh();
        }}
      >
        Sign out
      </Button>
      <p className="text-center text-body-s text-muted">Pikzu web · Made in Nepal</p>

      <EditProfile open={edit} onClose={() => setEdit(false)} name={user.name} />
      {user.seller && (
        <ShareSheet
          open={share}
          onClose={() => setShare(false)}
          content={{
            title: user.seller.displayName,
            subtitle: `@${user.seller.handle} on Pikzu`,
            path: `/@${user.seller.handle}`,
          }}
        />
      )}
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-2xl space-y-5 px-4 pb-12 pt-5 sm:px-6 lg:pt-8">{children}</div>;
}

function Row({
  href,
  icon: Icon,
  label,
  badge,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  badge?: number;
}) {
  return (
    <Link href={href} className="press flex h-14 items-center gap-3.5 px-4 hover:bg-surface-2">
      <Icon size={20} className="text-muted" aria-hidden />
      <span className="flex-1 text-body-l">{label}</span>
      {!!badge && (
        <span className="rounded-full bg-accent px-2 text-label text-accent-ink tabular-nums">{badge}</span>
      )}
      <ChevronRight size={18} className="text-muted" aria-hidden />
    </Link>
  );
}

function EditProfile({ open, onClose, name }: { open: boolean; onClose(): void; name: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(name);
  const save = useMutation({
    mutationFn: () => api('/me', { method: 'PATCH', json: { name: value.trim() } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast({ message: 'Profile updated', tone: 'success' });
      onClose();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const bad = value.trim().length < 2 || value.trim().length > 60;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit profile"
      size="sm"
      footer={
        <Button className="w-full" disabled={bad} loading={save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
      }
    >
      <Field
        label="Name"
        value={value}
        maxLength={60}
        onChange={(e) => setValue(e.target.value)}
        error={value && bad ? '2–60 characters' : undefined}
        autoComplete="name"
      />
    </Sheet>
  );
}
