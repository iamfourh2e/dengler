import { MAP_STYLES, type MapStyleId } from "@/lib/map-styles"
import {
  STORE_OFFLINE_AREAS,
  idbDelete,
  idbGetAll,
  idbPut,
} from "@/lib/offline-map-store"

export const OFFLINE_AREA_MAX_TILES = 25_000
export const OFFLINE_AREA_MIN_ZOOM = 6
export const OFFLINE_AREA_MAX_ZOOM = 17
export const OFFLINE_AREA_MAX_ZOOM_LEVELS =
  OFFLINE_AREA_MAX_ZOOM - OFFLINE_AREA_MIN_ZOOM + 1
export const OFFLINE_TILE_ESTIMATE_BYTES = 18 * 1024
export const OFFLINE_TILE_CONCURRENCY = 6
export const OFFLINE_TILE_BATCH_SIZE = 400
export const OFFLINE_TILE_PROGRESS_INTERVAL = 25

/** Fallback bounds (Cambodia) when the map view has not reported yet. */
export const DEFAULT_CAMBODIA_BOUNDS = {
  west: 102.33,
  south: 10.41,
  east: 107.63,
  north: 14.69,
}

export interface OfflineAreaBounds {
  west: number
  south: number
  east: number
  north: number
}

export type OfflineAreaDownloadState =
  | "idle"
  | "downloading"
  | "paused"
  | "complete"

export interface OfflineArea {
  id: string
  label: string
  styleId: MapStyleId
  bounds: OfflineAreaBounds
  minZoom: number
  maxZoom: number
  tileCount: number
  urlTemplate: string
  created_at: string
  updated_at?: string
  downloaded_tiles?: number
  download_cursor?: number
  download_state?: OfflineAreaDownloadState
}

export interface TileCoord {
  z: number
  x: number
  y: number
}

const MAX_MERCATOR_LAT = 85.05112878

export function clampLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat))
}

export function lngLatToTile(
  lng: number,
  lat: number,
  z: number
): { x: number; y: number } {
  const n = 2 ** z
  const clampedLng = ((((lng + 180) % 360) + 360) % 360) - 180
  const latRad = (clampLat(lat) * Math.PI) / 180
  const x = Math.min(
    n - 1,
    Math.max(0, Math.floor(((clampedLng + 180) / 360) * n))
  )
  const y = Math.min(
    n - 1,
    Math.max(
      0,
      Math.floor(
        ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) /
          2) *
          n
      )
    )
  )
  return { x, y }
}

