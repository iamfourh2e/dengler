/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
} from "workbox-precaching"
import { NavigationRoute, registerRoute } from "workbox-routing"

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}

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
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/favicon-32.png",
  "/icons/apple-touch-icon.png",
]

// Precache all build assets (JS chunks, CSS, HTML, icons, fonts, offline.html)
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// SPA navigation: serve precached app shell in prod, or network-first + shellCache
// in dev (where __WB_MANIFEST is empty), falling back to offline.html; API calls excluded.
registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      const precachedShell =
        (await matchPrecache("/index.html")) ||
        (await matchPrecache("index.html"))
      if (precachedShell) return precachedShell

      const shellCache = await caches.open(SHELL_CACHE_NAME)
      try {
        const networkRes = await fetch(request)
        if (networkRes && networkRes.ok) {
          void shellCache.put("/index.html", networkRes.clone())
        }
        return networkRes
      } catch {
        return (
          (await shellCache.match("/index.html")) ||
          (await shellCache.match("/")) ||
          (await matchPrecache("/offline.html")) ||
          (await matchPrecache("offline.html")) ||
          (await shellCache.match("/offline.html")) ||
          new Response(
            "<!doctype html><html><body><h1>Offline</h1><p>Reconnect to load Dengler.</p><button onclick='location.reload()'>Retry</button></body></html>",
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          )
        )
      }
    },
    {
      denylist: [/^\/api/, /^\/v1/, /^\/__/],
    }
  )
)

const TILE_HOST_PATTERNS = [
  "mt0.google.com",
  "mt1.google.com",
  "mt2.google.com",
  "mt3.google.com",
  "tile.openstreetmap.org",
  "tile.opentopomap.org",
  "elevation-tiles-prod",
  "arcgisonline.com",
]

function isTileRequest(url: string): boolean {
  return TILE_HOST_PATTERNS.some((host) => url.includes(host))
}

function isGlyphRequest(url: string): boolean {
  return url.includes("demotiles.maplibre.org/font/")
}

function isMediaRequest(url: string): boolean {
  return (
    url.includes("/media/") || url.includes("firebasestorage.googleapis.com")
  )
}

interface ParsedTile {
  kind: "google" | "xyz"
  url: URL
  z: number
  x: number
  y: number
  ext?: string
}

function parseTileCoords(rawUrl: string): ParsedTile | null {
  try {
    const u = new URL(rawUrl)
    if (u.hostname.includes("google.com")) {
      const z = Number(u.searchParams.get("z"))
      const x = Number(u.searchParams.get("x"))
      const y = Number(u.searchParams.get("y"))
      if (Number.isInteger(z) && Number.isInteger(x) && Number.isInteger(y)) {
        return { kind: "google", url: u, z, x, y }
      }
      return null
    }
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

function buildSubdomainVariants(urlString: string): string[] {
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

async function matchTileWithSubdomains(
  cache: Cache,
  urlString: string
): Promise<Response | null> {
  const exact = await cache.match(urlString)
  if (exact) return exact
  for (const variant of buildSubdomainVariants(urlString)) {
    if (variant === urlString) continue
    const hit = await cache.match(variant)
    if (hit) return hit
  }
  return null
}

async function overzoomCachedTile(
  cache: Cache,
  requestUrl: string
): Promise<Response | null> {
  if (
    typeof OffscreenCanvas === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return null
  }
  const parsed = parseTileCoords(requestUrl)
  if (!parsed || parsed.z <= 6) return null

  for (let dz = 1; dz <= 6; dz++) {
    const pz = parsed.z - dz
    if (pz < 5) break
    const px = parsed.x >> dz
    const py = parsed.y >> dz

    let parentUrl: string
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
        `/${pz}/${px}/${py}${parsed.ext ?? ".png"}`
      )
      parentUrl = u.toString()
    }

    const parentRes = await matchTileWithSubdomains(cache, parentUrl)
    if (!parentRes || parentRes.type === "opaque") continue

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
            .filter(
              (key) => key.startsWith("dengler-") && !KEEP_CACHES.has(key)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

/* -------------------------------------------------------------------------- */
/* Explicit offline map area tile precache (Google / XYZ tile templates)      */
/* -------------------------------------------------------------------------- */

const tilePrecacheJobs = new Map<
  string,
  { cancelled: boolean; quotaExceeded: boolean }
>()

async function broadcastToClients(
  message: unknown,
  source: Client | ServiceWorker | MessagePort | null
) {
  let sourceDelivered = false
  try {
    const clients = await self.clients.matchAll({
      includeUncontrolled: true,
      type: "window",
    })
    for (const client of clients) {
      try {
        client.postMessage(message)
        if (source && "id" in source && client.id === source.id) {
          sourceDelivered = true
        }
      } catch {
        // ignore individual client errors
      }
    }
  } catch {
    // ignore
  }
  if (!sourceDelivered && source && "postMessage" in source) {
    try {
      source.postMessage(message)
    } catch {
      // ignore
    }
  }
}

async function fetchTileForPrecache(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      cache: "no-cache",
    })
    if (res && (res.ok || res.type === "opaque")) return res
  } catch {
    // Retry as no-cors below
  }
  try {
    const res = await fetch(url, { mode: "no-cors", credentials: "omit" })
    if (res && (res.ok || res.type === "opaque")) return res
  } catch {
    // ignore
  }
  return null
}

const TILE_PROGRESS_INTERVAL = 25
const TILE_DELETE_CONCURRENCY = 32

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const e = err as { name?: string; message?: string; code?: number }
  return (
    e.name === "QuotaExceededError" ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message || ""))
  )
}

