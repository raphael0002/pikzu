import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';
import { BadgeCheck, Crown, Megaphone, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TrustBadge as Badge } from '@/lib/types';
import { DealTimer, Price } from './price';

const LABEL: Record<Badge, string> = { top_seller: 'Top seller', trusted: 'Trusted', new: 'New seller' };

export function VerifiedBadge({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <BadgeCheck
      size={size}
      className={clsx('shrink-0 fill-secondary text-surface', className)}
      aria-label="Verified"
      role="img"
    />
  );
}

export function TrustBadge({ badge, verified, isPro }: { badge: Badge; verified: boolean; isPro?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-body-s text-muted">
      {verified && <VerifiedBadge size={14} />}
      {LABEL[badge]}
      {isPro && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-accent px-1.5 text-label text-accent-ink">
          <Crown size={11} aria-hidden /> Pro
        </span>
      )}
    </span>
  );
}

/** Green is reserved for Protected / Released (design system). */
export function ProtectedChip({ className, label = 'Protected' }: { className?: string; label?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full bg-protected/12 px-2.5 py-1 text-label text-protected',
        className,
      )}
    >
      <ShieldCheck size={14} aria-hidden /> {label}
    </span>
  );
}

export function SponsoredChip({ className, sponsor }: { className?: string; sponsor?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-label text-white backdrop-blur',
        className,
      )}
    >
      <Megaphone size={11} aria-hidden />
      {sponsor ? `Sponsored · ${sponsor}` : 'Sponsored'}
    </span>
  );
}

/** Human words for listing states, never the raw API value. */
export function StatusBadge({
  status,
  className,
  solid = false,
}: {
  status: string;
  className?: string;
  solid?: boolean;
}) {
  if (status === 'active') return null;
  const label = status === 'sold' ? 'Sold' : status === 'reserved' ? 'Reserved' : status.replace(/_/g, ' ');
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-label capitalize',
        status === 'sold'
          ? 'bg-ink text-white'
          : solid
            ? 'bg-[var(--pz-color-progress)] text-ink'
            : 'bg-progress/15 text-progress',
        className,
      )}
    >
      {label}
    </span>
  );
}

/** item + protection + delivery = total, shown before any tap (ICT standards: no later charges). */
export function PriceBreakdown({
  itemPaisa,
  protectionFeePaisa,
  deliveryPaisa,
  deliveryLabel = 'Delivery (from)',
  promoPaisa,
  totalLabel = 'You pay from',
}: {
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryPaisa: number;
  deliveryLabel?: string;
  promoPaisa?: number;
  totalLabel?: string;
}) {
  const rows: [string, number][] = [
    ['Item', itemPaisa],
    ['Pikzu Protection', protectionFeePaisa],
    [deliveryLabel, deliveryPaisa],
  ];
  return (
    <dl className="space-y-2 text-body-m">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 text-muted">
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatNpr(value)}</dd>
        </div>
      ))}
      {promoPaisa ? (
        <div className="flex justify-between gap-3 text-protected">
          <dt>Promo</dt>
          <dd className="tabular-nums">−{formatNpr(promoPaisa)}</dd>
        </div>
      ) : null}
      <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-title-m text-text">
        <dt>{totalLabel}</dt>
        <dd className="tabular-nums">
          {formatNpr(itemPaisa + protectionFeePaisa + deliveryPaisa - (promoPaisa ?? 0))}
        </dd>
      </div>
    </dl>
  );
}

/**
 * The PriceCard (Android PriceCard): price, was-price, Protected chip, live deal timer and the
 * protection / delivery / total breakdown. `actions` render beneath (Buy, Offer, Ask).
 */
export function PriceCard({
  listing,
  actions,
  className,
}: {
  listing: {
    pricePaisa: number;
    salePricePaisa: number | null;
    saleEndsAt: string | null;
    protectionFeePaisa: number;
    deliveryFromPaisa: number;
  };
  actions?: ReactNode;
  className?: string;
}) {
  const now = listing.salePricePaisa ?? listing.pricePaisa;
  return (
    <section
      aria-label="Price"
      className={clsx('space-y-4 rounded-card bg-surface p-5 shadow-e1', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <Price listing={listing} size="lg" />
          <DealTimer endsAt={listing.saleEndsAt} />
        </div>
        <ProtectedChip label="Pikzu Protected" />
      </div>
      <PriceBreakdown
        itemPaisa={now}
        protectionFeePaisa={listing.protectionFeePaisa}
        deliveryPaisa={listing.deliveryFromPaisa}
      />
      <p className="flex items-start gap-2 text-body-s text-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-protected" aria-hidden />
        Your money is held by Pikzu until you confirm the item is as shown.
      </p>
      {actions}
    </section>
  );
}
