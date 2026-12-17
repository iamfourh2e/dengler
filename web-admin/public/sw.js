const SHELL_CACHE_NAME = "dengler-shell-v4"
const TILE_CACHE_NAME = "dengler-map-tiles-v2"
const GLYPH_CACHE_NAME = "dengler-glyphs-v1"
const MEDIA_CACHE_NAME = "dengler-media-v1"

const KEEP_CACHES = new Set([
  SHELL_CACHE_NAME,
  TILE_CACHE_NAME,
  GLYPH_CACHE_NAME,
  MEDIA_CACHE_NAME,
])

const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/favicon-32.png",
  "/icons/apple-touch-icon.png",
]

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

function isGlyphRequest(url) {
  return url.includes("demotiles.maplibre.org/font/")
}

function isMediaRequest(url) {
  return url.includes("/media/") || url.includes("firebasestorage.googleapis.com")
}

function isStaticShellAsset(urlObj) {
  if (urlObj.origin !== self.location.origin) return false
  const p = urlObj.pathname
  if (
    p.startsWith("/v1/") ||
    p.startsWith("/__/") ||
    p.startsWith("/@") ||
    p.startsWith("/src/") ||
    p.startsWith("/node_modules/")
  ) {
    return false
  }
  return (
    p === "/" ||
    p === "/index.html" ||
    p === "/manifest.webmanifest" ||
    p.startsWith("/assets/") ||
    p.startsWith("/icons/") ||
    p.endsWith(".js") ||
    p.endsWith(".mjs") ||
    p.endsWith(".css") ||
    p.endsWith(".woff2") ||
    p.endsWith(".png") ||
    p.endsWith(".svg")
  )
}

function parseTileCoords(rawUrl) {
  try {
    const u = new URL(rawUrl)
    // Google tiles: ?x=...&y=...&z=...
    if (u.hostname.includes("google.com")) {
      const z = Number(u.searchParams.get("z"))
      const x = Number(u.searchParams.get("x"))
      const y = Number(u.searchParams.get("y"))
      if (Number.isInteger(z) && Number.isInteger(x) && Number.isInteger(y)) {
        return { kind: "google", url: u, z, x, y }
      }
      return null
    }
    // Standard XYZ tiles: /{z}/{x}/{y}.png
    const m = u.pathname.match(/\/(\d+)\/(\d+)\/(\d+)(\.[a-z0-9]+)$/i)
    if (m) {
      return {
        kind: "xyz",
        url: u,
        z: Number(m[1]),
        x: Number(m[2]),
        y: Number(m[3]),
        ext: m[4],
      }
    }
  } catch {
    return null
  }
  return null
}

function buildSubdomainVariants(urlString) {
  try {
    const u = new URL(urlString)
    if (/^mt[0-3]\.google\.com$/.test(u.hostname)) {
      return [0, 1, 2, 3].map((i) => {
        const copy = new URL(urlString)
        copy.hostname = `mt${i}.google.com`
        return copy.toString()
      })
    }
    if (/^[abc]\.tile\.opentopomap\.org$/.test(u.hostname)) {
      return ["a", "b", "c"].map((sub) => {
        const copy = new URL(urlString)
        copy.hostname = `${sub}.tile.opentopomap.org`
        return copy.toString()
      })
    }
  } catch {
    // ignore
  }
  return [urlString]
}

async function matchTileWithSubdomains(cache, urlString) {
  const exact = await cache.match(urlString)
  if (exact) return exact
  const variants = buildSubdomainVariants(urlString)
  for (const variant of variants) {
    if (variant === urlString) continue
    const hit = await cache.match(variant)
    if (hit) return hit
  }
  return null
}

