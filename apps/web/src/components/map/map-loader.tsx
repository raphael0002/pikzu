'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '../ui/states';

/** maplibre-gl only loads on /map, in the browser. */
export const MapLoader = dynamic(() => import('./nearby-map'), {
  ssr: false,
  loading: () => <Skeleton className="h-dvh w-full rounded-none lg:h-[calc(100dvh-64px)]" />,
});
