'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export const useOverview = () =>
  useQuery({
    queryKey: ['overview'],
    queryFn: () => api<Overview>('/admin/overview'),
    refetchInterval: 30_000,
  });

/** A queue list plus an action that refreshes the list and the overview counters. */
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

/** Asks for a short reason; staff decisions are audited, so notes are required. */
export function askNote(question: string): string | null {
  const note = window.prompt(question)?.trim();
  return note && note.length >= 3 ? note : null;
}
