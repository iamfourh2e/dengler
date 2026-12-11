import type { Checkpoint, Province } from "@/api/types"
import { GLYPHS_URL, MAP_STYLES, type MapStyleId } from "./map-styles"
import { getProvinceCenter } from "./osm-lookup"

export const TILE_CACHE_NAME = "dengler-map-tiles-v2"
export const GLYPH_CACHE_NAME = "dengler-glyphs-v1"
export const MAX_OFFLINE_TILES_AREA = 400
export const MAX_OFFLINE_TILES_PROVINCE = 900
export const MAX_OFFLINE_TILES_COUNTRY = 2800

const OFFLINE_PACKS_STORAGE_KEY = "dengler_offline_packs_v1"

/** Bounding box covering all of Cambodia (including Koh Rong, Kep, Cardamom, Ratanakiri). */
export const CAMBODIA_BOUNDS: GeoBounds = {
  west: 102.33,
  south: 9.91,
  east: 107.63,
  north: 14.69,
}

export type OfflinePackScope = "country_standard" | "country_detailed" | "province" | "viewport"

export interface OfflineSavedPack {
  id: string
  scope: OfflinePackScope
  styleId: MapStyleId
  province?: Province
  tileCount: number
  savedAt: string
}

export interface GeoBounds {
  west: number
  south: number
  east: number
  north: number
}

export interface TileCoord {
  z: number
  x: number
  y: number
}

export interface OfflineTileProgress {
  completed: number
  total: number
  cachedHits: number
  fetched: number
  failed: number
}

export interface OfflineTileStats {
  tileCount: number
  glyphCount: number
  approxBytes: number
}

function clampLat(lat: number): number {
  return Math.max(-85.0511, Math.min(85.0511, lat))
}

function lngToTileX(lng: number, z: number): number {
  const n = 2 ** z
  return Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)))
}

function latToTileY(lat: number, z: number): number {
  const n = 2 ** z
  const rad = (clampLat(lat) * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)
  return Math.max(0, Math.min(n - 1, y))
}

function pushTilesForBounds(
  into: Map<string, TileCoord>,
  bounds: GeoBounds,
  minZoom: number,
  maxZoom: number,
  maxTotal: number
): boolean {
  const clampedMin = Math.max(4, Math.min(18, Math.floor(minZoom)))
  const clampedMax = Math.max(clampedMin, Math.min(18, Math.floor(maxZoom)))

  for (let z = clampedMin; z <= clampedMax; z++) {
    const xMin = lngToTileX(bounds.west, z)
    const xMax = lngToTileX(bounds.east, z)
    const yMin = latToTileY(bounds.north, z)
    const yMax = latToTileY(bounds.south, z)

    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        const key = `${z}/${x}/${y}`
        if (!into.has(key)) {
          if (into.size >= maxTotal) {
            return true
          }
          into.set(key, { z, x, y })
        }
      }
    }
  }
  return false
}

/** Enumerates map tile coordinates covering `bounds` across zoom levels [minZoom..maxZoom]. */
export function buildTileCoordsForBounds(
  bounds: GeoBounds,
  minZoom: number,
  maxZoom: number,
  maxTiles = MAX_OFFLINE_TILES_AREA
): { tiles: TileCoord[]; effectiveMaxZoom: number; truncated: boolean } {
  const map = new Map<string, TileCoord>()
  const clampedMin = Math.max(4, Math.min(18, Math.floor(minZoom)))
  const clampedMax = Math.max(clampedMin, Math.min(18, Math.floor(maxZoom)))
  let effectiveMaxZoom = clampedMin
  let truncated = false

  for (let z = clampedMin; z <= clampedMax; z++) {
    const xMin = lngToTileX(bounds.west, z)
    const xMax = lngToTileX(bounds.east, z)
    const yMin = latToTileY(bounds.north, z)
    const yMax = latToTileY(bounds.south, z)
    const levelCount = (xMax - xMin + 1) * (yMax - yMin + 1)
    if (map.size > 0 && map.size + levelCount > maxTiles) {
      truncated = true
      break
    }
    if (pushTilesForBounds(map, bounds, z, z, maxTiles)) {
      truncated = true
      break
    }
    effectiveMaxZoom = z
  }

  return { tiles: Array.from(map.values()), effectiveMaxZoom, truncated }
}

/** Builds a bounded box around a point (in degrees). */
function boundsAroundPoint(lng: number, lat: number, halfSpanLng: number, halfSpanLat: number): GeoBounds {
  return {
    west: lng - halfSpanLng,
    south: lat - halfSpanLat,
    east: lng + halfSpanLng,
    north: lat + halfSpanLat,
  }
}

