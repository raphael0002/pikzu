'use client';

import type { ReactNode } from 'react';
import { toast as sonner } from 'sonner';
import { Toaster } from '@/components/ui/sonner';

interface ToastInput {
  message: string;
  tone?: 'default' | 'success' | 'error';
  /** ms; default 4 s (errors 6 s). */
  duration?: number;
}

/** Toast from anywhere (pages, query/mutation caches), shown by shadcn's Sonner. */
export function toast(input: ToastInput | string) {
  const t = typeof input === 'string' ? { message: input, tone: 'success' as const } : input;
  const duration = t.duration ?? (t.tone === 'error' ? 6000 : 4000);
  if (t.tone === 'success') sonner.success(t.message, { duration });
  else if (t.tone === 'error') sonner.error(t.message, { duration });
  else sonner(t.message, { duration });
}

export function ToastHost({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Toaster position="bottom-right" closeButton />
    </>
  );
}
