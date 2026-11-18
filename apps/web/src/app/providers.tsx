'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import posthog from 'posthog-js';
import { authClient } from '@/lib/auth-client';

interface PlaybackPrefs {
  dataSaver: boolean;
  hd: boolean;
  muted: boolean;
  setDataSaver(value: boolean): void;
  setHd(value: boolean): void;
  setMuted(value: boolean): void;
}

const PlaybackContext = createContext<PlaybackPrefs | null>(null);
const posthogConfigured = Boolean(
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN && process.env.NEXT_PUBLIC_POSTHOG_HOST,
);

/** Keeps browser analytics attached to the Better Auth session across page refreshes. */
function PostHogIdentity() {
  const { data: session, isPending } = authClient.useSession();
  const identifiedUserId = useRef<string | null>(null);
  const user = session?.user;

  useEffect(() => {
    if (!posthogConfigured || isPending) return;

    if (!user) {
      if (identifiedUserId.current) {
        posthog.reset();
        identifiedUserId.current = null;
      }
      return;
    }

    if (identifiedUserId.current === user.id) return;
    if (identifiedUserId.current) posthog.reset();

    posthog.identify(user.id, { email: user.email, name: user.name });
    identifiedUserId.current = user.id;
  }, [isPending, user]);

  return null;
}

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
      <PostHogIdentity />
      <PlaybackContext.Provider value={prefs}>{children}</PlaybackContext.Provider>
    </QueryClientProvider>
  );
}
