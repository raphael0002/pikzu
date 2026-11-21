'use client';

import clsx from 'clsx';
import { Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** A KPI tile: label, big tabular value, optional icon and caption. */
export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'default',
  className,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'accent' | 'protected' | 'progress';
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'flex min-w-0 flex-col justify-between gap-3 rounded-card p-4 sm:p-5',
        tone === 'accent' ? 'bg-accent text-accent-ink' : 'bg-surface shadow-e1',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={clsx('text-label uppercase', tone === 'accent' ? 'text-accent-ink/75' : 'text-muted')}
        >
          {label}
        </span>
        {Icon && (
          <span
            className={clsx(
              'flex size-9 items-center justify-center rounded-full',
              tone === 'accent' && 'bg-ink/10',
              tone === 'default' && 'bg-surface-2',
              tone === 'protected' && 'bg-protected/12 text-protected',
              tone === 'progress' && 'bg-progress/12 text-progress',
            )}
          >
            <Icon size={18} aria-hidden />
          </span>
        )}
      </div>
      <div>
        <p className="text-headline-m tabular-nums">{value}</p>
        {caption && (
          <p className={clsx('mt-0.5 text-body-s', tone === 'accent' ? 'text-accent-ink/75' : 'text-muted')}>
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}

export interface BarPoint {
  /** ISO date (yyyy-mm-dd) or short label. */
  label: string;
  value: number;
}

/**
 * Single-series column chart (Seller hub "Last 14 days"). One hue (secondary: 5.4:1 light,
 * 9.3:1 dark), no legend (the title names it), recessive baseline, hover/focus tooltip per
 * bar, peak labelled directly, and a table view for screen readers and anyone who wants
 * exact numbers.
 */
export function BarChart({
  title,
  data,
  format = (n) => n.toLocaleString('en-IN'),
  height = 180,
}: {
  title: string;
  data: BarPoint[];
  format?: (n: number) => string;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const total = data.reduce((s, d) => s + d.value, 0);
  const short = (l: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(l)
      ? new Date(`${l}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
      : l;

  return (
    <figure className="space-y-3">
      <figcaption className="flex items-center justify-between gap-2">
        <span className="text-body-s text-muted">
          {title} · total <span className="tabular-nums text-text">{format(total)}</span>
        </span>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          aria-pressed={table}
          className="press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-body-s text-muted hover:bg-surface-2 hover:text-text"
        >
          <Table2 size={15} aria-hidden /> {table ? 'Chart' : 'Table'}
        </button>
      </figcaption>

      {table ? (
        <table className="w-full text-body-s">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">{title}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t border-border">
                <td className="py-1.5">{short(d.label)}</td>
                <td className="py-1.5 text-right tabular-nums">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative" onMouseLeave={() => setActive(null)}>
          <div
            role="img"
            aria-label={`${title}: ${data.map((d) => `${short(d.label)} ${format(d.value)}`).join(', ')}`}
            className="flex items-end gap-[3px] border-b border-border sm:gap-1.5"
            style={{ height }}
          >
            {data.map((d, i) => {
              const h = Math.max(d.value > 0 ? 4 : 2, (d.value / max) * (height - 28));
              return (
                <button
                  key={d.label}
                  type="button"
                  tabIndex={0}
                  aria-label={`${short(d.label)}: ${format(d.value)}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="group relative flex h-full flex-1 items-end justify-center outline-none"
                >
                  {i === peak && d.value > 0 && active === null && (
                    <span className="absolute text-label tabular-nums text-text" style={{ bottom: h + 4 }}>
                      {format(d.value)}
                    </span>
                  )}
                  <span
                    className={clsx(
                      'w-full max-w-7 origin-bottom rounded-t-[6px] bg-secondary transition-[opacity,transform] duration-150',
                      active !== null && active !== i ? 'opacity-35' : 'opacity-100',
                      'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary',
                    )}
                    style={{
                      height: h,
                      animation: `rise-in var(--pz-spring-page-dur) var(--pz-spring-page) both`,
                      animationDelay: `${Math.min(i, 12) * 30}ms`,
                    }}
                  />
                </button>
              );
            })}
          </div>
          {active !== null && data[active] && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md bg-ink px-2.5 py-1.5 text-body-s text-white shadow-e2"
              style={{ left: `${((active + 0.5) / data.length) * 100}%` }}
            >
              <span className="block text-white/70">{short(data[active].label)}</span>
              <span className="font-semibold tabular-nums">{format(data[active].value)}</span>
            </div>
          )}
          <div className="mt-1.5 flex justify-between text-label font-normal text-muted">
            <span>{short(data[0]?.label ?? '')}</span>
            <span>{short(data[data.length - 1]?.label ?? '')}</span>
          </div>
        </div>
      )}
    </figure>
  );
}
