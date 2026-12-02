'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = 'fps-media:' + scope.pathname + ':';
const cacheName = cachePrefix + '1';
const freshnessMs = 10 * 60 * 1000;
const mediaPath = /^(?:assets\/.*\.(?:glb|glbz|gltf|bin|png|jpe?g|webp|ktx2)|refs\/classic\/.*\.zip|audio\/.*\.(?:mp3|ogg|wav))$/i;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
        .map(name => caches.delete(name)));
    } finally {
      await self.clients.claim();
    }
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode === 'navigate' || request.headers.has('range') ||
      url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname) ||
      !mediaPath.test(url.pathname.slice(scope.pathname.length))) return;

  const loaded = loadMedia(request);
  event.respondWith(loaded.then(result => result.response));
  event.waitUntil(loaded.then(result => result.saved).catch(() => {}));
});

async function loadMedia(request) {
  let cache;
  let cached;
  try {
    cache = await caches.open(cacheName);
    cached = await cache.match(request);
  } catch {
    // Private browsing and storage limits can make the cache unavailable.
  }

  if (cached) {
    const date = Date.parse(cached.headers.get('date'));
    const needsRefresh = !Number.isFinite(date) || Date.now() - date >= freshnessMs;
    return {
      response: cached,
      saved: needsRefresh ? refreshMedia(cache, request) : undefined
    };
  }

  const response = await fetch(request);
  return {response, saved: cache ? saveMedia(cache, request, response) : undefined};
}

async function refreshMedia(cache, request) {
  // Revalidate through the HTTP cache so unchanged media can keep its existing bytes.
  const response = await fetch(request, {cache:'no-cache'});
  if (response.status === 404 || response.status === 410) {
    await cache.delete(request);
  } else {
    await saveMedia(cache, request, response);
  }
}

async function saveMedia(cache, request, response) {
  if (response.status !== 200 || response.redirected ||
      response.headers.has('content-range') ||
      /(?:text\/html|application\/xhtml\+xml)/i.test(response.headers.get('content-type') || '') ||
      /(?:^|,)\s*(?:private|no-store)(?:\s*(?:,|=|$))/i.test(response.headers.get('cache-control') || '')) return;
  await cache.put(request, response.clone());
}
