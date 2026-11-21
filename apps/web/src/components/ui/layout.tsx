import clsx from 'clsx';
import type { ReactNode } from 'react';

export function Card({
  children,
  className,
  as: Tag = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'li';
}) {
  return <Tag className={clsx('rounded-card bg-surface p-5 shadow-e1', className)}>{children}</Tag>;
}

/** A page column with its title. `wide` for grids; default is a readable form column. */
export function Page({
  title,
  subtitle,
  actions,
  children,
  wide = false,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'mx-auto w-full space-y-6 px-4 pb-10 pt-5 sm:px-6 lg:pt-8',
        wide ? 'max-w-[1600px]' : 'max-w-2xl',
        className,
      )}
    >
      <header className="flex animate-rise-in flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-headline-l">{title}</h1>
          {subtitle && <p className="text-body-m text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  action,
  subtitle,
  id,
}: {
  title: ReactNode;
  action?: ReactNode;
  subtitle?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-headline-s">
          {title}
        </h2>
        {subtitle && <p className="text-body-s text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'success' | 'error' | 'warning';
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded-md px-4 py-3 text-body-m',
        tone === 'info' && 'bg-surface-2 text-text',
        tone === 'success' && 'bg-protected/12 text-protected',
        tone === 'warning' && 'bg-progress/12 text-progress',
        tone === 'error' && 'bg-danger/12 text-danger',
        className,
      )}
    >
      {children}
    </p>
  );
}
