const urlParams = new URL(self.location.href).searchParams;
const version = urlParams.get('v') || '1';
const CACHE_NAME = `rajelectrical-v${version}`;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => c.addAll(['/', '/index.html']))
      .catch(err => console.warn('[SW] Pre-caching failed:', err))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.map(k => k !== CACHE_NAME && caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  // Only handle GET requests
  if (e.request.method !== 'GET') {
    return;
  }

  const url = new URL(e.request.url);

  // Do not intercept non-http(s) schemes, API requests, socket.io, or vite HMR requests
  if (
    !url.protocol.startsWith('http') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/socket.io/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('node_modules')
  ) {
    return;
  }

  // Handle SPA navigation requests (e.g. /admin/coupons, /customer/services)
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).catch(async () => {
        const cached = (await caches.match('/index.html')) || (await caches.match('/'));
        if (cached) return cached;
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/html' }
        });
      })
    );
    return;
  }

  // Cache-first with runtime populate for immutable hashed /assets/ and public branding/service images (never /api/)
  const isImmutableAsset = url.origin === self.location.origin && url.pathname.startsWith('/assets/');
  const isPublicImage = url.hostname === 'res.cloudinary.com' && url.pathname.includes('/image/upload/');

  if (isImmutableAsset || isPublicImage) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
          }
          return networkRes;
        }).catch(() => new Response('', { status: 408, statusText: 'Fetch Failed' }));
      })
    );
    return;
  }

  // Standard static asset fallback
  e.respondWith(
    caches.match(e.request).then(res => {
      if (res) return res;
      return fetch(e.request).catch(() => {
        return new Response('', { status: 408, statusText: 'Fetch Failed' });
      });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

