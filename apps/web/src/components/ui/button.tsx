import clsx from 'clsx';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';

export type ButtonVariant =
  | 'marigold'
  | 'primary'
  | 'tonal'
  | 'outline'
  | 'danger'
  | 'ghost'
  | 'glass'
  /** Legacy alias for tonal. */
  | 'secondary';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT: Record<ButtonVariant, string> = {
  // Marigold means "do this": one per screen, always with Ink text (11.95:1).
  marigold: 'bg-accent text-accent-ink hover:brightness-[1.04] hover:shadow-e2',
  primary: 'bg-primary text-bg hover:opacity-90',
  tonal: 'bg-surface-2 text-text hover:bg-surface-3',
  secondary: 'bg-surface-2 text-text hover:bg-surface-3',
  outline: 'border border-border-strong bg-transparent text-text hover:bg-surface-2',
  // Filled danger keeps Ink text in dark (white on red is 3.76:1).
  danger: 'bg-danger/12 text-danger hover:bg-danger/20',
  ghost: 'bg-transparent text-text hover:bg-surface-2',
  glass: 'glass text-white hover:bg-black/55',
};
const SIZE: Record<ButtonSize, string> = {
  sm: 'h-10 px-4 text-title-s gap-1.5',
  md: 'h-12 px-5 text-title-s gap-2',
  lg: 'h-14 px-6 text-title-m gap-2',
};

export function buttonClass(
  variant: ButtonVariant = 'marigold',
  size: ButtonSize = 'md',
  className?: string,
) {
  return clsx(
    'press inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-lg font-semibold',
    'disabled:pointer-events-none disabled:opacity-[0.38] aria-disabled:pointer-events-none aria-disabled:opacity-[0.38]',
    VARIANT[variant],
    SIZE[size],
    className,
  );
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean; icon?: ReactNode };

export function Button({
  variant,
  size,
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & Common) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading ? <Loader2 size={18} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  icon,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & Omit<Common, 'loading'> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <Link {...props} className={buttonClass(variant, size, className)}>
      {icon}
      {children}
    </Link>
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Required: icon-only controls must have an accessible name. */
  label: string;
  variant?: 'plain' | 'tonal' | 'glass' | 'outline';
  size?: 'sm' | 'md';
  children: ReactNode;
};

export function IconButton({
  label,
  variant = 'plain',
  size = 'md',
  className,
  children,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        'press relative inline-flex shrink-0 items-center justify-center rounded-full',
        'disabled:pointer-events-none disabled:opacity-[0.38]',
        size === 'md' ? 'size-11' : 'size-9',
        variant === 'plain' && 'text-text hover:bg-surface-2',
        variant === 'tonal' && 'bg-surface-2 text-text hover:bg-surface-3',
        variant === 'outline' && 'border border-border-strong text-text hover:bg-surface-2',
        variant === 'glass' && 'glass hover:bg-black/55',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** A small count bubble for nav icons (inbox, notifications). */
export function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={clsx(
        'pointer-events-none absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none text-accent-ink tabular-nums animate-heart-pop',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}