/** Computes deduplicated tile coordinates for country, province, or viewport offline packs. */
export function buildPackTileCoords(options: {
  scope: OfflinePackScope
  styleId: MapStyleId
  viewportBounds?: GeoBounds
  viewportZoom?: number
  province?: Province
  checkpoints?: Checkpoint[]
}): TileCoord[] {
  const styleOpt = MAP_STYLES.find((s) => s.id === options.styleId) ?? MAP_STYLES[0]
  const maxStyleZoom = styleOpt.maxzoom

  if (options.scope === "country_standard") {
    return buildTileCoordsForBounds(
      CAMBODIA_BOUNDS,
      6,
      Math.min(11, maxStyleZoom),
      MAX_OFFLINE_TILES_COUNTRY
    ).tiles
  }

  if (options.scope === "country_detailed") {
    const tileMap = new Map<string, TileCoord>()
    // 1. Full Cambodia coverage at z6..z11 (~1,220 tiles; Service Worker overzooms higher zooms offline)
    pushTilesForBounds(
      tileMap,
      CAMBODIA_BOUNDS,
      6,
      Math.min(11, maxStyleZoom),
      MAX_OFFLINE_TILES_COUNTRY
    )
    // 2. Extra street/trail detail (z12..z13) around every published checkpoint
    const cps = options.checkpoints ?? []
    for (const cp of cps) {
      if (!cp.location || !Number.isFinite(cp.location.lng) || !Number.isFinite(cp.location.lat)) {
        continue
      }
      const cpBox = boundsAroundPoint(cp.location.lng, cp.location.lat, 0.035, 0.03)
      const capped = pushTilesForBounds(
        tileMap,
        cpBox,
        12,
        Math.min(13, maxStyleZoom),
        MAX_OFFLINE_TILES_COUNTRY
      )
      if (capped) break
    }
    return Array.from(tileMap.values())
  }

  if (options.scope === "province" && options.province) {
    const tileMap = new Map<string, TileCoord>()
    const cps = (options.checkpoints ?? []).filter((c) => c.province === options.province)
    let provBounds: GeoBounds
    if (cps.length >= 2) {
      let west = Infinity
      let south = Infinity
      let east = -Infinity
      let north = -Infinity
      for (const cp of cps) {
        west = Math.min(west, cp.location.lng)
        south = Math.min(south, cp.location.lat)
        east = Math.max(east, cp.location.lng)
        north = Math.max(north, cp.location.lat)
      }
      provBounds = {
        west: west - 0.18,
        south: south - 0.15,
        east: east + 0.18,
        north: north + 0.15,
      }
    } else {
      const center = getProvinceCenter(options.province) ?? { lng: 104.9, lat: 12.1 }
      provBounds = boundsAroundPoint(center.lng, center.lat, 0.4, 0.35)
    }

    pushTilesForBounds(
      tileMap,
      provBounds,
      8,
      Math.min(12, maxStyleZoom),
      MAX_OFFLINE_TILES_PROVINCE
    )
    for (const cp of cps) {
      if (
        pushTilesForBounds(
          tileMap,
          boundsAroundPoint(cp.location.lng, cp.location.lat, 0.03, 0.025),
          13,
          Math.min(14, maxStyleZoom),
          MAX_OFFLINE_TILES_PROVINCE
        )
      ) {
        break
      }
    }
    return Array.from(tileMap.values())
  }

  // Viewport fallback
  const bounds = options.viewportBounds ?? {
    west: 103.5,
    south: 10.4,
    east: 106.2,
    north: 13.6,
  }
  const baseZoom = options.viewportZoom ?? 9
  const minZoom = Math.max(6, Math.min(12, Math.floor(baseZoom) - 1))
  const maxZoom = Math.max(minZoom + 1, Math.min(15, Math.ceil(baseZoom) + 2, maxStyleZoom))
  return buildTileCoordsForBounds(bounds, minZoom, maxZoom, MAX_OFFLINE_TILES_AREA).tiles
}

export function estimatePackBytes(tileCount: number): number {
  return tileCount * 18_432
}

function buildTileUrl(template: string, coord: TileCoord): string {
  return template
    .replace("{z}", String(coord.z))
    .replace("{x}", String(coord.x))
    .replace("{y}", String(coord.y))
}

/** Essential font glyph PBF ranges for English (0-255) and Khmer (6144-6399) map labels. */
function buildEssentialGlyphUrls(): string[] {
  const fontstacks = ["Open Sans Semibold", "Noto Sans Regular"]
  const ranges = ["0-255", "256-511", "6144-6399"]
  const urls: string[] = []
  for (const fontstack of fontstacks) {
    for (const range of ranges) {
      urls.push(
        GLYPHS_URL.replace("{fontstack}", encodeURIComponent(fontstack)).replace("{range}", range)
      )
    }
  }
  return urls
}

