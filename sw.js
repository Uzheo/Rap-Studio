/* Rap Studio PWA — Service Worker v4.0.0 */
const CACHE_NAME = 'rap-studio-pwa-v4.0.0';
const RUNTIME_CACHE = 'rap-studio-runtime-v4.0.0';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './favicon-32x32.png',
  './favicon-16x16.png'
];

const OPTIONAL_PRECACHE = ['./rap-studio-v4.jsx'];

const RUNTIME_HOSTS = new Set([
  'unpkg.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache core shell files safely (individual fallback prevents total abort)
    await Promise.allSettled(
      PRECACHE_URLS.map(async (url) => {
        try {
          const req = new Request(url, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) await cache.put(url, res);
        } catch (_) {
          // Ignore transient install failures per asset
        }
      })
    );
    // Try caching rap-studio-v4.jsx immediately if present on host
    await Promise.allSettled(
      OPTIONAL_PRECACHE.map(async (url) => {
        try {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res && res.ok) await cache.put(url, res);
        } catch (_) {
          // Optional file may be added later
        }
      })
    );
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // 1) Navigation & HTML / JSX source: Network-first with cache fallback
  if (
    req.mode === 'navigate' ||
    (isSameOrigin && (url.pathname.endsWith('.html') || url.pathname.endsWith('.jsx') || url.pathname.endsWith('/')))
  ) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put(req, fresh.clone());
          if (req.mode === 'navigate') cache.put('./index.html', fresh.clone());
        }
        return fresh;
      } catch (_) {
        const cached =
          (await cache.match(req)) ||
          (req.mode === 'navigate' ? (await cache.match('./index.html')) || (await cache.match('./')) : null);
        if (cached) return cached;
        return new Response('Rap Studio est hors-ligne. Vérifie que l’app a bien été ouverte une première fois avec Internet.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // 2) Same-origin static assets (icons, manifest): Cache-first
  if (isSameOrigin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      } catch (_) {
        return new Response('', { status: 404 });
      }
    })());
    return;
  }

  // 3) External runtime libs (React, Babel, Fonts): Stale-while-revalidate
  if (RUNTIME_HOSTS.has(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const cached = await cache.match(req);
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => null);
      if (cached) return cached;
      const net = await fetchPromise;
      return net || new Response('', { status: 503 });
    })());
  }
});
