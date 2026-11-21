'use client';

import clsx from 'clsx';
import { Heart } from 'lucide-react';
import { useState } from 'react';
import { useSave } from '@/lib/hooks';
import { compactCount } from '../price';

/**
 * Heart that pops (spring-heart, 1.35×) on save. `variant`: `tile` (small glass dot on photos),
 * `rail` (feed right rail: icon over count), `button` (tonal icon button).
 */
export function SaveButton({
  listingId,
  saved,
  count,
  variant = 'tile',
  className,
  onToggled,
}: {
  listingId: string;
  saved: boolean;
  count?: number;
  variant?: 'tile' | 'rail' | 'button';
  className?: string;
  onToggled?: (saved: boolean) => void;
}) {
  const s = useSave(listingId, { saved, count });
  const [pop, setPop] = useState(0);
  const click = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!s.saved) setPop((n) => n + 1);
    // Not `onToggled?.(await s.toggle())`: an optional call skips its arguments when unset.
    const next = await s.toggle();
    onToggled?.(next);
  };
  const heart = (
    <Heart
      key={pop}
      size={variant === 'rail' ? 30 : variant === 'tile' ? 18 : 20}
      strokeWidth={variant === 'rail' ? 2 : 2.2}
      aria-hidden
      className={clsx(
        s.saved ? 'fill-heart text-heart' : variant === 'button' ? 'text-text' : 'text-white',
        pop > 0 && s.saved && 'animate-heart-pop',
        variant === 'rail' && 'drop-shadow-[0_1px_6px_rgb(0_0_0/0.45)]',
      )}
    />
  );
  const label = s.saved ? 'Remove from saved' : 'Save';
  if (variant === 'rail') {
    return (
      <button
        type="button"
        onClick={click}
        aria-pressed={s.saved}
        aria-label={label}
        className={clsx('press flex flex-col items-center gap-0.5 text-white', className)}
      >
        <span className="flex size-12 items-center justify-center">{heart}</span>
        <span className="text-label tabular-nums [text-shadow:0_1px_6px_rgb(0_0_0/0.5)]">
          {compactCount(s.count)}
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={click}
      aria-pressed={s.saved}
      aria-label={label}
      className={clsx(
        'press flex items-center justify-center rounded-full',
        variant === 'tile'
          ? "glass relative size-9 before:absolute before:-inset-1.5 before:content-['']"
          : 'size-11 bg-surface-2 hover:bg-surface-3',
        className,
      )}
    >
      {heart}
    </button>
  );
}
