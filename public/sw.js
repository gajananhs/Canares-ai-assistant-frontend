// Service worker for Web Push. Expo's web export copies this file verbatim
// from /public to the site root, so it's reachable at /sw.js — required,
// since a service worker can only control pages under its own scope, and
// registering it from the site root is what lets it control the whole app.
//
// IMPORTANT LIMITATION (told to the user, not hidden here): a service
// worker has no window, so it cannot use window.speechSynthesis. It can
// only show a visual/system-sound notification when the tab is closed or
// backgrounded. Spoken announcements still require the tab to be open and
// come from the existing in-app poller (see NotificationAlerts.tsx) — this
// file never attempts to speak.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Canares AI', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Canares AI';
  const options = {
    body: data.body || '',
    icon: '/icons/notification-icon.png',
    badge: '/icons/notification-icon.png',
    data: {
      notificationId: data.notificationId ?? null,
      type: data.type ?? null,
      url: data.url || '/',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
