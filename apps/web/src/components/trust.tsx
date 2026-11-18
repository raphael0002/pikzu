import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';
import { BadgeCheck, ShieldCheck } from 'lucide-react';
import type { TrustBadge as Badge } from '@/lib/types';

const LABEL: Record<Badge, string> = { top_seller: 'Top seller', trusted: 'Trusted', new: 'New seller' };

export function TrustBadge({ badge, verified }: { badge: Badge; verified: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      {verified && <BadgeCheck size={14} className="text-protected" aria-label="Verified" />}
      {LABEL[badge]}
    </span>
  );
}

/** Green is reserved for Protected / Released (design system). */
export function ProtectedChip({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full bg-protected/15 px-2.5 py-1 text-xs font-semibold text-protected',
        className,
      )}
    >
      <ShieldCheck size={14} aria-hidden /> Protected
    </span>
  );
}

/** item + protection + delivery = total, shown before any tap (ICT standards: no later charges). */
export function PriceBreakdown({
  itemPaisa,
  protectionFeePaisa,
  deliveryPaisa,
  deliveryLabel = 'Delivery (from)',
}: {
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryPaisa: number;
  deliveryLabel?: string;
}) {
  const rows = [
    ['Item', itemPaisa],
    ['Buyer protection', protectionFeePaisa],
    [deliveryLabel, deliveryPaisa],
  ] as const;
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between text-muted">
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatNpr(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-border pt-2 text-base font-semibold text-text">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatNpr(itemPaisa + protectionFeePaisa + deliveryPaisa)}</dd>
      </div>
    </dl>
  );
}
