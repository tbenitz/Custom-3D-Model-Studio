// Scope to this repository on GitHub Pages. Cache only first-party studio files.
const cacheName = 'anima-studio-1-' + self.registration.scope
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const r = event.request
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope) || r.headers.has('range')) return
  const path = r.url.slice(self.registration.scope.length)
  if (path && !/^(assets\/|studio\.|index\.html|viewer\.js|audio-worker\.js|NOTICES\.txt)/.test(path))
    return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName).catch(() => null)
      if (!cache) return fetch(r)
      const saved = await cache.match(r)
      if (saved && path.startsWith('assets/')) return saved
      try {
        const fresh = await fetch(r)
        if (fresh.status === 200) await cache.put(r, fresh.clone()).catch(() => {})
        return fresh
      } catch (e) {
        if (saved) return saved
        throw e
      }
    })(),
  )
})
