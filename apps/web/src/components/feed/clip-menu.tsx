'use client';

import clsx from 'clsx';
import { EyeOff, Heart, LayoutGrid, Maximize, Share, Store, type LucideIcon } from 'lucide-react';
import type { ListingCard } from '@/lib/types';

export type NotInterestedReason = 'item' | 'seller' | 'category';
export const SPEEDS = [0.5, 1, 1.5, 2] as const;

/** The clip menu (Android ClipMenu): speed, clear display, save, share and Not interested. */
export function ClipMenu({
  card,
  rate,
  onRate,
  onClearDisplay,
  onSave,
  onShare,
  onNotInterested,
  close,
}: {
  card: ListingCard;
  rate: number;
  onRate(rate: number): void;
  onClearDisplay(): void;
  onSave(): void;
  onShare(): void;
  onNotInterested(reason: NotInterestedReason): void;
  close(): void;
}) {
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  return (
    <div className="space-y-1 py-1">
      {card.media && (
        <div className="px-2 pb-2">
          <p className="px-1 pb-2 text-title-s">Playback speed</p>
          <div role="radiogroup" aria-label="Playback speed" className="grid grid-cols-4 gap-1.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={rate === s}
                onClick={() => onRate(s)}
                className={clsx(
                  'press h-10 rounded-full text-title-s tabular-nums',
                  rate === s ? 'bg-accent text-accent-ink' : 'bg-surface-2 hover:bg-surface-3',
                )}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      )}
      {card.media && (
        <Row
          icon={Maximize}
          title="Clear display"
          body="Just the video. Tap to bring everything back"
          onClick={run(onClearDisplay)}
        />
      )}
      <Row
        icon={Heart}
        title={card.saved ? 'Remove from saved' : 'Save'}
        body={card.saved ? 'Take it off your saved list' : 'Keep it on your saved list'}
        onClick={run(onSave)}
      />
      <Row icon={Share} title="Share" body="Send it to a chat or another app" onClick={run(onShare)} />
      <hr className="my-1 border-border" />
      <Row
        icon={EyeOff}
        title="Not interested"
        body="Hide this item"
        onClick={run(() => onNotInterested('item'))}
      />
      <Row
        icon={Store}
        title={`Hide @${card.seller.handle}`}
        body="No clips from this shop for a week"
        onClick={run(() => onNotInterested('seller'))}
      />
      <Row
        icon={LayoutGrid}
        title="Fewer like this"
        body="Show less from this category"
        onClick={run(() => onNotInterested('category'))}
      />
    </div>
  );
}

function Row({
  icon: Icon,
  title,
  body,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2"
    >
      <Icon size={20} className="shrink-0 text-muted" aria-hidden />
      <span className="min-w-0">
        <span className="block text-title-s">{title}</span>
        <span className="block text-body-s text-muted">{body}</span>
      </span>
    </button>
  );
}
