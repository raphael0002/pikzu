'use client';

import clsx from 'clsx';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

/** Arrow / Home / End move between tabs (roving tabindex, WAI-ARIA tabs pattern). */
function useTabKeys<T extends string>(items: TabItem<T>[], value: T, onChange: (v: T) => void) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex((t) => t.value === value);
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else return;
    e.preventDefault();
    onChange(items[next]!.value);
    (e.currentTarget.querySelectorAll('[role=tab]')[next] as HTMLElement | undefined)?.focus();
  };
}

/** Slides an indicator under/behind the active tab with transform only (spring-tab). */
function useIndicator(value: string) {
  const list = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = list.current?.querySelector<HTMLElement>('[aria-selected=true]');
      if (el) setBox({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (list.current) ro.observe(list.current);
    return () => ro.disconnect();
  }, [value]);
  return { list, box };
}

const springTab = {
  transitionProperty: 'transform, width',
  transitionDuration: 'var(--pz-spring-tab-dur)',
  transitionTimingFunction: 'var(--pz-spring-tab)',
};

/** Feed-style tabs: text with an animated underline. `onDark` for video surfaces. */
export function TabsUnderline<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
  onDark = false,
  stretch = false,
}: {
  items: TabItem<T>[];
  value: T;
  onChange(v: T): void;
  label: string;
  className?: string;
  onDark?: boolean;
  /** Equal-width tabs across the full row with a hairline under it (search result types). */
  stretch?: boolean;
}) {
  const { list, box } = useIndicator(value);
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={useTabKeys(items, value, onChange)}
      className={clsx('relative flex items-center', !stretch && 'gap-1', className)}
    >
      {items.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={clsx(
              'press h-11 px-3 text-title-m transition-colors',
              stretch && 'h-12 min-w-0 flex-1 px-1 text-title-s sm:px-3 sm:text-title-m',
              onDark
                ? on
                  ? 'text-white'
                  : 'text-white/65 hover:text-white'
                : on
                  ? 'text-text'
                  : 'text-muted hover:text-text',
              onDark && '[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className="ml-1 text-body-s text-muted tabular-nums">{t.count}</span>
            )}
          </button>
        );
      })}
      {box && (
        <span
          aria-hidden
          className={clsx(
            'absolute left-0 h-[3px] rounded-full',
            stretch ? '-bottom-px' : 'bottom-0.5',
            onDark ? 'bg-white' : 'bg-accent',
          )}
          style={{ ...springTab, width: box.w - 24, transform: `translateX(${box.x + 12}px)` }}
        />
      )}
    </div>
  );
}

/** Pill segmented control (Buying | Selling, Top · Shops · Videos). */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
  stretch = false,
}: {
  items: TabItem<T>[];
  value: T;
  onChange(v: T): void;
  label: string;
  className?: string;
  stretch?: boolean;
}) {
  const { list, box } = useIndicator(value);
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={useTabKeys(items, value, onChange)}
      className={clsx(
        'relative inline-flex rounded-lg bg-surface-2 p-1',
        stretch && 'flex w-full',
        className,
      )}
    >
      {box && (
        <span
          aria-hidden
          className="absolute left-0 top-1 bottom-1 rounded-md bg-surface shadow-e1 dark:bg-surface-3"
          style={{ ...springTab, width: box.w, transform: `translateX(${box.x}px)` }}
        />
      )}
      {items.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={clsx(
              'press relative z-10 h-9 rounded-md px-4 text-title-s whitespace-nowrap transition-colors',
              stretch && 'flex-1',
              on ? 'text-text' : 'text-muted hover:text-text',
            )}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && (
              <span className="ml-1.5 rounded-full bg-accent px-1.5 text-label text-accent-ink tabular-nums">
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