async function runTilePrecacheBatch({
  areaId,
  batchId,
  urls,
  concurrency,
  base,
  source,
}: {
  areaId: string
  batchId: string
  urls: string[]
  concurrency?: number
  base?: {
    done?: number
    total?: number
    succeeded?: number
    failed?: number
    bytes?: number
  }
  source: Client | ServiceWorker | MessagePort | null
}) {
  const job = tilePrecacheJobs.get(areaId) || {
    cancelled: false,
    quotaExceeded: false,
  }
  tilePrecacheJobs.set(areaId, job)

  const baseDone = Number(base?.done) || 0
  const baseTotal = Number(base?.total) || urls.length
  const baseSucceeded = Number(base?.succeeded) || 0
  const baseFailed = Number(base?.failed) || 0
  const baseBytes = Number(base?.bytes) || 0

  let batchDone = 0
  let batchSucceeded = 0
  let batchFailed = 0
  let batchBytes = 0
  let lastReportAt = 0

  const report = async () => {
    if (tilePrecacheJobs.get(areaId) !== job) return
    await broadcastToClients(
      {
        type: "TILE_PRECACHE_PROGRESS",
        areaId,
        batchId,
        done: baseDone + batchDone,
        total: baseTotal,
        failed: baseFailed + batchFailed,
        succeeded: baseSucceeded + batchSucceeded,
        bytes: baseBytes + batchBytes,
        finished: false,
        cancelled: job.cancelled,
        paused: false,
        error: job.quotaExceeded ? "quota_exceeded" : null,
      },
      source
    )
  }

  try {
    const cache = await caches.open(TILE_CACHE_NAME)
    await report()

    const total = urls.length
    let nextIndex = 0
    const workerCount = Math.max(
      1,
      Math.min(Math.min(Number(concurrency) || 6, 12), total || 1)
    )
    const workers = Array.from({ length: workerCount }, async () => {
      while (!job.cancelled && !job.quotaExceeded) {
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
            if (res) {
              const len = Number(res.headers.get("content-length"))
              try {
                await cache.put(url, res.clone())
                if (Number.isFinite(len) && len > 0) batchBytes += len
                ok = true
              } catch (putErr) {
                if (isQuotaError(putErr)) job.quotaExceeded = true
                ok = false
              }
            }
          }
        } catch (err) {
          if (isQuotaError(err)) job.quotaExceeded = true
          ok = false
        }
        if (ok) {
          batchSucceeded++
        } else {
          batchFailed++
        }
        batchDone++
        const now = Date.now()
        if (
          batchDone === total ||
          batchDone % TILE_PROGRESS_INTERVAL === 0 ||
          now - lastReportAt > 400
        ) {
          lastReportAt = now
          await report()
        }
      }
    })

    await Promise.all(workers)
    await report()
    await broadcastToClients(
      {
        type: "TILE_PRECACHE_BATCH_RESULT",
        areaId,
        batchId,
        succeeded: batchSucceeded,
        failed: batchFailed,
        bytes: batchBytes,
        cancelled: job.cancelled,
        quotaExceeded: job.quotaExceeded,
      },
      source
    )
  } catch (err) {
    const quota = isQuotaError(err)
    if (quota) job.quotaExceeded = true
    await broadcastToClients(
      {
        type: "TILE_PRECACHE_BATCH_RESULT",
        areaId,
        batchId,
        succeeded: batchSucceeded,
        failed: batchFailed,
        bytes: batchBytes,
        cancelled: job.cancelled,
        quotaExceeded: quota,
        error: quota ? "quota_exceeded" : "batch_failed",
      },
      source
    )
  }
}

