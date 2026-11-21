'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';

/** What the platform has switched on right now (admin Settings → GET /config). */
export interface AppConfig {
  payments: { esewa: boolean; khalti: boolean; connectips: boolean; cod: boolean };
  signups: boolean;
  selling: boolean;
  offers: boolean;
  promos: boolean;
  boosts: boolean;
  notice: string | null;
}

/** Until loaded (or if the call fails) everything counts as on: the API still enforces it. */
const ALL_ON: AppConfig = {
  payments: { esewa: true, khalti: true, connectips: false, cod: true },
  signups: true,
  selling: true,
  offers: true,
  promos: true,
  boosts: true,
  notice: null,
};

export function useAppConfig(): AppConfig {
  const q = useQuery({
    queryKey: ['config'],
    queryFn: () => api<AppConfig>('/config'),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  return q.data ?? ALL_ON;
}
