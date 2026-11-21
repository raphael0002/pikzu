'use client';

import clsx from 'clsx';
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Skeleton } from './kit';

/** Series colours: marigold, sky, lilac, green, pink, orange (the --chart-* tokens + extras). */
export const SERIES = [
  '#FFC929',
  '#9FD3FF',
  '#B9A7FF',
  '#12B76A',
  '#FFB3D9',
  '#F79009',
  '#6E56CF',
  '#A3A3AD',
];

export interface SeriesDef {
  key: string;
  name: string;
  color?: string;
}

/** Trends over days on shadcn ChartContainer: area (default) or bars. */
export function TrendChart<T extends Record<string, unknown>>({
  data,
  x,
  series,
  format = (v) => v.toLocaleString(),
  formatX = (v) => v,
  height = 260,
  kind = 'area',
}: {
  data: T[] | undefined;
  x: keyof T & string;
  series: SeriesDef[];
  format?(v: number, name: string): string;
  formatX?(v: string): string;
  height?: number;
  kind?: 'area' | 'bar';
}) {
  if (!data) return <Skeleton className="w-full" style={{ height }} />;
  const config: ChartConfig = Object.fromEntries(
    series.map((s, i) => [s.key, { label: s.name, color: s.color ?? SERIES[i] }]),
  );
  const axes = (
    <>
      <CartesianGrid vertical={false} strokeDasharray="3 3" />
      <XAxis
        dataKey={x as never}
        tickLine={false}
        axisLine={false}
        tickMargin={8}
        minTickGap={24}
        tickFormatter={formatX}
      />
      <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => compact(v)} />
      <ChartTooltip
        cursor={kind === 'bar' ? { fill: 'var(--muted)', opacity: 0.4 } : true}
        content={
          <ChartTooltipContent
            labelFormatter={(l) => formatX(String(l))}
            formatter={(value, name, item) => (
              <div className="flex w-full items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
                <span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span>
                <span className="ml-auto font-mono font-medium tabular-nums text-foreground">
                  {format(Number(value), String(config[String(name)]?.label ?? name))}
                </span>
              </div>
            )}
          />
        }
      />
    </>
  );
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      {kind === 'area' ? (
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={`var(--color-${s.key})`} stopOpacity={0.35} />
                <stop offset="100%" stopColor={`var(--color-${s.key})`} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {axes}
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              stroke={`var(--color-${s.key})`}
              strokeWidth={2}
              fill={`url(#g-${s.key})`}
              animationDuration={700}
            />
          ))}
        </AreaChart>
      ) : (
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          {axes}
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              fill={`var(--color-${s.key})`}
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              animationDuration={700}
            />
          ))}
        </BarChart>
      )}
    </ChartContainer>
  );
}

/** Donut (shadcn ChartContainer) with centre total and a legend with shares. */
export function Donut({
  data,
  format = (v) => v.toLocaleString(),
  centerLabel,
}: {
  data: { name: string; value: number }[] | undefined;
  format?(v: number): string;
  centerLabel?: string;
}) {
  if (!data) return <Skeleton className="h-48 w-full" />;
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total)
    return <p className="py-10 text-center text-sm text-muted-foreground">No data in this period.</p>;
  const config: ChartConfig = Object.fromEntries(
    data.map((d, i) => [d.name, { label: d.name, color: SERIES[i % SERIES.length] }]),
  );
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative size-44 shrink-0">
        <ChartContainer config={config} className="aspect-square size-44">
          <PieChart>
            <ChartTooltip
              content={
                <ChartTooltipContent
                  hideLabel
                  nameKey="name"
                  formatter={(v, n) => `${n}: ${format(Number(v))}`}
                />
              }
            />
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="none"
              animationDuration={700}
            >
              {data.map((d, i) => (
                <Cell key={d.name} fill={SERIES[i % SERIES.length]} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold tabular-nums">{format(total)}</span>
          {centerLabel && <span className="text-xs text-muted-foreground">{centerLabel}</span>}
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2 text-sm">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span
              className="size-2.5 shrink-0 rounded-sm"
              style={{ background: SERIES[i % SERIES.length] }}
            />
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            <span className="tabular-nums text-muted-foreground">
              {((d.value / total) * 100).toFixed(0)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal share bars (top categories etc.). */
export function RankBars({
  data,
  format = (v) => v.toLocaleString(),
}: {
  data: { name: string; value: number; sub?: string }[] | undefined;
  format?(v: number): string;
}) {
  if (!data) return <Skeleton className="h-48 w-full" />;
  if (!data.length)
    return <p className="py-10 text-center text-sm text-muted-foreground">No data in this period.</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ul className="space-y-3">
      {data.map((d, i) => (
        <li key={d.name} className="text-sm">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{d.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {format(d.value)}
              {d.sub && <span className="ml-1 text-xs">· {d.sub}</span>}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full origin-left animate-[grow_700ms_var(--pz-ease-enter)_both] rounded-full"
              style={{
                width: `${(d.value / max) * 100}%`,
                background: SERIES[i % SERIES.length],
                animationDelay: `${i * 50}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const w = 100;
  const h = 32;
  const pts = values.map(
    (v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * h}`,
  );
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-8 w-24" aria-hidden>
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** KPI tile: value, change vs previous period, sparkline. */
export function StatCard({
  label,
  value,
  icon: Icon,
  delta,
  hint,
  trend,
  color = SERIES[0]!,
  href,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  /** Fraction change vs previous period (0.12 = +12%). */
  delta?: number | null;
  hint?: ReactNode;
  trend?: number[];
  color?: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon && (
          <span
            className="flex size-8 items-center justify-center rounded-lg"
            style={{ background: `${color}1f`, color }}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-2xl font-bold tabular-nums tracking-tight">{value}</p>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            {delta !== undefined && delta !== null && Number.isFinite(delta) && (
              <span
                className={clsx(
                  'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium',
                  delta >= 0 ? 'bg-protected/15 text-protected' : 'bg-danger/15 text-danger',
                )}
              >
                {delta >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                {Math.abs(delta * 100).toFixed(0)}%
              </span>
            )}
            {hint}
          </div>
        </div>
        {trend && (
          <span className="hidden sm:block">
            <Sparkline values={trend} color={color} />
          </span>
        )}
      </div>
    </>
  );
  const cls =
    'block rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition hover:border-border-strong';
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function compact(v: number) {
  return Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}
