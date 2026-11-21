'use client';

import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'pz:theme';

/**
 * Runs inline in <head> before first paint (no flash): resolves the saved mode against the
 * system preference and sets `.dark` + color-scheme on <html>. Kept tiny and dependency-free.
 */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('${KEY}')||'system';var d=m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var e=document.documentElement;e.classList.toggle('dark',d);e.style.colorScheme=d?'dark':'light'}catch(_){}})()`;

const listeners = new Set<() => void>();

function readMode(): ThemeMode {
  const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function resolveDark(mode: ThemeMode, systemDark: boolean): boolean {
  return mode === 'dark' || (mode === 'system' && systemDark);
}

function apply(mode: ThemeMode) {
  const dark = resolveDark(mode, matchMedia('(prefers-color-scheme: dark)').matches);
  const el = document.documentElement;
  el.classList.toggle('dark', dark);
  el.style.colorScheme = dark ? 'dark' : 'light';
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const onSystem = () => {
    if (readMode() === 'system') apply('system');
    cb();
  };
  mq.addEventListener('change', onSystem);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener('change', onSystem);
  };
}

/** Light / Dark / System, saved in localStorage + a cookie (Account → Display). */
export function useTheme() {
  const mode = useSyncExternalStore(subscribe, readMode, () => 'system' as ThemeMode);
  const setMode = useCallback((next: ThemeMode) => {
    localStorage.setItem(KEY, next);
    document.cookie = `${KEY}=${next}; path=/; max-age=31536000; samesite=lax`;
    apply(next);
    listeners.forEach((l) => l());
  }, []);
  return { mode, setMode };
}

/**
 * The pre-paint theme script, rendered only in the server HTML. On the client it renders
 * nothing (React 19 skips the extra <head> tag while hydrating), so React never has to
 * create a <script> element, which it can't run. If the root ever re-renders on the client,
 * the layout effect puts the theme back on <html>.
 */
export function ThemeScript() {
  useLayoutEffect(() => apply(readMode()), []);
  return typeof window === 'undefined' ? <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /> : null;
}
