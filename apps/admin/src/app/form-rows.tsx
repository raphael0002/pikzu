import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Full-width bordered row: label (and optional hint) on the left, a Switch on the right. */
export function SwitchRow({
  label,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-h-11 w-full items-center justify-between gap-4 rounded-control border border-border px-3 py-2',
        className,
      )}
    >
      <div className="min-w-0 text-sm">
        <p className="font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

/** Buttons that act on the fields above them: own row, right-aligned, full width on phones. */
export function FormActions({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto',
        className,
      )}
    >
      {children}
    </div>
  );
}
