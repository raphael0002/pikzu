'use client';

import { keepPreviousData, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ConfirmProvider } from '@/components/overlay';
import { toast, ToastHost } from '@/components/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { errorMessage } from '@/lib/api';

declare module '@tanstack/react-query' {
  interface Register {
    /** `meta.success` → success toast; `meta.silent` → no error toast (page shows it inline). */
    mutationMeta: { success?: string; silent?: boolean };
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Keep the old page visible while the next page/filter loads (no table flash).
          queries: {
            staleTime: 10_000,
            retry: false,
            refetchOnWindowFocus: true,
            placeholderData: keepPreviousData,
          },
        },
        // Every staff action reports its outcome: success via meta, failures always.
        mutationCache: new MutationCache({
          onSuccess: (_d, _v, _c, m) => {
            if (m.meta?.success) toast({ message: m.meta.success, tone: 'success' });
          },
          onError: (error, _v, _c, m) => {
            if (!m.meta?.silent) toast({ message: errorMessage(error), tone: 'error' });
          },
        }),
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ToastHost>
        <TooltipProvider delayDuration={300}>
          <ConfirmProvider>{children}</ConfirmProvider>
        </TooltipProvider>
      </ToastHost>
    </QueryClientProvider>
  );
}
