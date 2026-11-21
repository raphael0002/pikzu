import clsx from 'clsx';
import { CloudOff, PackageOpen, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Button } from './button';

/** Shimmer block (respects reduced motion via globals.css). */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={clsx('skeleton block rounded-md', className)} style={style} />;
}

/** Deterministic tile heights so skeleton grids look like the real masonry. */
const RATIOS = [1.25, 1.5, 1.33, 1.6, 1.2, 1.45];

export function GridSkeleton({
  count = 10,
  columns = 'masonry',
}: {
  count?: number;
  columns?: 'masonry' | 'rail';
}) {
  if (columns === 'rail') {
    return (
      <div aria-busy className="flex gap-3 overflow-hidden">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="w-40 shrink-0 space-y-2 sm:w-48">
            <Skeleton className="aspect-[4/5] w-full rounded-tile" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-busy
      aria-label="Loading"
      className="columns-2 gap-3 sm:columns-3 lg:columns-4 lg:gap-4 xl:columns-5 2xl:columns-6"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="mb-4 break-inside-avoid space-y-2">
          <Skeleton
            className="w-full rounded-tile"
            style={{ aspectRatio: `1 / ${RATIOS[i % RATIOS.length]}` }}
          />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function ListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul role="status" aria-busy aria-label="Loading" className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-3 rounded-card bg-surface p-3">
          <Skeleton className="size-14 shrink-0 rounded-photo" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-4 w-16" />
        </li>
      ))}
    </ul>
  );
}

export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div role="status" aria-busy aria-label="Loading" className="space-y-5">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full rounded-lg" />
    </div>
  );
}

/** Search / category results: search field, result tabs, filter sidebar and the grid. */
export function ResultsSkeleton() {
  return (
    <div
      role="status"
      aria-busy
      aria-label="Loading"
      className="w-full space-y-5 px-4 pb-12 pt-3 sm:px-6 lg:pt-8"
    >
      <Skeleton className="h-12 w-full rounded-lg" />
      <div className="flex gap-6 border-b border-border pb-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-6 w-20" />
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[312px_minmax(0,1fr)]">
        <div className="hidden space-y-3 lg:block">
          <Skeleton className="h-8 w-40" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2.5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <div className="flex justify-between">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="hidden h-10 w-44 lg:block" />
          </div>
          <GridSkeleton count={12} />
        </div>
      </div>
    </div>
  );
}

/** Orders: title, two stat cards and order rows. */
export function OrdersSkeleton() {
  return (
    <div
      role="status"
      aria-busy
      aria-label="Loading"
      className="w-full space-y-6 px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pt-8"
    >
      <div className="flex items-end justify-between">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-11 w-44 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
      </div>
      <ListRowsSkeleton rows={5} />
    </div>
  );
}

/** One order / item detail: status card, then two side-by-side cards. */
export function DetailSkeleton() {
  return (
    <div
      role="status"
      aria-busy
      aria-label="Loading"
      className="mx-auto w-full max-w-4xl space-y-5 px-4 pb-12 pt-4 sm:px-6 lg:pt-6"
    >
      <Skeleton className="h-5 w-28" />
      <div className="space-y-4 rounded-card bg-surface p-5">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-busy aria-label="Loading" className="space-y-4">
      <Skeleton className="h-40 w-full rounded-card" />
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-56 w-full rounded-card" />
    </div>
  );
}

export function PageSkeleton({ title = true, children }: { title?: boolean; children?: ReactNode }) {
  return (
    <div className="w-full space-y-6 px-4 pb-10 pt-5 sm:px-6 lg:pt-8">
      {title && <Skeleton className="h-9 w-56" />}
      {children ?? <GridSkeleton />}
    </div>
  );
}

/**
 * Empty / zero state with the rotating prism cookie (24 s; still under reduced motion).
 * Always says what to do next.
 */
export function EmptyState({
  title,
  body,
  icon: Icon = PackageOpen,
  action,
  className,
  compact = false,
}: {
  title: string;
  body?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={clsx(
        'flex animate-rise-in flex-col items-center justify-center gap-3 px-6 text-center',
        compact ? 'py-10' : 'min-h-[50dvh] py-16',
        className,
      )}
    >
      <div className="relative mb-2 flex size-24 items-center justify-center">
        <span className="prism cookie absolute inset-0 animate-spin-slow opacity-90" aria-hidden />
        <Icon size={34} strokeWidth={1.75} className="relative text-ink" aria-hidden />
      </div>
      <h2 className="text-title-l">{title}</h2>
      {body && <p className="measure max-w-sm text-body-m text-muted">{body}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Load failure with a recovery path. */
export function ErrorState({
  title = "Couldn't load this",
  body = 'Check your connection and try again.',
  onRetry,
  compact = false,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  return (
    <EmptyState
      icon={CloudOff}
      title={title}
      body={body}
      compact={compact}
      action={
        onRetry && (
          <Button variant="tonal" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    />
  );
}

/** Signed-out state for account pages: never a blank 401. */
export function SignInPrompt({
  title,
  body,
  next,
  icon,
}: {
  title: string;
  body: string;
  next: string;
  icon?: LucideIcon;
}) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      body={body}
      action={
        <>
          <a
            href={`/sign-in?next=${encodeURIComponent(next)}`}
            className="press inline-flex h-12 items-center rounded-full bg-accent px-6 text-title-s text-accent-ink"
          >
            Sign in
          </a>
          <a
            href="/sign-up"
            className="press inline-flex h-12 items-center rounded-full bg-surface-2 px-6 text-title-s"
          >
            Create account
          </a>
        </>
      }
    />
  );
}
