'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { CATEGORY_TINTS, categoryIcon } from '@/lib/categories';
import { useMe } from '@/lib/hooks';
import type { Category } from '@/lib/types';
import { Button, Skeleton, useToast } from '../ui';

export const INTERESTS_KEY = 'pz:interests';
export const ONBOARDED_KEY = 'pz:onboarded';

/** Saved locally always; synced to PUT /me/interests when signed in. */
export function storeInterests(slugs: string[]) {
  localStorage.setItem(INTERESTS_KEY, JSON.stringify(slugs));
  localStorage.setItem(ONBOARDED_KEY, '1');
}

/**
 * "What are you into?" (§6.16): category cards cascading in (40 ms), multi-select,
 * "Show my feed · N". `inline` is the compact version for Account → Display.
 */
export function InterestPicker({
  initial = [],
  onSaved,
  onSkip,
  inline = false,
}: {
  initial?: string[];
  onSaved(slugs: string[]): void;
  onSkip?: () => void;
  inline?: boolean;
}) {
  const me = useMe();
  const toast = useToast();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });
  const [picked, setPicked] = useState<string[]>(initial);
  const initialKey = initial.join(',');
  useEffect(() => setPicked(initialKey ? initialKey.split(',') : []), [initialKey]);
  const save = useMutation({
    mutationFn: async () => {
      storeInterests(picked);
      if (me.data) await api('/me/interests', { method: 'PUT', json: { categories: picked.slice(0, 12) } });
    },
    onSuccess: () => onSaved(picked),
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const toggle = (slug: string) =>
    setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : [...p, slug].slice(0, 12)));

  return (
    <div className="space-y-5">
      {categories.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-card" />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(categories.data ?? []).map((c, i) => {
            const Icon = categoryIcon(c.slug);
            const on = picked.includes(c.slug);
            return (
              <li
                key={c.slug}
                className="animate-rise-in"
                style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(c.slug)}
                  className={clsx(
                    'press relative flex h-full w-full items-center gap-3 rounded-card border-2 p-3 text-left transition-colors',
                    on ? 'border-accent bg-accent/12' : 'border-transparent bg-surface-2 hover:bg-surface-3',
                  )}
                >
                  <span
                    className={clsx(
                      'cookie flex size-11 shrink-0 items-center justify-center text-ink',
                      CATEGORY_TINTS[i % CATEGORY_TINTS.length],
                    )}
                  >
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="text-title-s leading-tight">{c.name.en}</span>
                  {on && (
                    <span className="absolute right-2 top-2 flex size-5 animate-heart-pop items-center justify-center rounded-full bg-accent text-accent-ink">
                      <Check size={13} strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div
        className={clsx('flex gap-2', inline ? 'justify-end' : 'flex-col-reverse sm:flex-row sm:justify-end')}
      >
        {onSkip && (
          <Button variant="ghost" onClick={onSkip}>
            Skip
          </Button>
        )}
        <Button
          size={inline ? 'md' : 'lg'}
          disabled={!picked.length}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          {inline ? 'Save interests' : `Show my feed${picked.length ? ` · ${picked.length}` : ''}`}
        </Button>
      </div>
    </div>
  );
}
