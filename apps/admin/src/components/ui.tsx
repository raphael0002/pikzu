import clsx from 'clsx';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

export function Button({
  variant = 'primary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  return (
    <button
      {...props}
      className={clsx(
        'tap inline-flex items-center justify-center gap-2 rounded-card px-5 font-semibold transition-opacity disabled:opacity-50',
        variant === 'primary' && 'bg-accent text-accent-ink hover:opacity-90',
        variant === 'secondary' && 'bg-surface-2 text-text hover:bg-border',
        variant === 'danger' && 'bg-danger/15 text-danger hover:bg-danger/25',
        className,
      )}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input
        {...props}
        className="tap w-full rounded-card border border-border bg-surface px-3 outline-none focus:border-accent"
        aria-invalid={Boolean(error)}
      />
      {hint && !error && <span className="block text-xs text-muted">{hint}</span>}
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx('rounded-card bg-surface p-4', className)}>{children}</section>;
}

export function Page({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={clsx('mx-auto space-y-5 px-4 py-6', wide ? 'max-w-5xl' : 'max-w-xl')}>
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </div>
  );
}

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'success' | 'error';
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx(
        'rounded-card px-4 py-3 text-sm',
        tone === 'info' && 'bg-surface-2',
        tone === 'success' && 'bg-protected/15 text-protected',
        tone === 'error' && 'bg-danger/15 text-danger',
      )}
    >
      {children}
    </p>
  );
}
