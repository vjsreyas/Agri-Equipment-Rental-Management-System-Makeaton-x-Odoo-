// App-shell cache for /op. API calls are never cached here (the app keeps its own IndexedDB cache and queue).
const C = 'dharti-shell-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.add('/'))); });
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request.mode === 'navigate' ? '/' : e.request, cp)); return r; }).catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request)));
});