export function loadSavedOfflinePacks(): OfflineSavedPack[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(OFFLINE_PACKS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as OfflineSavedPack[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function recordSavedOfflinePack(pack: OfflineSavedPack): void {
  if (typeof window === "undefined") return
  try {
    const prev = loadSavedOfflinePacks().filter((p) => p.id !== pack.id)
    window.localStorage.setItem(OFFLINE_PACKS_STORAGE_KEY, JSON.stringify([pack, ...prev].slice(0, 12)))
  } catch {
    // ignore storage errors
  }
}

/** Downloads map tiles for a country, province, or viewport pack into Cache Storage. */
export async function downloadOfflinePack(options: {
  scope: OfflinePackScope
  styleId: MapStyleId
  viewportBounds?: GeoBounds
  viewportZoom?: number
  province?: Province
  checkpoints?: Checkpoint[]
  onProgress?: (progress: OfflineTileProgress) => void
  signal?: AbortSignal
}): Promise<OfflineTileProgress> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return { completed: 0, total: 0, cachedHits: 0, fetched: 0, failed: 0 }
  }

  // Ask browser for persistent storage so country-wide tile caches aren't evicted
  if (navigator.storage && typeof navigator.storage.persist === "function") {
    void navigator.storage.persist().catch(() => false)
  }

  const styleOpt = MAP_STYLES.find((s) => s.id === options.styleId) ?? MAP_STYLES[0]
  const tiles = buildPackTileCoords(options)

  const tileCache = await caches.open(TILE_CACHE_NAME)
  const glyphCache = await caches.open(GLYPH_CACHE_NAME)

  // Warm essential MapLibre label glyphs (ASCII + Khmer) so pin names render offline
  const glyphUrls = buildEssentialGlyphUrls()
  await Promise.allSettled(
    glyphUrls.map(async (url) => {
      if (options.signal?.aborted) return
      const existing = await glyphCache.match(url)
      if (existing) return
      const res = await fetch(url, { signal: options.signal })
      if (res.ok) {
        await glyphCache.put(url, res)
      }
    })
  )

  const progress: OfflineTileProgress = {
    completed: 0,
    total: tiles.length,
    cachedHits: 0,
    fetched: 0,
    failed: 0,
  }
  options.onProgress?.({ ...progress })

  const templates = styleOpt.tiles
  let cursor = 0
  const concurrency = templates.length > 1 ? 8 : 4

  async function worker() {
    while (cursor < tiles.length) {
      if (options.signal?.aborted) return
      const idx = cursor++
      const coord = tiles[idx]
      const template = templates[(coord.x + coord.y) % templates.length]
      const url = buildTileUrl(template, coord)
      try {
        const hit = await tileCache.match(url)
        if (hit) {
          progress.cachedHits++
        } else {
          const res = await fetch(url, { signal: options.signal, mode: "cors" }).catch(() =>
            fetch(url, { signal: options.signal, mode: "no-cors" })
          )
          if (res && (res.ok || res.type === "opaque")) {
            await tileCache.put(url, res.clone())
            progress.fetched++
          } else {
            progress.failed++
          }
        }
      } catch {
        if (options.signal?.aborted) return
        progress.failed++
      } finally {
        progress.completed++
        if (progress.completed % 4 === 0 || progress.completed === progress.total) {
          options.onProgress?.({ ...progress })
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, tiles.length) }, () => worker()))

  if (!options.signal?.aborted && progress.total > 0) {
    const id = `${options.scope}:${options.styleId}:${options.province ?? "ALL"}`
    recordSavedOfflinePack({
      id,
      scope: options.scope,
      styleId: options.styleId,
      province: options.province,
      tileCount: progress.cachedHits + progress.fetched,
      savedAt: new Date().toISOString(),
    })
  }

  return progress
}

export async function getOfflineTileStats(): Promise<OfflineTileStats> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return { tileCount: 0, glyphCount: 0, approxBytes: 0 }
  }
  try {
    const [tileCache, glyphCache] = await Promise.all([
      caches.open(TILE_CACHE_NAME),
      caches.open(GLYPH_CACHE_NAME),
    ])
    const [tileKeys, glyphKeys] = await Promise.all([tileCache.keys(), glyphCache.keys()])
    const approxBytes = tileKeys.length * 18_432 + glyphKeys.length * 35_840
    return {
      tileCount: tileKeys.length,
      glyphCount: glyphKeys.length,
      approxBytes,
    }
  } catch {
    return { tileCount: 0, glyphCount: 0, approxBytes: 0 }
  }
}

export async function clearOfflineTileCache(): Promise<void> {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(OFFLINE_PACKS_STORAGE_KEY)
  } catch {
    // ignore
  }
  if (!("caches" in window)) return
  await Promise.all([caches.delete(TILE_CACHE_NAME), caches.delete(GLYPH_CACHE_NAME)])
}
