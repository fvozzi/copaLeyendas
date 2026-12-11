const CACHE_NAME = 'copa-leyendas-shell-v1';
const APP_SHELL = ['/', '/mi-copa', '/manifest.webmanifest', '/app-icon-192.png', '/app-icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/mi-copa')));
  }
});

self.addEventListener('push', (event) => {
  let message = { title: 'Copa Leyendas', body: 'Tenés una novedad en Mi Copa.', url: '/mi-copa' };
  try { message = { ...message, ...event.data.json() }; } catch { /* use the safe default */ }
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    icon: '/app-icon-192.png',
    badge: '/app-icon-192.png',
    data: { url: message.url || '/mi-copa' },
    tag: message.key || 'copa-leyendas-update',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/mi-copa', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    const client = clients.find((candidate) => candidate.url.startsWith(self.location.origin));
    if (client) { await client.navigate(target); return client.focus(); }
    return self.clients.openWindow(target);
  }));
});
