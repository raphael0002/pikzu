'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface PlaybackPrefs {
  dataSaver: boolean;
  hd: boolean;
  muted: boolean;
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
        defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  const [dataSaver, setDataSaver] = useState(false);
  const [hd, setHd] = useState(false);
  // Browsers only allow muted autoplay; a tap turns sound on.
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    setDataSaver(localStorage.getItem('pz:dataSaver') === '1');
    setHd(localStorage.getItem('pz:hd') === '1');
  }, []);

  const prefs: PlaybackPrefs = {
    dataSaver,
    hd,
    muted,
    setMuted,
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
      <PlaybackContext.Provider value={prefs}>{children}</PlaybackContext.Provider>
    </QueryClientProvider>
  );
}
