/* eslint-disable no-restricted-globals */
const CACHE_NAME = 'testforge-static-v1';

const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

const STATIC_EXTENSIONS = /\.(?:js|mjs|css|png|svg|ico|woff2?|webmanifest)$/i;

function isPrivateOrApiRequest(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname.toLowerCase();
  if (
    p.startsWith('/rest/') ||
    p.startsWith('/auth/') ||
    p.startsWith('/storage/') ||
    p.startsWith('/functions/') ||
    p.startsWith('/api/')
  ) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (logins, autosaves, submissions, uploads)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Supabase, API, cross-origin, or private signed storage URLs
  if (isPrivateOrApiRequest(url)) return;

  // HTML navigations: network-first with dedicated offline fallback page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match('/offline.html');
        return offline || new Response('Offline', { status: 503, statusText: 'Offline' });
      })
    );
    return;
  }

  // Only cache safe same-origin static assets (JS/CSS bundles, icons, manifest)
  const isSafeStatic =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    STATIC_EXTENSIONS.test(url.pathname);

  if (!isSafeStatic) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
