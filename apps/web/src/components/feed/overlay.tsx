'use client';

import { formatNpr } from '@pikzu/contracts';
import clsx from 'clsx';
import { ChevronUp, MessageCircle, Plus, Share, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePlayback } from '@/app/providers';
import { listingHref } from '@/lib/categories';
import { useFollow } from '@/lib/hooks';
import { percentOff, priceNow, saleEndsLabel } from '@/lib/price';
import type { ListingCard } from '@/lib/types';
import { VerifiedBadge } from '../trust';
import { Avatar } from '../ui/avatar';
import { SaveButton } from '../ui/save-button';

const shadow = '[text-shadow:0_1px_10px_rgb(0_0_0/0.55)]';

/** Seller line, title and up to 4 tappable #tags, quiet over the video (Android ClipInfo). */
export function ClipInfo({ card }: { card: ListingCard }) {
  const where =
    card.distanceKm !== undefined ? `· ${card.distanceKm} km` : card.city ? `· ${card.city}` : null;
  return (
    <div className={clsx('space-y-1.5 text-white', shadow)}>
      {card.sponsored && (
        <span className="inline-block rounded-md bg-white/20 px-1.5 py-0.5 text-label">Sponsored</span>
      )}
      <Link href={`/@${card.seller.handle}`} className="flex w-fit items-center gap-1.5 rounded-full py-0.5">
        <span className="text-title-s">@{card.seller.handle}</span>
        {card.seller.verified && <VerifiedBadge size={15} className="fill-white text-black" />}
        {where && <span className="text-body-s text-white/75">{where}</span>}
      </Link>
      <p className="line-clamp-2 max-w-[46ch] text-body-m text-white/95">{card.title}</p>
      {!!card.hashtags?.length && (
        <div className="flex flex-wrap gap-x-2.5">
          {card.hashtags.slice(0, 4).map((tag) => (
            <Link key={tag} href={`/tag/${encodeURIComponent(tag)}`} className="text-title-s hover:underline">
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Glass ProductCard (Android): price + was-price, deal timer or the first public promo code,
 * "Protected · Rs X delivered", and Buy / Reserved / Sold. Tapping the card opens the item.
 */
export function ProductCard({ card, onBuy }: { card: ListingCard; onBuy(): void }) {
  const off = percentOff(card);
  const deal = card.onDeal ? saleEndsLabel(card.saleEndsAt) : null;
  const code = !deal ? card.offers?.[0] : undefined;
  const buyable = card.status === 'active' || Boolean(card.pendingOrderId);
  return (
    <div className="glass flex items-center gap-2.5 rounded-[20px] py-1.5 pl-3.5 pr-1.5">
      <Link
        href={listingHref(card)}
        className="min-w-0 flex-1 py-0.5"
        aria-label={`Details for ${card.title}`}
      >
        <span className="flex items-center gap-1">
          <span className="text-title-m font-extrabold tabular-nums">{formatNpr(priceNow(card))}</span>
          <ChevronUp size={16} className="text-white/70" aria-hidden />
          {off !== null && (
            <>
              <s className="ml-1 text-body-s text-white/65 tabular-nums">
                <span className="sr-only">was </span>
                {formatNpr(card.pricePaisa)}
              </s>
              <span className="text-label text-[var(--pz-color-sale)]">−{off}%</span>
            </>
          )}
        </span>
        {deal ? (
          <span className="block text-label text-[var(--pz-color-sale)]">
            Deal · {deal.replace('Sale ends', 'Ends')}
          </span>
        ) : code ? (
          <span className="block truncate text-label">
            Code {code.code} · {code.label.split(' on ')[0]}
          </span>
        ) : null}
        <span className="flex items-center gap-1 truncate text-body-s text-white/80">
          <ShieldCheck size={12} className="shrink-0 text-[var(--pz-color-protected)]" aria-hidden />
          Protected · {formatNpr(card.totalFromPaisa)} delivered
        </span>
      </Link>
      <button
        type="button"
        onClick={onBuy}
        disabled={!buyable}
        className={clsx(
          'press h-10 shrink-0 rounded-full px-5 text-title-s',
          buyable ? 'bg-accent text-accent-ink' : 'bg-white/15 text-white',
        )}
      >
        {card.pendingOrderId
          ? 'Finish'
          : card.status === 'active'
            ? 'Buy'
            : card.status === 'reserved'
              ? 'Reserved'
              : 'Sold'}
      </button>
    </div>
  );
}

/** Slim right rail: shop (+ follow), save, ask, share, more, sound. Plain icons with shadows. */
export function ActionRail({
  card,
  onAsk,
  onShare,
  more,
  className,
  onSaved,
}: {
  card: ListingCard;
  onSaved?: (saved: boolean) => void;
  onAsk(): void;
  onShare(): void;
  /** The "More" control (a popover on desktop, a sheet trigger on phones). */
  more: ReactNode;
  className?: string;
}) {
  const { muted, setMuted } = usePlayback();
  const follow = useFollow(card.seller.handle, card.seller.following ?? false);
  const canFollow = !follow.following && !card.seller.mine;
  return (
    <div className={clsx('flex w-14 flex-col items-center gap-1.5 text-white', className)}>
      <div className="relative mb-3">
        <Link
          href={`/@${card.seller.handle}`}
          aria-label={`Open @${card.seller.handle}`}
          className="press block"
        >
          <Avatar name={card.seller.displayName} src={card.seller.avatarUrl} size={44} ring />
        </Link>
        <button
          type="button"
          onClick={() => void follow.toggle()}
          aria-label={`Follow @${card.seller.handle}`}
          tabIndex={canFollow ? 0 : -1}
          className={clsx(
            'press absolute -bottom-3 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full bg-[var(--pz-color-danger)] text-white transition-[transform,opacity]',
            canFollow ? 'scale-100 opacity-100' : 'pointer-events-none scale-0 opacity-0',
          )}
          style={{
            transitionDuration: 'var(--pz-spring-heart-dur)',
            transitionTimingFunction: 'var(--pz-spring-heart)',
          }}
        >
          <Plus size={15} strokeWidth={3} aria-hidden />
        </button>
      </div>
      <SaveButton
        listingId={card.id}
        saved={card.saved}
        count={card.saveCount}
        variant="rail"
        onToggled={onSaved}
      />
      <RailButton label="Ask" onClick={onAsk}>
        <MessageCircle size={27} className="fill-white/95" aria-hidden />
      </RailButton>
      <RailButton label="Share" onClick={onShare}>
        <Share size={26} aria-hidden />
      </RailButton>
      {more}
      {card.media && (
        <RailButton label={muted ? 'Unmute' : 'Mute'} hideLabel onClick={() => setMuted(!muted)}>
          {muted ? <VolumeX size={25} aria-hidden /> : <Volume2 size={25} aria-hidden />}
        </RailButton>
      )}
    </div>
  );
}

export function RailButton({
  label,
  onClick,
  children,
  hideLabel = false,
  ...aria
}: {
  label: string;
  onClick(): void;
  children: ReactNode;
  hideLabel?: boolean;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-haspopup'?: 'menu' | 'dialog';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      {...aria}
      className="press flex flex-col items-center drop-shadow-[0_1px_6px_rgb(0_0_0/0.45)]"
    >
      <span className="flex size-11 items-center justify-center">{children}</span>
      {!hideLabel && <span className={clsx('text-label', shadow)}>{label}</span>}
    </button>
  );
}
