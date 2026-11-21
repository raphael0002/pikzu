'use client';

import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';
import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  compactCount,
  compactNpr,
  countdown,
  percentOff,
  priceNow,
  saleEndsLabel,
  type Priced,
} from '@/lib/price';

export { compactCount, compactNpr, countdown, percentOff, priceNow, saleEndsLabel };

const SIZES = {
  sm: { now: 'text-title-s', was: 'text-body-s' },
  md: { now: 'text-title-m', was: 'text-body-s' },
  lg: { now: 'text-headline-m', was: 'text-body-l' },
} as const;

/**
 * A listing's price: during a sale the sale price in the sale colour, the regular price struck
 * through and "−20%", as in the app.
 */
export function Price({
  listing,
  size = 'sm',
  className,
}: {
  listing: Priced;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const off = percentOff(listing);
  return (
    <p className={clsx('flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums', className)}>
      <span className={clsx('font-bold', SIZES[size].now, off !== null && 'text-sale')}>
        {formatNpr(priceNow(listing))}
      </span>
      {off !== null && (
        <>
          <WasPrice paisa={listing.pricePaisa} className={SIZES[size].was} />
          <span className={clsx('font-bold text-sale', SIZES[size].was)}>−{off}%</span>
        </>
      )}
    </p>
  );
}

export function WasPrice({ paisa, className }: { paisa: number; className?: string }) {
  return (
    <s className={clsx('text-muted decoration-1', className)}>
      <span className="sr-only">was </span>
      {formatNpr(paisa)}
    </s>
  );
}

/** The current time, ticking every `every` ms while active. */
export function useNow(active = true, every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [active, every]);
  return now;
}

/** "Deal · Ends in 5h 12m" with a live countdown (sale colour + icon, never colour alone). */
export function DealTimer({
  endsAt,
  className,
  compact = false,
}: {
  endsAt: string | null | undefined;
  className?: string;
  compact?: boolean;
}) {
  const end = endsAt ? new Date(endsAt).getTime() : 0;
  const now = useNow(Boolean(endsAt), end - Date.now() < 3_600_000 ? 1000 : 30_000);
  if (!endsAt || end <= now) return null;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 font-semibold tabular-nums text-sale',
        compact ? 'text-label' : 'text-body-s',
        className,
      )}
    >
      <Timer size={compact ? 12 : 14} aria-hidden />
      {compact ? countdown(end - now) : `Deal · Ends in ${countdown(end - now)}`}
    </span>
  );
}