async function deleteTileCacheUrls(urls: string[]) {
  const cache = await caches.open(TILE_CACHE_NAME)
  const valid = urls.filter((u) => typeof u === "string" && u.length > 0)
  if (valid.length === 0) return
  let nextIndex = 0
  const workerCount = Math.min(TILE_DELETE_CONCURRENCY, valid.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIndex++
      if (idx >= valid.length) return
      const rawUrl = valid[idx]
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
  })
  await Promise.all(workers)
}

self.addEventListener("message", (event) => {
  const data = event.data as Record<string, unknown> | null
  if (!data) return

  if (data.type === "BEGIN_TILE_PRECACHE") {
    const areaId = String(data.areaId || "")
    if (!areaId) return
    const existingJob = tilePrecacheJobs.get(areaId)
    if (existingJob) existingJob.cancelled = true
    tilePrecacheJobs.set(areaId, { cancelled: false, quotaExceeded: false })
    return
  }

  if (data.type === "PRECACHE_TILE_BATCH" && Array.isArray(data.urls)) {
    const areaId = String(data.areaId || `area_${Date.now()}`)
    const batchId = String(data.batchId || `batch_${Date.now()}`)
    const urls = data.urls.filter(
      (u): u is string => typeof u === "string" && u.length > 0
    )
    event.waitUntil(
      runTilePrecacheBatch({
        areaId,
        batchId,
        urls,
        concurrency:
          typeof data.concurrency === "number" ? data.concurrency : undefined,
        base:
          data.base && typeof data.base === "object"
            ? (data.base as {
                done?: number
                total?: number
                succeeded?: number
                failed?: number
                bytes?: number
              })
            : undefined,
        source: event.source,
      })
    )
    return
  }

  if (data.type === "CANCEL_TILE_PRECACHE") {
    const areaId = String(data.areaId || "")
    const job = tilePrecacheJobs.get(areaId)
    if (job) {
      job.cancelled = true
    } else if (areaId) {
      tilePrecacheJobs.set(areaId, { cancelled: true, quotaExceeded: false })
    }
    return
  }

  if (data.type === "DELETE_TILE_CACHE_URLS" && Array.isArray(data.urls)) {
    const urls = data.urls.filter((u): u is string => typeof u === "string")
    event.waitUntil(deleteTileCacheUrls(urls))
    return
  }

  if (data.type === "GET_TILE_CACHE_STATS") {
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
        await broadcastToClients(
          { type: "TILE_CACHE_STATS", requestId, entries, urls },
          event.source
        )
      })()
    )
  }
})

async function handleTileRequest(request: Request): Promise<Response> {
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

async function cacheFirst(
  cacheName: string,
  request: Request,
  offlineStatusText: string
): Promise<Response> {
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

async function staleWhileRevalidate(
  cacheName: string,
  request: Request
): Promise<Response> {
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
  return new Response("", {
    status: 504,
    statusText: "Offline asset unavailable",
  })
}

// Runtime caching routes are registered through Workbox so there is only one
// fetch listener (the Workbox router). Static build assets and manifest files
// are handled by precacheAndRoute above.
registerRoute(
  ({ url }) => isTileRequest(url.href),
  ({ request }) => handleTileRequest(request)
)

registerRoute(
  ({ url }) => isGlyphRequest(url.href),
  ({ request }) =>
    cacheFirst(GLYPH_CACHE_NAME, request, "Offline glyph unavailable")
)

registerRoute(
  ({ url }) =>
    isMediaRequest(url.href) &&
    !url.pathname.startsWith("/v1/") &&
    !url.pathname.startsWith("/api/"),
  ({ request }) => staleWhileRevalidate(MEDIA_CACHE_NAME, request)
)
