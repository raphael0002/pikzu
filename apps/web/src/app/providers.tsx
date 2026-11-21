'use client';

import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { PushPrompt } from '@/components/push-prompt';
import { ToastProvider, toast } from '@/components/ui/toast';
import { ApiError, errorMessage } from '@/lib/api';

interface PlaybackPrefs {
  dataSaver: boolean;
  hd: boolean;
  muted: boolean;
  /** Desktop: play a muted clip preview when hovering a tile (Account → Display). */
  hoverPreview: boolean;
  setHoverPreview(value: boolean): void;
  setDataSaver(value: boolean): void;
  setHd(value: boolean): void;
  setMuted(value: boolean): void;
}

const PlaybackContext = createContext<PlaybackPrefs | null>(null);

export function usePlayback(): PlaybackPrefs {
  const value = useContext(PlaybackContext);
  if (!value) throw new Error('usePlayback must be used inside <Providers>');
  return value;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // Rate limited (429): back off and try a few more times; other failures retry once.
            // Signed out (401/403) or gone (404): no point retrying. Rate limited (429) and
            // network/server blips (deploys, restarts, flaky mobile data): a few backed-off tries.
            retry: (count, error) => {
              const status = error instanceof ApiError ? error.status : 0;
              if (status === 401 || status === 403 || status === 404) return false;
              return count < 3;
            },
            retryDelay: (attempt) => Math.min(800 * 2 ** attempt, 6000),
          },
        },
        // Every failed action says why, unless it shows its own error (onError) or needs a
        // sign-in (that opens the sign-in popup instead).
        mutationCache: new MutationCache({
          onError: (error, _vars, _ctx, mutation) => {
            if (mutation.options.onError || mutation.options.meta?.inlineError) return;
            if (error instanceof ApiError && error.status === 401) return;
            toast({ message: errorMessage(error), tone: 'error' });
          },
        }),
      }),
  );
  const [dataSaver, setDataSaver] = useState(false);
  const [hd, setHd] = useState(false);
  // Browsers only allow muted autoplay; a tap turns sound on.
  const [muted, setMuted] = useState(true);
  const [hoverPreview, setHoverPreview] = useState(true);

  useEffect(() => {
    setDataSaver(localStorage.getItem('pz:dataSaver') === '1');
    setHd(localStorage.getItem('pz:hd') === '1');
    setHoverPreview(localStorage.getItem('pz:hoverPreview') !== '0');
  }, []);

  const prefs: PlaybackPrefs = {
    dataSaver,
    hd,
    muted,
    setMuted,
    hoverPreview,
    setHoverPreview(value) {
      localStorage.setItem('pz:hoverPreview', value ? '1' : '0');
      setHoverPreview(value);
    },
    setDataSaver(value) {
      localStorage.setItem('pz:dataSaver', value ? '1' : '0');
      setDataSaver(value);
    },
    setHd(value) {
      localStorage.setItem('pz:hd', value ? '1' : '0');
      setHd(value);
    },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <PlaybackContext.Provider value={prefs}>
        <ToastProvider>
          {children}
          <PushPrompt />
        </ToastProvider>
      </PlaybackContext.Provider>
    </QueryClientProvider>
  );
}
