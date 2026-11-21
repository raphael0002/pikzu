'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { toQuery, type TableParams } from '@/components/data-table';
import { api } from './api';

export interface Overview {
  queues: Record<
    'moderation' | 'disputes' | 'kyc' | 'reports' | 'refunds' | 'payouts' | 'grievances' | 'ads' | 'tickets',
    number
  >;
  overdue: Record<'moderation' | 'disputes' | 'refunds' | 'grievances', number>;
  today: { orders: number; gmvPaisa: number };
  totals: {
    users: number;
    sellers: number;
    liveListings: number;
    views: number;
    orders30d: number;
    gmv30dPaisa: number;
    activeAds: number;
  };
  roles: string[];
}

export interface Paged<T> {
  total: number;
  items: T[];
  /** Per-status counts for tab badges, when the endpoint provides them. */
  counts?: Record<string, number>;
}

export const useOverview = () =>
  useQuery({
    queryKey: ['overview'],
    queryFn: () => api<Overview>('/admin/overview'),
    refetchInterval: 30_000,
    placeholderData: undefined,
  });

/** Server-paged list: table params (+ named filters) → `GET path?limit&offset&q&sort&dir&…`. */
export function usePaged<T>(key: string, path: string, params: TableParams, filters: string[] = []) {
  const qs = toQuery(params, filters);
  return useQuery({
    queryKey: [key, qs],
    queryFn: () => api<Paged<T>>(`${path}${path.includes('?') ? '&' : '?'}${qs}`),
  });
}

/**
 * A staff action (POST/PATCH/DELETE) that refreshes the given lists and the sidebar counters.
 * Success/failure toasts come from the global MutationCache (meta.success).
 */
export function useAction<V = { url: string; body?: unknown; method?: string }>(
  keys: string[],
  success?: string,
  fn?: (v: V) => Promise<unknown>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn:
      fn ??
      ((v: V) => {
        const { url, body, method } = v as { url: string; body?: unknown; method?: string };
        return api(url, { method: method ?? 'POST', json: body ?? {} });
      }),
    meta: { success },
    onSettled: () => {
      for (const k of keys) void client.invalidateQueries({ queryKey: [k] });
      void client.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

/** @deprecated use usePaged + useAction (kept until every page is converted). */
export function useQueue<T>(key: string, path: string) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: [key], queryFn: () => api<T[]>(path) });
  const act = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: unknown }) =>
      api(url, { method: 'POST', json: body ?? {} }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [key] });
      void client.invalidateQueries({ queryKey: ['overview'] });
    },
  });
  return { list, act };
}

/** @deprecated use useConfirm({ note }) (kept until every page is converted). */
export function askNote(question: string): string | null {
  const note = window.prompt(question)?.trim();
  return note && note.length >= 3 ? note : null;
}

const noop = () => () => undefined;
/** False during SSR and hydration, true after: gate data that may land before hydration ends. */
export const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
