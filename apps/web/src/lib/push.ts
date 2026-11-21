import { api } from './api';

/** Web push via FCM (§6.15, Phase 5). Firebase loads only once push is switched on. */

const TOKEN_KEY = 'pz:push-token';
const ASKED_KEY = 'pz:push-asked';
const ASK_AGAIN_MS = 30 * 86_400_000;

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

export type PushState = 'unsupported' | 'default' | 'granted' | 'denied';

export function pushState(): PushState {
  if (
    typeof window === 'undefined' ||
    !config.apiKey ||
    !vapidKey ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  )
    return 'unsupported';
  return Notification.permission;
}

/** True while push is on for this browser (permission granted and a token registered). */
export const pushEnabled = () => pushState() === 'granted' && Boolean(localStorage.getItem(TOKEN_KEY));

async function messaging() {
  const [{ initializeApp, getApps }, m] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
  return { m, messaging: m.getMessaging(app), registration };
}

/** Gets (or refreshes) this browser's FCM token and registers it with the API. */
async function register() {
  const { m, messaging: msg, registration } = await messaging();
  const token = await m.getToken(msg, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error('Push is not available in this browser');
  if (localStorage.getItem(TOKEN_KEY) !== token) {
    await api('/push-tokens', { method: 'POST', json: { token, platform: 'web' } });
    localStorage.setItem(TOKEN_KEY, token);
  }
}

/** Asks the browser for permission (must follow a click) and turns push on. */
export async function enablePush(): Promise<PushState> {
  if (pushState() === 'unsupported') return 'unsupported';
  const permission = await Notification.requestPermission();
  localStorage.setItem(ASKED_KEY, String(Date.now()));
  if (permission === 'granted') await register();
  return permission;
}

export async function disablePush() {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (!token) return;
  await api(`/push-tokens/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => undefined);
  const { m, messaging: msg } = await messaging();
  await m.deleteToken(msg).catch(() => undefined);
}

/** On each signed-in visit: FCM tokens rotate, so re-register quietly when push is on. */
export async function syncPush() {
  if (pushEnabled()) await register().catch(() => undefined);
}

/**
 * The soft ask (never on page load, §6.15): only after a meaningful action, only while the
 * browser hasn't decided, and at most once a month after "Not now".
 */
export function shouldAskPush(): boolean {
  if (pushState() !== 'default') return false;
  const last = Number(localStorage.getItem(ASKED_KEY) ?? 0);
  return Date.now() - last > ASK_AGAIN_MS;
}

export const snoozePush = () => localStorage.setItem(ASKED_KEY, String(Date.now()));

export type PushReason = 'order' | 'chat' | 'offer';

/** Fired after a meaningful action; the PushPrompt host decides whether to show. */
export function askPushAfter(reason: PushReason) {
  if (typeof window !== 'undefined' && shouldAskPush())
    window.dispatchEvent(new CustomEvent<PushReason>('pz:ask-push', { detail: reason }));
}
