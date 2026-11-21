/* global self */
/* Pikzu web push service worker (FCM). Plain SW, no Firebase SDK: FCM delivers the payload
 * as a normal push event ({ notification, data }). Clicks deep-link like the app does. */

// ponytail: mirrors notificationHref in src/lib/notifications.ts; keep the two in step.
function hrefFor(d) {
  if (d.orderId) return `/orders/${d.orderId}`;
  if (d.conversationId) return `/inbox/${d.conversationId}`;
  if (d.ticketId) return `/help?ticket=${d.ticketId}`;
  if (d.listingId) return `/listings/${d.listingId}`;
  if (d.handle) return `/@${d.handle}`;
  return '/notifications';
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'Pikzu', body: event.data ? event.data.text() : '' } };
  }
  const n = payload.notification || {};
  const data = payload.data || {};
  const url = hrefFor(data);
  event.waitUntil(
    self.registration.showNotification(n.title || 'Pikzu', {
      body: n.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      // One notification per thread / order: newer messages replace older ones.
      tag: data.conversationId || data.orderId || data.ticketId || payload.fcmMessageId,
      renotify: Boolean(data.conversationId || data.orderId),
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/notifications', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = windows.find((w) => w.url === target);
      if (same) return same.focus();
      const any = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (any) {
        await any.focus();
        return any.navigate(target);
      }
      return self.clients.openWindow(target);
    })(),
  );
});