interface ZoomTileRange {
  z: number
  n: number
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

function tileRangeForZoom(
  bounds: OfflineAreaBounds,
  z: number
): ZoomTileRange | null {
  const n = 2 ** z
  const west = Math.max(-180, Math.min(180, bounds.west))
  const east = Math.max(-180, Math.min(180, bounds.east))
  if (
    ![west, east, bounds.south, bounds.north].every((v) => Number.isFinite(v))
  )
    return null
  const north = clampLat(Math.max(bounds.north, bounds.south))
  const south = clampLat(Math.min(bounds.north, bounds.south))
  let xMin = lngLatToTile(west, 0, z).x
  // lngLatToTile wraps +180 to x=0; keep an east edge of exactly 180 at the last column.
  let xMax = east === 180 && west < 180 ? n - 1 : lngLatToTile(east, 0, z).x
  if (east < west) {
    // Wraps the antimeridian: treat east as +360.
    xMax = n + lngLatToTile(east + 360, 0, z).x
  }
  if (xMin > xMax) {
    const tmp = xMin
    xMin = xMax
    xMax = tmp
  }
  const yMin = lngLatToTile(0, north, z).y
  const yMax = lngLatToTile(0, south, z).y
  return {
    z,
    n,
    xMin,
    xMax,
    yMin: Math.min(yMin, yMax),
    yMax: Math.max(yMin, yMax),
  }
}

export function tilesForBounds(
  bounds: OfflineAreaBounds,
  minZoom: number,
  maxZoom: number
): Generator<TileCoord> {
  const zMin = Math.max(0, Math.min(22, Math.round(minZoom)))
  const zMax = Math.max(zMin, Math.min(22, Math.round(maxZoom)))
  return (function* () {
    for (let z = zMin; z <= zMax; z++) {
      const range = tileRangeForZoom(bounds, z)
      if (!range) continue
      for (let y = range.yMin; y <= range.yMax; y++) {
        for (let rawX = range.xMin; rawX <= range.xMax; rawX++) {
          yield { z, x: ((rawX % range.n) + range.n) % range.n, y }
        }
      }
    }
  })()
}

export function countTiles(
  bounds: OfflineAreaBounds,
  minZoom: number,
  maxZoom: number
): number {
  const zMin = Math.max(0, Math.min(22, Math.round(minZoom)))
  const zMax = Math.max(zMin, Math.min(22, Math.round(maxZoom)))
  let total = 0
  for (let z = zMin; z <= zMax; z++) {
    const range = tileRangeForZoom(bounds, z)
    if (!range) continue
    total += (range.xMax - range.xMin + 1) * (range.yMax - range.yMin + 1)
  }
  return total
}

export function estimateBytes(tileCount: number): number {
  return Math.max(0, Math.round(tileCount)) * OFFLINE_TILE_ESTIMATE_BYTES
}

export function formatBytes(bytes: number, locale: "en" | "km" = "en"): string {
  const kb = bytes / 1024
  if (kb < 1024) {
    const value = Math.round(kb)
    return locale === "km"
      ? `ប្រហែល ${value.toLocaleString()} KB`
      : `~${value.toLocaleString()} KB`
  }
  const mb = kb / 1024
  const rounded = mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10
  return locale === "km"
    ? `ប្រហែល ${rounded.toLocaleString()} MB`
    : `~${rounded.toLocaleString()} MB`
}

export function primaryTileUrl(
  template: string,
  z: number,
  x: number,
  y: number
): string {
  return template
    .replaceAll("{z}", String(z))
    .replaceAll("{x}", String(x))
    .replaceAll("{y}", String(y))
    .replaceAll("{s}", "a")
    .replaceAll("{r}", "")
}

/** Primary download template for a map style (`tiles[0]`, currently `mt0.google.com` for Google styles). */
export function getDownloadableTileTemplate(
  styleId: MapStyleId
): string | null {
  const style = MAP_STYLES.find((s) => s.id === styleId)
  const template = style?.tiles?.[0]
  if (
    !template ||
    !template.includes("{z}") ||
    !template.includes("{x}") ||
    !template.includes("{y}")
  ) {
    return null
  }
  return template
}

export function isGoogleStyle(styleId: MapStyleId): boolean {
  return styleId.startsWith("google_")
}

export function enumerateAreaTileUrls(
  bounds: OfflineAreaBounds,
  minZoom: number,
  maxZoom: number,
  urlTemplate: string
): string[] {
  const urls: string[] = []
  for (const t of tilesForBounds(bounds, minZoom, maxZoom)) {
    urls.push(primaryTileUrl(urlTemplate, t.z, t.x, t.y))
  }
  return urls
}

export function areaTileUrls(area: OfflineArea): string[] {
  return enumerateAreaTileUrls(
    area.bounds,
    area.minZoom,
    area.maxZoom,
    area.urlTemplate
  )
}

/** Bounds for a circle around a point (used for one-tap "save map around checkpoint"). */
export function boundsForRadius(
  center: { lng: number; lat: number },
  radiusMeters: number
): OfflineAreaBounds {
  const dLat = radiusMeters / 111_320
  const cosLat = Math.max(0.05, Math.cos((center.lat * Math.PI) / 180))
  const dLng = radiusMeters / (111_320 * cosLat)
  return {
    west: Math.max(-180, center.lng - dLng),
    east: Math.min(180, center.lng + dLng),
    south: Math.max(-85, center.lat - dLat),
    north: Math.min(85, center.lat + dLat),
  }
}

export function boundsCenter(bounds: OfflineAreaBounds): {
  lng: number
  lat: number
} {
  return {
    lng: (bounds.west + bounds.east) / 2,
    lat: (bounds.south + bounds.north) / 2,
  }
}

export function seedOfflineAreaCaches(): void {
  // no-op placeholder kept for API symmetry
}

export async function loadOfflineAreas(): Promise<OfflineArea[]> {
  const rows = await idbGetAll<OfflineArea>(STORE_OFFLINE_AREAS)
  return rows
    .filter((a) => Boolean(a) && typeof a.id === "string" && Boolean(a.bounds))
    .sort((a, b) =>
      a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0
    )
}

export async function saveOfflineArea(area: OfflineArea): Promise<boolean> {
  return idbPut(STORE_OFFLINE_AREAS, area)
}

export async function deleteOfflineAreaRecord(id: string): Promise<boolean> {
  return idbDelete(STORE_OFFLINE_AREAS, id)
}

export async function getActiveServiceWorker(
  timeoutMs = 2500
): Promise<ServiceWorker | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator))
    return null
  if (navigator.serviceWorker.controller)
    return navigator.serviceWorker.controller
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), timeoutMs)
      }),
    ])
    if (!reg) return null
    return reg.active ?? reg.waiting ?? reg.installing ?? null
  } catch {
    return null
  }
}

