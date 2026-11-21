'use client';

import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Filter / choice chip. Selected chips fill with Ink (light) or Text (dark) and show a check. */
export function Chip({
  selected = false,
  icon,
  onRemove,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean;
  icon?: ReactNode;
  /** Shows an × that calls this (applied-filter chips). */
  onRemove?: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      {...props}
      className={clsx(
        'press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-title-s whitespace-nowrap',
        selected
          ? 'border-transparent bg-primary text-bg'
          : 'border-border-strong/60 bg-surface text-text hover:bg-surface-2',
        className,
      )}
    >
      {selected && !icon && !onRemove ? (
        <Check size={16} aria-hidden className="-ml-1 animate-heart-pop" />
      ) : (
        icon
      )}
      {children}
      {onRemove && (
        <span
          role="button"
          tabIndex={-1}
          aria-label="Remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="-mr-1.5 ml-0.5 flex size-6 items-center justify-center rounded-full hover:bg-black/10"
        >
          <X size={14} aria-hidden />
        </span>
      )}
    </button>
  );
}

/** A single-row, swipeable strip of chips (wraps on desktop when `wrap`). */
export function ChipRow({
  children,
  wrap = false,
  className,
  label,
  bleed = true,
}: {
  children: ReactNode;
  /** Scroll edge to edge past the page padding (off inside overlays). */
  bleed?: boolean;
  wrap?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx(
        'flex gap-2',
        wrap
          ? 'flex-wrap'
          : bleed
            ? 'scrollbar-none -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6'
            : 'scrollbar-none overflow-x-auto',
        className,
      )}
    >
      {children}
    </div>
  );
}
