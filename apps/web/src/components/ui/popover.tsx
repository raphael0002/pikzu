'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Anchored popover: click to toggle, closes on outside click, Esc (focus returns to the
 * trigger) and route change via `close()`. Scales in from its corner.
 */
export function Popover({
  trigger,
  children,
  align = 'end',
  side = 'bottom',
  className,
  label,
}: {
  trigger: (props: {
    open: boolean;
    toggle(): void;
    'aria-expanded': boolean;
    'aria-controls': string;
    'aria-haspopup': 'menu' | 'dialog';
  }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  className?: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector<HTMLElement>('[aria-controls]')?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      {trigger({
        open,
        toggle: () => setOpen((o) => !o),
        'aria-expanded': open,
        'aria-controls': id,
        'aria-haspopup': 'menu',
      })}
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={label}
          className={clsx(
            'absolute z-40 min-w-56 animate-scale-in overflow-hidden rounded-2xl border border-border bg-surface p-1.5 text-text shadow-e3',
            align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
            side === 'bottom' ? 'top-[calc(100%+8px)]' : 'bottom-[calc(100%+8px)]',
            className,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const itemClass = (danger?: boolean, active?: boolean) =>
  clsx(
    'press flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-body-m',
    danger ? 'text-danger hover:bg-danger/10' : 'hover:bg-surface-2',
    active && 'bg-surface-2 font-semibold',
  );

export function MenuItem({
  icon,
  children,
  onClick,
  href,
  danger,
  active,
  trailing,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  active?: boolean;
  trailing?: ReactNode;
}) {
  const inner = (
    <>
      {icon && <span className="flex w-5 justify-center text-muted [&>svg]:size-[18px]">{icon}</span>}
      <span className="flex-1">{children}</span>
      {trailing}
    </>
  );
  return href ? (
    <Link href={href} onClick={onClick} className={itemClass(danger, active)}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={itemClass(danger, active)}>
      {inner}
    </button>
  );
}

export const MenuDivider = () => <hr className="my-1.5 border-border" />;
