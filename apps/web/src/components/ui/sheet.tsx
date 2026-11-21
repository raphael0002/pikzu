'use client';

import clsx from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Button, IconButton } from './button';

type Placement = 'auto' | 'bottom' | 'center' | 'side';

const WIDTH = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-5xl' } as const;

/**
 * Modal surface built on native <dialog> (top layer, focus trap, Esc, inert page for free).
 * `auto`: bottom sheet on phones, centred dialog from 640 px. `side`: right panel.
 * Sheets rise with spring-sheet, leave in 240 ms ease-exit, and drag down to dismiss.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  placement = 'auto',
  size = 'md',
  className,
  hideTitle = false,
}: {
  open: boolean;
  onClose(): void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  placement?: Placement;
  size?: keyof typeof WIDTH;
  className?: string;
  hideTitle?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const t = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, 240);
    return () => clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    const d = ref.current;
    if (!d || !mounted) return;
    if (!d.open) d.showModal();
    const root = document.documentElement;
    const prev = root.style.overflow;
    const prevPad = root.style.paddingRight;
    // Hiding the scrollbar would widen the page by its width: pad that back so nothing shifts.
    const bar = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (bar > 0) root.style.paddingRight = `${bar}px`;
    return () => {
      root.style.overflow = prev;
      root.style.paddingRight = prevPad;
      if (d.open) d.close();
    };
  }, [mounted]);

  if (!mounted) return null;

  const bottomOnPhone = placement === 'auto' || placement === 'bottom';
  const canDrag = () =>
    placement === 'bottom' || (placement === 'auto' && !window.matchMedia('(min-width: 640px)').matches);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canDrag() || (e.target as HTMLElement).closest('button')) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.current.style.transition = 'none';
    panel.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    const velocity = d.dy / Math.max(1, performance.now() - d.t);
    panel.current.style.transition = '';
    panel.current.style.transform = '';
    if (d.dy > 120 || velocity > 0.6) onClose();
  };

  const enter = bottomOnPhone
    ? placement === 'auto'
      ? 'animate-sheet-up sm:animate-scale-in'
      : 'animate-sheet-up'
    : placement === 'side'
      ? 'animate-fade-in'
      : 'animate-scale-in';
  const exit = bottomOnPhone
    ? placement === 'auto'
      ? 'translate-y-full sm:translate-y-0 sm:scale-95 sm:opacity-0'
      : 'translate-y-full'
    : placement === 'side'
      ? 'translate-x-full'
      : 'scale-95 opacity-0';

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={clsx(
        'fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-text',
        'backdrop:bg-black/40 backdrop:transition-opacity backdrop:duration-200',
        closing && 'backdrop:opacity-0',
        bottomOnPhone ? 'items-end justify-center' : 'items-center',
        placement === 'auto' && 'sm:items-center sm:p-6',
        placement === 'center' && 'justify-center p-4',
        placement === 'side' && 'items-stretch justify-end',
      )}
    >
      <div
        ref={panel}
        className={clsx(
          'relative flex max-h-[86dvh] w-full flex-col overflow-hidden bg-surface shadow-e3',
          'transition-[transform,opacity] duration-[240ms] ease-exit',
          bottomOnPhone && 'rounded-t-sheet pb-[env(safe-area-inset-bottom)]',
          placement === 'auto' && 'sm:max-h-[min(86dvh,860px)] sm:rounded-sheet sm:pb-0',
          placement === 'center' && 'rounded-sheet',
          placement === 'side' && 'h-dvh max-h-none rounded-l-sheet sm:w-[440px]',
          (placement === 'auto' || placement === 'center') && WIDTH[size],
          closing ? exit : enter,
          className,
        )}
      >
        <div
          className="shrink-0 touch-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {bottomOnPhone && (
            <div className={clsx('flex justify-center pt-2.5', placement === 'auto' && 'sm:hidden')}>
              <span className="h-1.5 w-10 rounded-full bg-border-strong/70" />
            </div>
          )}
          <header
            className={clsx('flex items-start gap-3 px-5 pb-2 pt-3 sm:px-6 sm:pt-5', hideTitle && 'sr-only')}
          >
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-title-l">
                {title}
              </h2>
              {description && <div className="mt-0.5 text-body-m text-muted">{description}</div>}
            </div>
            <IconButton label="Close" variant="tonal" size="sm" onClick={onClose}>
              <X size={18} aria-hidden />
            </IconButton>
          </header>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
        {footer && (
          <footer className="shrink-0 border-t border-border bg-surface px-5 py-3 sm:px-6">{footer}</footer>
        )}
      </div>
    </dialog>
  );
}

/** Confirm before destructive or money actions. `danger` styles the confirm as destructive. */
export function Confirm({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  children,
}: {
  open: boolean;
  onClose(): void;
  onConfirm(): void;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} description={body} size="sm">
      {children}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="tonal" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button
          variant="marigold"
          loading={loading}
          onClick={onConfirm}
          // Filled danger keeps Ink text: white on red fails contrast in dark.
          className={danger ? '!bg-danger !text-ink' : undefined}
        >
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}
