/// <reference lib="webworker" />
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkFirst } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

// App shell: the build injects the list of hashed assets here; old versions are removed on update.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// SPA: any navigation (e.g. /u/daria opened offline) is answered with the cached index.html.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }))

// Recent data for offline reading: shelves, profiles, books. Network first (always fresh when online),
// the last good response when offline. Name must match API_CACHE in src/lib/offline.ts (cleared on logout).
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' && url.origin === self.location.origin && /^\/api\/(shelf|me|users\/|books\/(?!search))/.test(url.pathname),
  new NetworkFirst({
    cacheName: 'nook-api',
    networkTimeoutSeconds: 4,
    plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 3600 })],
  }),
)

// Book covers and avatars rarely change: cache first. Status 0 = opaque cross-origin image response.
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'nook-images',
    plugins: [new CacheableResponsePlugin({ statuses: [0, 200] }), new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 24 * 3600, purgeOnQuotaError: true })],
  }),
)

// registerType: 'autoUpdate': a new version activates immediately instead of waiting for all tabs to close
self.skipWaiting()
clientsClaim()
