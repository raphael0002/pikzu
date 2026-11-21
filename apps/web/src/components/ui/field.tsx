'use client';

import clsx from 'clsx';
import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

const control =
  'w-full rounded-md border border-border-strong bg-surface px-3.5 text-body-l text-text outline-none transition-[border-color,box-shadow] duration-150 ease-enter placeholder:text-muted focus:border-secondary focus:ring-2 focus:ring-secondary/25 aria-invalid:border-danger disabled:opacity-60';

interface FieldChrome {
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Shown after the label, e.g. a character counter. */
  trailing?: ReactNode;
  className?: string;
}

function Chrome({
  id,
  label,
  hint,
  error,
  trailing,
  className,
  children,
}: FieldChrome & { id: string; children: ReactNode }) {
  return (
    <div className={clsx('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-title-s text-text">
          {label}
        </label>
        {trailing && <span className="text-body-s text-muted tabular-nums">{trailing}</span>}
      </div>
      {children}
      {error ? (
        <p id={`${id}-msg`} role="alert" className="text-body-s text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-body-s text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  trailing,
  className,
  prefix,
  end,
  id: idProp,
  ...props
}: InputHTMLAttributes<HTMLInputElement> &
  FieldChrome & {
    prefix?: string;
    /** A control inside the input's right edge, e.g. a show-password eye. */
    end?: ReactNode;
  }) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <Chrome id={id} {...{ label, hint, error, trailing, className }}>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">
            {prefix}
          </span>
        )}
        <input
          id={id}
          {...props}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={clsx(control, 'h-12', prefix && 'pl-10', end && 'pr-12')}
        />
        {end && <span className="absolute inset-y-0 right-0 flex items-center">{end}</span>}
      </div>
    </Chrome>
  );
}

export function TextArea({
  label,
  hint,
  error,
  trailing,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldChrome) {
  const id = useId();
  return (
    <Chrome id={id} {...{ label, hint, error, trailing, className }}>
      <textarea
        id={id}
        rows={4}
        {...props}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={clsx(control, 'min-h-28 resize-y py-3')}
      />
    </Chrome>
  );
}

const CHEVRON =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237d7c84' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

export function Select({
  label,
  hint,
  error,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & FieldChrome) {
  const id = useId();
  return (
    <Chrome id={id} {...{ label, hint, error, className }}>
      <select
        id={id}
        {...props}
        aria-invalid={Boolean(error) || undefined}
        className={clsx(
          control,
          'h-12 appearance-none bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10',
        )}
        style={{ backgroundImage: CHEVRON }}
      >
        {children}
      </select>
    </Chrome>
  );
}

/** An M3 switch: a real checkbox with role=switch; the thumb grows when on (spring-tab). */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange(next: boolean): void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-title-s">{label}</span>
        {description && <span className="block text-body-s text-muted">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-8 w-[52px] rounded-full border-2 border-border-strong bg-surface-2 transition-colors duration-150 peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-secondary peer-disabled:opacity-40" />
        <span
          className="absolute left-2 top-2 size-4 rounded-full bg-muted transition-all peer-checked:left-[26px] peer-checked:top-1 peer-checked:size-6 peer-checked:bg-ink"
          style={{
            transitionDuration: 'var(--pz-spring-tab-dur)',
            transitionTimingFunction: 'var(--pz-spring-tab)',
          }}
        />
      </span>
    </label>
  );
}
