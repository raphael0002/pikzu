import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';

interface Priced {
  pricePaisa: number;
  salePricePaisa?: number | null;
}

/** What it costs now: the sale price while a sale runs, otherwise the regular price. */
export const priceNow = (l: Priced) => l.salePricePaisa ?? l.pricePaisa;

/** 20 for a sale 20 % below the regular price; null when there is no sale. Matches the app. */
export function percentOff(l: Priced): number | null {
  const sale = l.salePricePaisa;
  if (sale === null || sale === undefined || sale >= l.pricePaisa) return null;
  return Math.round(((l.pricePaisa - sale) * 100) / l.pricePaisa);
}

/**
 * A listing's price: during a sale the sale price, the regular price struck through and a red
 * "-20%" tag, as in the app. Size "lg" is for the listing page.
 */
export function Price({
  listing,
  size = 'sm',
  className,
}: {
  listing: Priced;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const off = percentOff(listing);
  return (
    <p className={clsx('flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums', className)}>
      <span className={clsx('font-semibold', size === 'lg' ? 'text-2xl font-bold' : 'text-sm')}>
        {formatNpr(priceNow(listing))}
      </span>
      {off !== null && (
        <>
          <s className={clsx('text-muted', size === 'lg' ? 'text-base' : 'text-xs')}>
            <span className="sr-only">was </span>
            {formatNpr(listing.pricePaisa)}
          </s>
          <span className="rounded-md bg-danger px-1.5 text-xs font-bold text-white">-{off}%</span>
        </>
      )}
    </p>
  );
}

/** "Sale ends in 5 h" / "in 2 days"; null when the sale is open-ended or over. */
export function saleEndsLabel(endsAt: string | null | undefined, now = Date.now()): string | null {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return null;
  if (ms < 3_600_000) return `Sale ends in ${Math.max(1, Math.floor(ms / 60_000))} min`;
  if (ms < 86_400_000) return `Sale ends in ${Math.floor(ms / 3_600_000)} h`;
  const days = Math.floor(ms / 86_400_000);
  return `Sale ends in ${days} ${days === 1 ? 'day' : 'days'}`;
}