async function overzoomCachedTile(cache, requestUrl) {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    return null
  }
  const parsed = parseTileCoords(requestUrl)
  if (!parsed || parsed.z <= 6) return null

  for (let dz = 1; dz <= 6; dz++) {
    const pz = parsed.z - dz
    if (pz < 5) break
    const px = parsed.x >> dz
    const py = parsed.y >> dz

    let parentUrl
    if (parsed.kind === "google") {
      const u = new URL(parsed.url.toString())
      u.searchParams.set("z", String(pz))
      u.searchParams.set("x", String(px))
      u.searchParams.set("y", String(py))
      parentUrl = u.toString()
    } else {
      const u = new URL(parsed.url.toString())
      u.pathname = u.pathname.replace(
        /\/(\d+)\/(\d+)\/(\d+)(\.[a-z0-9]+)$/i,
        `/${pz}/${px}/${py}${parsed.ext}`
      )
      parentUrl = u.toString()
    }

    const parentRes = await matchTileWithSubdomains(cache, parentUrl)
    if (!parentRes || parentRes.type === "opaque") {
      continue
    }

    try {
      const blob = await parentRes.blob()
      const bmp = await createImageBitmap(blob)
      const scale = 1 << dz
      const subX = parsed.x & (scale - 1)
      const subY = parsed.y & (scale - 1)
      const sx = (subX * bmp.width) / scale
      const sy = (subY * bmp.height) / scale
      const sw = bmp.width / scale
      const sh = bmp.height / scale

      const canvas = new OffscreenCanvas(256, 256)
      const ctx = canvas.getContext("2d")
      if (!ctx) {
        bmp.close()
        return null
      }
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, 256, 256)
      bmp.close()

      const outBlob = await canvas.convertToBlob({ type: "image/png" })
      return new Response(outBlob, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "X-Dengler-Overzoom": "1",
        },
      })
    } catch {
      return null
    }
  }
  return null
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_URLS.map(async (url) => {
            const res = await fetch(url, { cache: "reload" })
            if (res.ok) {
              await cache.put(url, res)
            }
          })
        )
      )
      .then(() => self.skipWaiting())
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("dengler-") && !KEEP_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

/* -------------------------------------------------------------------------- */
/* Explicit offline map area tile precache (Google / XYZ tile templates)      */
/* -------------------------------------------------------------------------- */

const tilePrecacheJobs = new Map()

async function broadcastToClients(message, source) {
  // Deliver to every open window (not just the requester) so progress survives a
  // page reload or a second tab checking on a download started elsewhere.
  let sourceDelivered = false
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true, type: "window" })
    for (const client of clients) {
      try {
        client.postMessage(message)
        if (source && client.id === source.id) sourceDelivered = true
      } catch {
        // ignore individual client errors
      }
    }
  } catch {
    // ignore
  }
  if (!sourceDelivered && source && typeof source.postMessage === "function") {
    try {
      source.postMessage(message)
    } catch {
      // ignore
    }
  }
}

async function fetchTileForPrecache(url) {
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-cache" })
    if (res && (res.ok || res.type === "opaque")) return res
  } catch {
    // Retry as no-cors below (opaque responses can still be stored in Cache Storage)
  }
  try {
    const res = await fetch(url, { mode: "no-cors", credentials: "omit" })
    if (res && (res.ok || res.type === "opaque")) return res
  } catch {
    // ignore
  }
  return null
}

async function runTilePrecache({ areaId, urls, concurrency, source }) {
  const cache = await caches.open(TILE_CACHE_NAME)
  const job = { cancelled: false }
  tilePrecacheJobs.set(areaId, job)

  const total = urls.length
  let nextIndex = 0
  let done = 0
  let failed = 0
  let succeeded = 0
  let bytes = 0

  const report = async (finished) => {
    if (tilePrecacheJobs.get(areaId) !== job) return
    await broadcastToClients(
      {
        type: "TILE_PRECACHE_PROGRESS",
        areaId,
        done,
        total,
        failed,
        succeeded,
        bytes,
        finished,
        cancelled: job.cancelled,
      },
      source
    )
  }

  await report(false)

  const workerCount = Math.max(1, Math.min(Math.min(Number(concurrency) || 6, 12), total || 1))
  const workers = Array.from({ length: workerCount }, async () => {
    while (!job.cancelled) {
      const idx = nextIndex++
      if (idx >= total) return
      const url = urls[idx]
      let ok = false
      try {
        const existing = await matchTileWithSubdomains(cache, url)
        if (existing) {
          ok = true
        } else {
          const res = await fetchTileForPrecache(url)
          if (job.cancelled) return
          if (res) {
            const len = Number(res.headers.get("content-length"))
            await cache.put(url, res.clone())
            if (Number.isFinite(len) && len > 0) bytes += len
            ok = true
          }
        }
      } catch {
        ok = false
      }
      if (ok) {
        succeeded++
      } else {
        failed++
      }
      done++
      if (done % 4 === 0 || done === total) {
        await report(false)
      }
    }
  })

  await Promise.all(workers)

  if (tilePrecacheJobs.get(areaId) === job) {
    await report(true)
    if (tilePrecacheJobs.get(areaId) === job) {
      tilePrecacheJobs.delete(areaId)
    }
  }
}

async function deleteTileCacheUrls(urls) {
  const cache = await caches.open(TILE_CACHE_NAME)
  for (const rawUrl of urls) {
    if (typeof rawUrl !== "string" || !rawUrl) continue
    try {
      await cache.delete(rawUrl)
      for (const variant of buildSubdomainVariants(rawUrl)) {
        if (variant !== rawUrl) {
          await cache.delete(variant)
        }
      }
    } catch {
      // ignore individual delete errors
    }
  }
}

