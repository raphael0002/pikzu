'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { openSignInPrompt } from '@/components/shell/sign-in-prompt';
import { ApiError, api } from './api';
import type { AppNotification, Me } from './types';

/** The signed-in user, or null when signed out (never throws on 401). */
const noSubscribe = () => () => {};
/** False on the server and while hydrating, true afterwards (and for client-only mounts). */
export const useHydrated = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

/**
 * The signed-in user (null when signed out). Reports "pending" until this component has
 * hydrated: the app shell hydrates first and may already have /me cached by the time a page
 * segment hydrates, which would otherwise render differently from the server HTML.
 */
export function useMe() {
  const hydrated = useHydrated();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api<Me>('/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
  // ponytail: a pending-shaped view of the result; callers only read data / isPending / isError.
  return hydrated
    ? me
    : ({
        ...me,
        data: undefined,
        isPending: true,
        isSuccess: false,
        isError: false,
        status: 'pending',
      } as unknown as typeof me);
}

let lastSignInPush = 0;
/** True when the shell's in-place prompt is mounted. */
const hasSignInPrompt = () => Boolean(document.querySelector('[data-sign-in-prompt]'));

/**
 * Open the sign-in popup once: several signed-out taps or 401s in a row (double tap, a query
 * and a click failing together) used to push /sign-in again and again, stacking the popup.
 */
export function pushSignIn(router: { push(href: string): void }, next: string) {
  if (typeof window !== 'undefined') {
    if (window.location.pathname.startsWith('/sign-in')) return;
    if (Date.now() - lastSignInPush < 1500) return;
  }
  lastSignInPush = Date.now();
  // In place (no navigation) once the app shell is up; the full page otherwise.
  if (typeof window !== 'undefined' && hasSignInPrompt()) openSignInPrompt(next);
  else router.push(`/sign-in?next=${encodeURIComponent(next)}`);
}

/** Sends signed-out visitors to sign in and back here. Returns true when it redirected. */
export function useSignInRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (error?: unknown) => {
      if (error === undefined || (error instanceof ApiError && error.status === 401)) {
        const here = pathname + (typeof window === 'undefined' ? '' : window.location.search);
        pushSignIn(router, here);
        return true;
      }
      return false;
    },
    [router, pathname],
  );
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<AppNotification[]>('/notifications'),
    enabled,
    refetchInterval: 60_000,
  });
}

/** Inbox and notification badges for the shell (polled; signed-in only). */
export function useBadges(signedIn: boolean) {
  const inbox = useQuery({
    queryKey: ['badges', 'inbox'],
    queryFn: () => api<{ count: number }>('/conversations/unread-count'),
    enabled: signedIn,
    refetchInterval: 30_000,
  });
  const notifications = useNotifications(signedIn);
  return {
    inbox: inbox.data?.count ?? 0,
    notifications: notifications.data?.filter((n) => !n.readAt).length ?? 0,
  };
}

/** Optimistic save with count, rolled back on failure; 401 → sign in. */
export function useSave(listingId: string, initial: { saved: boolean; count?: number }) {
  const [state, setState] = useState({ saved: initial.saved, count: initial.count ?? 0 });
  const signIn = useSignInRedirect();
  const qc = useQueryClient();
  useEffect(
    () => setState({ saved: initial.saved, count: initial.count ?? 0 }),
    [listingId, initial.saved, initial.count],
  );
  const toggle = useCallback(async () => {
    const next = !state.saved;
    setState((s) => ({ saved: next, count: Math.max(0, s.count + (next ? 1 : -1)) }));
    try {
      await api(`/listings/${listingId}/save`, { method: next ? 'POST' : 'DELETE' });
      void qc.invalidateQueries({ queryKey: ['saved'] });
    } catch (error) {
      setState((s) => ({ saved: !next, count: Math.max(0, s.count + (next ? -1 : 1)) }));
      signIn(error);
    }
    return next;
  }, [state.saved, listingId, signIn, qc]);
  return { ...state, toggle };
}

/** Optimistic follow / unfollow of a shop. */
export function useFollow(handle: string, initial: boolean) {
  const [following, setFollowing] = useState(initial);
  const signIn = useSignInRedirect();
  const qc = useQueryClient();
  useEffect(() => setFollowing(initial), [handle, initial]);
  const toggle = useCallback(async () => {
    const next = !following;
    setFollowing(next);
    try {
      await api(`/shops/${handle}/follow`, { method: next ? 'POST' : 'DELETE' });
      void qc.invalidateQueries({ queryKey: ['feed', 'following'] });
    } catch (error) {
      setFollowing(!next);
      signIn(error);
    }
  }, [following, handle, signIn, qc]);
  return { following, toggle };
}

/** Opens (or reuses) the chat about a listing and navigates to it. */
export function useStartChat() {
  const router = useRouter();
  const signIn = useSignInRedirect();
  return useMutation({
    mutationFn: (listingId: string) =>
      api<{ id: string }>('/conversations', { method: 'POST', json: { listingId } }),
    onSuccess: ({ id }) => router.push(`/inbox/${id}`),
    onError: (error) => signIn(error),
  });
}

/** Debounced value (search-as-you-type). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** matchMedia as state (false on the server). */
export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    setMatch(mq.matches);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');

/**
 * True once the element comes within [margin] of the viewport, then stays true. Lets
 * below-the-fold sections skip their fetch and render until the visitor scrolls near.
 */
export function useNear<T extends Element>(margin = '1000px') {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setNear(true), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin, near]);
  return [ref, near] as const;
}

let inAppViews = 0;
/** Called by the app shell on each client-side page change. */
export const countInAppView = () => {
  inAppViews += 1;
};

/**
 * Back: the previous page when the visitor navigated inside Pikzu, else [fallback] (a
 * refreshed or shared deep link must not bounce them off the site).
 */
export function useBack(fallback: string) {
  const router = useRouter();
  return useCallback(() => {
    if (inAppViews > 0) {
      inAppViews -= 1;
      router.back();
    } else router.push(fallback);
  }, [router, fallback]);
}