export interface TilePrecacheProgressBase {
  done: number
  total: number
  succeeded: number
  failed: number
  bytes: number
}

export async function postBeginTilePrecache(
  areaId: string
): Promise<boolean> {
  try {
    const worker = await getActiveServiceWorker()
    if (!worker) return false
    worker.postMessage({ type: "BEGIN_TILE_PRECACHE", areaId })
    return true
  } catch {
    return false
  }
}

export async function postTilePrecacheBatch(message: {
  areaId: string
  batchId: string
  urls: string[]
  concurrency?: number
  base: TilePrecacheProgressBase
}): Promise<boolean> {
  try {
    const worker = await getActiveServiceWorker()
    if (!worker) return false
    worker.postMessage({
      type: "PRECACHE_TILE_BATCH",
      areaId: message.areaId,
      batchId: message.batchId,
      urls: message.urls,
      concurrency: message.concurrency ?? OFFLINE_TILE_CONCURRENCY,
      base: message.base,
    })
    return true
  } catch {
    return false
  }
}

export async function postCancelTilePrecache(areaId: string): Promise<void> {
  try {
    const worker = await getActiveServiceWorker()
    worker?.postMessage({ type: "CANCEL_TILE_PRECACHE", areaId })
  } catch {
    // ignore unavailable worker
  }
}

export async function postDeleteTileCacheUrls(urls: string[]): Promise<void> {
  if (urls.length === 0) return
  try {
    const worker = await getActiveServiceWorker()
    if (!worker) return
    const chunkSize = 2000
    for (let i = 0; i < urls.length; i += chunkSize) {
      worker.postMessage({
        type: "DELETE_TILE_CACHE_URLS",
        urls: urls.slice(i, i + chunkSize),
      })
    }
  } catch {
    // ignore unavailable worker
  }
}

export async function postGetTileCacheStats(
  requestId: string
): Promise<boolean> {
  const worker = await getActiveServiceWorker()
  if (!worker) return false
  worker.postMessage({ type: "GET_TILE_CACHE_STATS", requestId })
  return true
}

export function generateOfflineAreaId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `area_${crypto.randomUUID()}`
  }
  return `area_${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function clampZoomRange(
  minZoom: number,
  maxZoom: number
): { minZoom: number; maxZoom: number } {
  let min = Math.max(
    OFFLINE_AREA_MIN_ZOOM,
    Math.min(OFFLINE_AREA_MAX_ZOOM, Math.round(minZoom))
  )
  let max = Math.max(
    OFFLINE_AREA_MIN_ZOOM,
    Math.min(OFFLINE_AREA_MAX_ZOOM, Math.round(maxZoom))
  )
  if (max < min) max = min
  if (max - min + 1 > OFFLINE_AREA_MAX_ZOOM_LEVELS) {
    min = max - OFFLINE_AREA_MAX_ZOOM_LEVELS + 1
  }
  return { minZoom: min, maxZoom: max }
}