self.addEventListener("message", (event) => {
  const data = event.data
  if (data && data.type === "PRECACHE_URLS" && Array.isArray(data.urls)) {
    const urls = data.urls.filter((u) => typeof u === "string")
    event.waitUntil(
      caches.open(SHELL_CACHE_NAME).then((cache) =>
        Promise.allSettled(
          urls.map(async (rawUrl) => {
            const urlObj = new URL(rawUrl, self.location.origin)
            if (urlObj.origin !== self.location.origin) return
            const existing = await cache.match(urlObj.href)
            if (existing) return
            const res = await fetch(urlObj.href)
            if (res.ok) {
              await cache.put(urlObj.href, res)
            }
          })
        )
      )
    )
    return
  }

  if (data && data.type === "PRECACHE_TILES" && Array.isArray(data.urls)) {
    const areaId = String(data.areaId || `area_${Date.now()}`)
    const urls = data.urls.filter((u) => typeof u === "string" && u.length > 0)
    // Cancel any stale job with the same id before starting a new one.
    const existingJob = tilePrecacheJobs.get(areaId)
    if (existingJob) existingJob.cancelled = true
    event.waitUntil(
      runTilePrecache({
        areaId,
        urls,
        concurrency: data.concurrency,
        source: event.source,
      })
    )
    return
  }

  if (data && data.type === "CANCEL_TILE_PRECACHE") {
    const areaId = String(data.areaId || "")
    const job = tilePrecacheJobs.get(areaId)
    if (job) job.cancelled = true
    return
  }

  if (data && data.type === "DELETE_TILE_CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(deleteTileCacheUrls(data.urls))
    return
  }

  if (data && data.type === "GET_TILE_CACHE_STATS") {
    const requestId = String(data.requestId || "")
    event.waitUntil(
      (async () => {
        let entries = 0
        let urls = 0
        try {
          const cache = await caches.open(TILE_CACHE_NAME)
          const keys = await cache.keys()
          urls = keys.length
          entries = keys.length
        } catch {
          // ignore
        }
        await broadcastToClients({ type: "TILE_CACHE_STATS", requestId, entries, urls }, event.source)
      })()
    )
  }
})

async function handleTileRequest(request) {
  const cache = await caches.open(TILE_CACHE_NAME)
  const cached = await matchTileWithSubdomains(cache, request.url)
  if (cached) {
    return cached
  }
  try {
    const response = await fetch(request)
    if (response && (response.ok || response.type === "opaque")) {
      await cache.put(request, response.clone())
    }
    return response
  } catch {
    const overzoomed = await overzoomCachedTile(cache, request.url)
    if (overzoomed) {
      return overzoomed
    }
    return new Response("", {
      status: 504,
      statusText: "Offline tile unavailable",
    })
  }
}

async function cacheFirst(cacheName, request, offlineStatusText) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) {
    return cached
  }
  try {
    const response = await fetch(request)
    if (response && (response.ok || response.type === "opaque")) {
      await cache.put(request, response.clone())
    }
    return response
  } catch {
    return new Response("", {
      status: 504,
      statusText: offlineStatusText || "Offline resource unavailable",
    })
  }
}

async function staleWhileRevalidate(cacheName, request) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  const networkPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        void cache.put(request, response.clone())
      }
      return response
    })
    .catch(() => null)

  if (cached) {
    void networkPromise
    return cached
  }
  const networkResponse = await networkPromise
  if (networkResponse) return networkResponse
  return new Response("", { status: 504, statusText: "Offline asset unavailable" })
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return
  }

  const url = event.request.url

  if (isTileRequest(url)) {
    event.respondWith(handleTileRequest(event.request))
    return
  }

  if (isGlyphRequest(url)) {
    event.respondWith(cacheFirst(GLYPH_CACHE_NAME, event.request, "Offline glyph unavailable"))
    return
  }

  let urlObj
  try {
    urlObj = new URL(url)
  } catch {
    return
  }

  if (event.request.mode === "navigate" && urlObj.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE_NAME)
        try {
          const networkRes = await fetch(event.request)
          if (networkRes && networkRes.ok) {
            void cache.put("/index.html", networkRes.clone())
          }
          return networkRes
        } catch {
          return (
            (await cache.match("/index.html")) ||
            (await cache.match("/")) ||
            new Response("Offline", { status: 503, statusText: "Offline" })
          )
        }
      })()
    )
    return
  }

  if (isStaticShellAsset(urlObj)) {
    event.respondWith(staleWhileRevalidate(SHELL_CACHE_NAME, event.request))
    return
  }

  if (isMediaRequest(url) && !urlObj.pathname.startsWith("/v1/")) {
    event.respondWith(staleWhileRevalidate(MEDIA_CACHE_NAME, event.request))
  }
})
