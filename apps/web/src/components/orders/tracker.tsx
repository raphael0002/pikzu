import clsx from 'clsx';
import { Check } from 'lucide-react';
import { trackerLabels, trackerStep } from '@/lib/order-states';

/** 5-pill mini tracker for order cards. */
export function MiniTracker({ state, paymentMethod }: { state: string; paymentMethod?: string }) {
  const step = trackerStep(state, paymentMethod);
  const labels = trackerLabels(paymentMethod);
  return (
    <div
      className="flex gap-1"
      role="img"
      aria-label={step >= 0 ? `Step ${step + 1} of 5: ${labels[step]}` : 'Not started'}
    >
      {labels.map((l, i) => (
        <span
          key={l}
          className={clsx(
            'h-1.5 flex-1 rounded-full transition-colors duration-300',
            i < step || (i === step && step === 4)
              ? 'bg-protected'
              : i === step
                ? 'bg-accent'
                : 'bg-surface-3',
          )}
        />
      ))}
    </div>
  );
}

/** Detail tracker: Paid → Packed → Shipped → Delivered → Done; the current step pulses. */
export function OrderTracker({ state, paymentMethod }: { state: string; paymentMethod?: string }) {
  const step = trackerStep(state, paymentMethod);
  const labels = trackerLabels(paymentMethod);
  return (
    <ol className="grid grid-cols-5" aria-label="Order progress">
      {labels.map((label, i) => {
        const done = i < step || (i === step && step === 4);
        const current = i === step && step < 4;
        return (
          <li
            key={label}
            className="relative flex flex-col items-center gap-2 text-center"
            aria-current={current ? 'step' : undefined}
          >
            {i > 0 && (
              <span
                aria-hidden
                className={clsx(
                  'absolute right-1/2 top-4 h-1 w-full -translate-y-1/2 rounded-full',
                  i <= step ? 'bg-protected' : 'bg-surface-3',
                )}
              />
            )}
            <span
              className={clsx(
                'relative z-10 flex size-8 items-center justify-center rounded-full text-label',
                done
                  ? 'bg-protected text-white'
                  : current
                    ? 'animate-pulse-ring bg-accent text-accent-ink'
                    : 'bg-surface-3 text-muted',
              )}
            >
              {done ? <Check size={16} strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span className={clsx('text-label', current || done ? 'text-text' : 'text-muted')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
