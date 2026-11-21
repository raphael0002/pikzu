'use client';

import clsx from 'clsx';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface ToastInput {
  message: string;
  tone?: 'default' | 'success' | 'error';
  action?: { label: string; onClick(): void };
  /** ms; default 4 s. */
  duration?: number;
}
interface ToastItem extends ToastInput {
  id: number;
  leaving?: boolean;
}

const ToastContext = createContext<((t: ToastInput | string) => void) | null>(null);
let pushGlobal: ((t: ToastInput | string) => void) | null = null;

/** Toast from outside React (query/mutation caches); a no-op before the provider mounts. */
export function toast(input: ToastInput | string) {
  pushGlobal?.(input);
}

/** Snackbar: aria-live polite, 4 s, optional action (Undo). Never steals focus. */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((all) => all.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setItems((all) => all.filter((t) => t.id !== id)), 160);
  }, []);

  const push = useCallback(
    (input: ToastInput | string) => {
      const t: ToastItem = { ...(typeof input === 'string' ? { message: input } : input), id: ++seq.current };
      setItems((all) => [...all.slice(-2), t]);
      setTimeout(() => dismiss(t.id), t.duration ?? 4000);
    },
    [dismiss],
  );
  pushGlobal = push;

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-70 flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:left-6 lg:right-auto lg:items-start"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={clsx(
              'pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-body-m text-white shadow-e3',
              'transition-[opacity,transform] duration-150 ease-exit',
              t.leaving ? 'translate-y-2 opacity-0' : 'animate-rise-in',
            )}
          >
            {t.tone === 'success' && (
              <CircleCheck size={18} className="shrink-0 text-[var(--pz-color-protected)]" aria-hidden />
            )}
            {t.tone === 'error' && (
              <CircleAlert size={18} className="shrink-0 text-[var(--pz-color-danger)]" aria-hidden />
            )}
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="press -mr-1 h-9 rounded-full px-3 text-title-s text-accent hover:bg-white/10"
                onClick={() => {
                  t.action?.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
