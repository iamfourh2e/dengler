const TILE_CACHE_NAME = "dengler-map-tiles-v2"
const TILE_HOST_PATTERNS = [
  "mt0.google.com",
  "mt1.google.com",
  "mt2.google.com",
  "mt3.google.com",
  "tile.openstreetmap.org",
  "tile.opentopomap.org",
  "elevation-tiles-prod",
]

function isTileRequest(url) {
  return TILE_HOST_PATTERNS.some((host) => url.includes(host))
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("dengler-map-tiles-") && key !== TILE_CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  )
})

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !isTileRequest(event.request.url)) {
    return
  }

  event.respondWith(
    caches.open(TILE_CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request)
      if (cached) {
        return cached
      }
      const response = await fetch(event.request)
      if (response && (response.ok || response.type === "opaque")) {
        cache.put(event.request, response.clone())
      }
      return response
    })
  )
})
