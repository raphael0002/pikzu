/**
 * Pikzu admin kit: thin, opinionated wrappers over shadcn/ui (components/ui/*), so pages get
 * one consistent API (tones, loading buttons, labelled fields, status pills) on shadcn parts.
 */
import { AlertCircle, CheckCircle2, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { Alert as UiAlert, AlertDescription } from '@/components/ui/alert';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Button as UiButton } from '@/components/ui/button';
import {
  Card as UiCard,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input as UiInput } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton as UiSkeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { Textarea as UiTextarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

const VARIANT = {
  primary: 'default',
  secondary: 'outline',
  ghost: 'ghost',
  danger: 'destructive',
  success: 'secondary',
} as const;

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  className,
  children,
  disabled,
  ...props
}: ComponentProps<'button'> & {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <UiButton
      type="button"
      {...props}
      variant={VARIANT[variant]}
      size={size === 'md' ? 'lg' : 'sm'}
      disabled={disabled || loading}
      className={cn(
        size === 'md' && 'h-9 px-3.5',
        variant === 'success' && 'bg-protected/15 text-protected hover:bg-protected/25',
        className,
      )}
    >
      {loading ? <Spinner /> : Icon && <Icon aria-hidden />}
      {children}
    </UiButton>
  );
}

/** Icon-only button with a tooltip (the label is also its accessible name). */
export function IconButton({
  label,
  icon: Icon,
  className,
  ...props
}: ComponentProps<'button'> & { label: string; icon: LucideIcon }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <UiButton
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={label}
          {...props}
          className={cn('text-muted-foreground hover:text-foreground', className)}
        >
          <Icon className="size-[18px]" aria-hidden />
        </UiButton>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <UiInput {...props} className={cn('h-9', className)} />;
}

/** Native select (keyboard and mobile friendly), styled by shadcn. */
export function Select({ className, children, size: _size, ...props }: ComponentProps<'select'>) {
  return (
    <NativeSelect {...props} className={cn('h-9', className)}>
      {children}
    </NativeSelect>
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <UiTextarea {...props} className={cn('min-h-20', className)} />;
}

/** Label + control + hint/error. Pass a control as children, or input props for a text input. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
  ...props
}: ComponentProps<'input'> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  children?: ReactNode;
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-medium">{label}</span>
      {children ?? <Input {...props} aria-invalid={Boolean(error) || undefined} />}
      {hint && !error && <span className="text-xs text-muted-foreground">{hint}</span>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange(next: boolean): void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <UiSwitch
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      aria-label={label}
      className="data-[state=checked]:bg-protected"
    />
  );
}

export function Card({
  children,
  className,
  title,
  description,
  actions,
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  padded?: boolean;
}) {
  return (
    <UiCard className={cn('gap-4 py-4 sm:py-5', !padded && 'gap-0 py-0', className)}>
      {(title || actions) && (
        <CardHeader className={cn('px-4 sm:px-5', !padded && 'pt-4 sm:pt-5')}>
          {title && <CardTitle>{title}</CardTitle>}
          {description && <CardDescription>{description}</CardDescription>}
          {actions && <CardAction className="flex flex-wrap items-center gap-2">{actions}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn('px-4 sm:px-5', !padded && 'p-0')}>{children}</CardContent>
    </UiCard>
  );
}

/** Page header: title, description and primary actions. Pages are full width. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-heading text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const ALERT_ICON = { info: Info, success: CheckCircle2, warning: TriangleAlert, error: AlertCircle };

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'success' | 'error' | 'warning';
  children: ReactNode;
}) {
  const Icon = ALERT_ICON[tone];
  return (
    <UiAlert
      role={tone === 'error' ? 'alert' : 'status'}
      variant={tone === 'error' ? 'destructive' : 'default'}
      className={cn(
        tone === 'success' && 'border-protected/30 bg-protected/10 text-protected',
        tone === 'warning' && 'border-progress/30 bg-progress/10 text-progress',
        tone === 'error' && 'border-destructive/30 bg-destructive/10',
      )}
    >
      <Icon />
      <AlertDescription
        className={cn(tone === 'success' && 'text-protected/90', tone === 'warning' && 'text-progress/90')}
      >
        {children}
      </AlertDescription>
    </UiAlert>
  );
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'violet';

const TONE: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  success: 'bg-protected/15 text-protected',
  warning: 'bg-progress/15 text-progress',
  danger: 'bg-destructive/15 text-destructive',
  info: 'bg-sky/15 text-sky',
  accent: 'bg-primary/15 text-primary',
  violet: 'bg-lilac/15 text-lilac',
};

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
}) {
  return (
    <UiBadge variant="secondary" className={cn('h-6 gap-1.5 px-2.5', TONE[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </UiBadge>
  );
}

/** Status pill from a raw enum value ("PAID_HELD" → "Paid held"), tone looked up by value. */
export function StatusPill({ value, tones }: { value: string; tones?: Record<string, Tone> }) {
  const tone = tones?.[value] ?? guessTone(value);
  const label = value
    .replace(/[_.]/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}

function guessTone(value: string): Tone {
  const v = value.toLowerCase();
  if (/(fail|reject|cancel|ban|suspend|dispute|refunded|removed|taken|overdue|expired)/.test(v))
    return 'danger';
  if (/(pending|review|waiting|open|processing|flagged|progress|transit|held)/.test(v)) return 'warning';
  if (/(paid|active|approved|verified|released|delivered|resolved|done|live|complete|on)/.test(v))
    return 'success';
  return 'neutral';
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty className="py-12">
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {body && <EmptyDescription>{body}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <UiSkeleton className={className} style={style} />;
}

/** Key/value details for sheets: a two-column grid of labelled cells (one column on phones). */
export function DetailList({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-2">
      {items.map(([k, v], i) => (
        <div
          key={i}
          className={cn(
            'min-w-0 space-y-1 border-b px-4 py-3',
            // Last row (one or two cells) has no bottom border.
            i === items.length - 1 && 'border-b-0',
            i === items.length - 2 && items.length % 2 === 0 && 'sm:border-b-0',
            i % 2 === 0 && 'sm:border-r',
            i % 2 === 0 && i === items.length - 1 && 'sm:col-span-2 sm:border-r-0',
          )}
        >
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="break-words text-sm font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="mb-2.5 mt-7 text-xs font-semibold uppercase tracking-wider text-muted-foreground first:mt-0">
      {children}
    </h3>
  );
}
