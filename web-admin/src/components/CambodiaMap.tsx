import { useEffect, useRef, useState } from "react"
import * as maplibregl from "maplibre-gl"
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import "maplibre-gl/dist/maplibre-gl.css"
import { Box, Check, ChevronDown, Layers, Maximize2, Minimize2 } from "lucide-react"
import type { Checkpoint, CheckpointCategory, GeoPoint, Locale, SafetyLevel, SafetyZone } from "@/api/types"
import { buildCategoryPinElement, buildVehicleSvgElement, getCategoryColor, getCategoryPinImageId, registerCategoryMapIcons, type NavVehicleType } from "@/lib/category-icons"
import { t, type TranslationKey } from "@/lib/i18n"

maplibregl.setWorkerUrl(maplibreWorkerUrl)

const TILE_URL =
  (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ||
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png"

export type MapStyleId =
  | "osm"
  | "google_satellite"
  | "google_hybrid"
  | "google_terrain"
  | "opentopo"
  | "google_dark"

interface MapStyleOption {
  id: MapStyleId
  label: string
  sublabel: string
  layerId: string
  tiles: string[]
  maxzoom: number
  attribution: string
  paint?: maplibregl.RasterLayerSpecification["paint"]
}

const STYLE_I18N: Record<MapStyleId, { label: TranslationKey; sublabel: TranslationKey }> = {
  osm: { label: "mapStyleStreet", sublabel: "mapStyleStreetSub" },
  google_satellite: { label: "mapStyleSatellite", sublabel: "mapStyleSatelliteSub" },
  google_hybrid: { label: "mapStyleHybrid", sublabel: "mapStyleHybridSub" },
  google_terrain: { label: "mapStyleTerrain", sublabel: "mapStyleTerrainSub" },
  opentopo: { label: "mapStyleTerrain", sublabel: "mapStyleTerrainSub" },
  google_dark: { label: "mapStyleDark", sublabel: "mapStyleDarkSub" },
}

const MAP_STYLES: MapStyleOption[] = [
  {
    id: "osm",
    label: "Street Map",
    sublabel: "OpenStreetMap",
    layerId: "osm-tiles",
    tiles: [TILE_URL],
    maxzoom: 19,
    attribution: "© OpenStreetMap contributors",
  },
  {
    id: "google_satellite",
    label: "Google Satellite",
    sublabel: "Pure imagery",
    layerId: "google-satellite-tiles",
    tiles: [
      "https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
      "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
      "https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
      "https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
    ],
    maxzoom: 21,
    attribution: "Map data © Google",
  },
  {
    id: "google_hybrid",
    label: "Google Hybrid",
    sublabel: "Satellite + Labels",
    layerId: "google-hybrid-tiles",
    tiles: [
      "https://mt0.google.com/vt/lyrs=y&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt1.google.com/vt/lyrs=y&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt2.google.com/vt/lyrs=y&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt3.google.com/vt/lyrs=y&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
    ],
    maxzoom: 21,
    attribution: "Map data © Google",
  },
  {
    id: "google_terrain",
    label: "Google Terrain",
    sublabel: "Relief & Roads",
    layerId: "google-terrain-tiles",
    tiles: [
      "https://mt0.google.com/vt/lyrs=p&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt1.google.com/vt/lyrs=p&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt2.google.com/vt/lyrs=p&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt3.google.com/vt/lyrs=p&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
    ],
    maxzoom: 20,
    attribution: "Map data © Google",
  },
  {
    id: "opentopo",
    label: "Topo / Outdoor",
    sublabel: "Hiking contours",
    layerId: "opentopo-tiles",
    tiles: [
      "https://a.tile.opentopomap.org/{z}/{x}/{y}.png",
      "https://b.tile.opentopomap.org/{z}/{x}/{y}.png",
      "https://c.tile.opentopomap.org/{z}/{x}/{y}.png",
    ],
    maxzoom: 17,
    attribution: "© OpenTopoMap (CC-BY-SA)",
  },
  {
    id: "google_dark",
    label: "Google Dark Mode",
    sublabel: "Dark + Crisp Labels",
    layerId: "google-dark-tiles",
    tiles: [
      "https://mt0.google.com/vt/lyrs=h&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt1.google.com/vt/lyrs=h&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt2.google.com/vt/lyrs=h&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
      "https://mt3.google.com/vt/lyrs=h&apistyle=s.t%3A2%7Cp.v%3Aoff&x={x}&y={y}&z={z}",
    ],
    maxzoom: 21,
    attribution: "Map data © Google",
  },
]

const TERRAIN_DEM_URL =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

const GLYPHS_URL = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf"

const CAMBODIA_CENTER: [number, number] = [104.9, 12.1]

function circlePolygon(center: GeoPoint, radiusMeters: number, points = 64): number[][] {
  const coords: number[][] = []
  const earthRadius = 6371008.8
  const latRad = (center.lat * Math.PI) / 180
  const lngRad = (center.lng * Math.PI) / 180
  const angularDist = radiusMeters / earthRadius

  for (let i = 0; i <= points; i++) {
    const bearing = (i * 2 * Math.PI) / points
    const sinLat =
      Math.sin(latRad) * Math.cos(angularDist) +
      Math.cos(latRad) * Math.sin(angularDist) * Math.cos(bearing)
    const pLat = Math.asin(sinLat)
    const pLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(latRad),
        Math.cos(angularDist) - Math.sin(latRad) * Math.sin(pLat)
      )
    coords.push([(pLng * 180) / Math.PI, (pLat * 180) / Math.PI])
  }
  return coords
}

function levelColor(level: SafetyLevel): string {
  switch (level) {
    case "SAFETY_LEVEL_SAFE":
      return "#10b981"
    case "SAFETY_LEVEL_CAUTION":
      return "#f59e0b"
    case "SAFETY_LEVEL_RESTRICTED":
      return "#ef4444"
    default:
      return "#64748b"
  }
}

function isLightMapStyle(style: MapStyleId): boolean {
  return style === "osm" || style === "google_terrain" || style === "opentopo"
}

function checkpointPriority(cp: Checkpoint): number {
  const base =
    cp.safety.status === "SAFETY_LEVEL_RESTRICTED"
      ? 0
      : cp.safety.status === "SAFETY_LEVEL_CAUTION"
        ? 10
        : 20
  const verifiedBonus = cp.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED" ? 1 : 0
  const confirmBonus = Math.min(cp.safety.confirm_count ?? 0, 5) * 0.1
  return base - verifiedBonus - confirmBonus
}

function buildCheckpointsGeoJSON(list: Checkpoint[], locale: Locale = "en") {
  return {
    type: "FeatureCollection" as const,
    features: list
      .filter((cp) => cp.location && Number.isFinite(cp.location.lng) && Number.isFinite(cp.location.lat))
      .map((cp) => ({
        type: "Feature" as const,
        properties: {
          id: cp.id,
          name: cp.name.en,
          label: locale === "km" && cp.name.km?.trim() ? cp.name.km : cp.name.en,
          color: getCategoryColor(cp.category),
          pinId: getCategoryPinImageId(cp.category),
          priority: checkpointPriority(cp),
        },
        geometry: {
          type: "Point" as const,
          coordinates: [cp.location.lng, cp.location.lat],
        },
      })),
  }
}

function buildZonesGeoJSON(list: SafetyZone[]) {
  return {
    type: "FeatureCollection" as const,
    features: list
      .filter((z) => z.center && Number.isFinite(z.center.lng) && Number.isFinite(z.center.lat) && z.radius_m > 0)
      .map((z) => ({
        type: "Feature" as const,
        properties: {
          id: z.id,
          color: levelColor(z.level),
          expired: z.review_state === "REVIEW_STATE_EXPIRED_PENDING_REVIEW",
        },
        geometry: {
          type: "Polygon" as const,
          coordinates: [circlePolygon(z.center, z.radius_m)],
        },
      })),
  }
}

function buildPreviewGeoJSON(pt: GeoPoint | null | undefined, radius: number | undefined) {
  if (!pt || !radius || radius < 10) {
    return { type: "FeatureCollection" as const, features: [] }
  }
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Polygon" as const,
          coordinates: [circlePolygon(pt, radius)],
        },
      },
    ],
  }
}

function computeGeoBearing(fromLng: number, fromLat: number, toLng: number, toLat: number): number {
  const lat1 = (fromLat * Math.PI) / 180
  const lat2 = (toLat * Math.PI) / 180
  const dLng = ((toLng - fromLng) * Math.PI) / 180
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

function snapToRouteWithBearing(
  origin: GeoPoint,
  path: [number, number][] | null | undefined,
  fallbackBearing: number,
  lookaheadMeters = 22
): { lng: number; lat: number; bearing: number } {
  if (!path || path.length < 2) {
    return { lng: origin.lng, lat: origin.lat, bearing: fallbackBearing }
  }

  const metersPerDegLat = 111320
  const metersPerDegLng = Math.max(1, Math.cos((origin.lat * Math.PI) / 180) * 111320)

  let bestSegIdx = 0
  let bestT = 0
  let bestDistSqM = Infinity
  let bestLng = path[0][0]
  let bestLat = path[0][1]

  for (let i = 0; i < path.length - 1; i++) {
    const ax = (path[i][0] - origin.lng) * metersPerDegLng
    const ay = (path[i][1] - origin.lat) * metersPerDegLat
    const bx = (path[i + 1][0] - origin.lng) * metersPerDegLng
    const by = (path[i + 1][1] - origin.lat) * metersPerDegLat
    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0
    const px = ax + t * dx
    const py = ay + t * dy
    const distSqM = px * px + py * py
    if (distSqM < bestDistSqM) {
      bestDistSqM = distSqM
      bestSegIdx = i
      bestT = t
      bestLng = path[i][0] + t * (path[i + 1][0] - path[i][0])
      bestLat = path[i][1] + t * (path[i + 1][1] - path[i][1])
    }
  }

  // Only snap vehicle to road when within 45m of the route polyline
  if (bestDistSqM > 45 * 45) {
    return { lng: origin.lng, lat: origin.lat, bearing: fallbackBearing }
  }

  // Walk forward along the route polyline by lookaheadMeters to get a stable road heading
  let remainingM = lookaheadMeters
  let curLng = bestLng
  let curLat = bestLat
  let targetLng = path[path.length - 1][0]
  let targetLat = path[path.length - 1][1]

  for (let i = bestSegIdx; i < path.length - 1; i++) {
    const nextLng = path[i + 1][0]
    const nextLat = path[i + 1][1]
    const segDx = (nextLng - curLng) * metersPerDegLng
    const segDy = (nextLat - curLat) * metersPerDegLat
    const segLenM = Math.hypot(segDx, segDy)
    if (segLenM >= remainingM && segLenM > 0.5) {
      const frac = remainingM / segLenM
      targetLng = curLng + frac * (nextLng - curLng)
      targetLat = curLat + frac * (nextLat - curLat)
      break
    }
    remainingM -= segLenM
    curLng = nextLng
    curLat = nextLat
    // If bestT was ~1 on the very last segment, still use that segment's direction
    if (i === path.length - 2 && bestT > 0.98) {
      const prevLng = path[i][0]
      const prevLat = path[i][1]
      return {
        lng: bestLng,
        lat: bestLat,
        bearing: computeGeoBearing(prevLng, prevLat, nextLng, nextLat),
      }
    }
  }

  const headingDistM = Math.hypot(
    (targetLng - bestLng) * metersPerDegLng,
    (targetLat - bestLat) * metersPerDegLat
  )
  const roadBearing =
    headingDistM > 0.5
      ? computeGeoBearing(bestLng, bestLat, targetLng, targetLat)
      : fallbackBearing

  return { lng: bestLng, lat: bestLat, bearing: roadBearing }
}

function buildRouteGeoJSON(
  routePath: [number, number][] | null | undefined,
  routeOrigin: GeoPoint | null | undefined
) {
  const features: Array<{
    type: "Feature"
    properties: { kind: "line" | "origin" }
    geometry:
      | { type: "LineString"; coordinates: [number, number][] }
      | { type: "Point"; coordinates: [number, number] }
  }> = []
  if (routePath && routePath.length >= 2) {
    features.push({
      type: "Feature",
      properties: { kind: "line" },
      geometry: { type: "LineString", coordinates: routePath },
    })
  }
  if (routeOrigin && Number.isFinite(routeOrigin.lng) && Number.isFinite(routeOrigin.lat)) {
    features.push({
      type: "Feature",
      properties: { kind: "origin" },
      geometry: { type: "Point", coordinates: [routeOrigin.lng, routeOrigin.lat] },
    })
  }
  return { type: "FeatureCollection" as const, features }
}

export interface MapViewInfo {
  lng: number
  lat: number
  zoom: number
  bounds: {
    west: number
    south: number
    east: number
    north: number
  }
}

export interface CambodiaMapProps {
  checkpoints?: Checkpoint[]
  safetyZones?: SafetyZone[]
  selectedPoint?: GeoPoint | null
  selectedCategory?: CheckpointCategory
  selectedSafetyLevel?: SafetyLevel
  previewRadiusM?: number
  routePath?: [number, number][] | null
  routeOrigin?: GeoPoint | null
  navActive?: boolean
  navVehicle?: NavVehicleType
  navBearing?: number
  navigationCamera?: { lng: number; lat: number; bearing?: number; pitch?: number; zoom?: number } | null
  focusTarget?: { lng: number; lat: number; zoom?: number } | null
  bottomSheetOpen?: boolean
  onSelectCheckpoint?: (cp: Checkpoint) => void
  onPickLocation?: (pt: GeoPoint) => void
  onStyleChange?: (style: MapStyleId) => void
  onViewChange?: (view: MapViewInfo) => void
  defaultSatellite?: boolean
  defaultStyle?: MapStyleId
  locale?: Locale
  className?: string
}

export function CambodiaMap({
  checkpoints = [],
  safetyZones = [],
  selectedPoint,
  selectedCategory,
  selectedSafetyLevel,
  previewRadiusM,
  routePath,
  routeOrigin,
  navActive = false,
  navVehicle = "car",
  navBearing = 0,
  navigationCamera,
  focusTarget,
  bottomSheetOpen = false,
  onSelectCheckpoint,
  onPickLocation,
  onStyleChange,
  onViewChange,
  defaultSatellite = false,
  defaultStyle,
  locale = "en",
  className = "h-full w-full",
}: CambodiaMapProps) {
  const [mapStyle, setMapStyle] = useState<MapStyleId>(
    defaultStyle ?? (defaultSatellite ? "google_satellite" : "google_hybrid")
  )
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const [is3D, setIs3D] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const styleMenuRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null)
  const vehicleMarkerRef = useRef<maplibregl.Marker | null>(null)
  const is3DRef = useRef(is3D)
  const mapStyleRef = useRef(mapStyle)
  const bottomSheetOpenRef = useRef(bottomSheetOpen)
  useEffect(() => {
    bottomSheetOpenRef.current = bottomSheetOpen
  }, [bottomSheetOpen])

  const onPickRef = useRef(onPickLocation)
  const onSelectRef = useRef(onSelectCheckpoint)
  const onStyleChangeRef = useRef(onStyleChange)
  const onViewChangeRef = useRef(onViewChange)
  const initialFocusRef = useRef(focusTarget)
  const skipInitialFlyRef = useRef(Boolean(focusTarget))
  const checkpointByIdRef = useRef<Map<string, Checkpoint>>(new Map())
  const checkpointsRef = useRef<Checkpoint[]>(checkpoints)
  const localeRef = useRef<Locale>(locale)
  const safetyZonesRef = useRef<SafetyZone[]>(safetyZones)
  const selectedPointRef = useRef<GeoPoint | null | undefined>(selectedPoint)
  const previewRadiusRef = useRef<number | undefined>(previewRadiusM)
  const routePathRef = useRef<[number, number][] | null | undefined>(routePath)
  const routeOriginRef = useRef<GeoPoint | null | undefined>(routeOrigin)
  const navigationCameraRef = useRef(navigationCamera)

  useEffect(() => {
    is3DRef.current = is3D
    mapStyleRef.current = mapStyle
    onPickRef.current = onPickLocation
    onSelectRef.current = onSelectCheckpoint
    onStyleChangeRef.current = onStyleChange
    onViewChangeRef.current = onViewChange
    checkpointsRef.current = checkpoints
    localeRef.current = locale
    safetyZonesRef.current = safetyZones
    selectedPointRef.current = selectedPoint
    previewRadiusRef.current = previewRadiusM
    routePathRef.current = routePath
    routeOriginRef.current = routeOrigin
    navigationCameraRef.current = navigationCamera
  }, [
    is3D,
    mapStyle,
    onPickLocation,
    onSelectCheckpoint,
    onStyleChange,
    onViewChange,
    checkpoints,
    locale,
    safetyZones,
    selectedPoint,
    previewRadiusM,
    routePath,
    routeOrigin,
    navigationCamera,
  ])

  useEffect(() => {
    if (!styleMenuOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (styleMenuRef.current && !styleMenuRef.current.contains(e.target as Node)) {
        setStyleMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    return () => document.removeEventListener("mousedown", handlePointerDown)
  }, [styleMenuOpen])

  useEffect(() => {
    if (!containerRef.current) return

    const basemapSources = Object.fromEntries(
      MAP_STYLES.map((s) => [
        s.id,
        {
          type: "raster" as const,
          tiles: s.tiles,
          tileSize: 256,
          maxzoom: s.maxzoom,
          attribution: s.attribution,
        },
      ])
    )

    const basemapLayers: maplibregl.LayerSpecification[] = MAP_STYLES.map((s) => ({
      id: s.layerId,
      type: "raster",
      source: s.id,
      layout: { visibility: s.id === mapStyleRef.current ? "visible" : "none" },
      ...(s.paint ? { paint: s.paint } : {}),
    }))

    // Declare all GeoJSON sources & WebGL layers directly in the initial style
    // so points and safety zones render on Frame 1 without waiting for map.on("load").
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: GLYPHS_URL,
        sources: {
          ...basemapSources,
          "terrain-dem": {
            type: "raster-dem",
            tiles: [TERRAIN_DEM_URL],
            tileSize: 256,
            maxzoom: 15,
            encoding: "terrarium",
          },
          "hillshade-dem": {
            type: "raster-dem",
            tiles: [TERRAIN_DEM_URL],
            tileSize: 256,
            maxzoom: 15,
            encoding: "terrarium",
          },
          "safety-zones": {
            type: "geojson",
            data: buildZonesGeoJSON(safetyZonesRef.current),
          },
          "preview-circle": {
            type: "geojson",
            data: buildPreviewGeoJSON(selectedPointRef.current, previewRadiusRef.current),
          },
          route: {
            type: "geojson",
            data: buildRouteGeoJSON(routePathRef.current, routeOriginRef.current),
          },
          checkpoints: {
            type: "geojson",
            data: buildCheckpointsGeoJSON(checkpointsRef.current, localeRef.current),
            cluster: false,
          },
        },
        layers: [
          {
            id: "google-dark-bg",
            type: "background",
            layout: { visibility: mapStyleRef.current === "google_dark" ? "visible" : "none" },
            paint: { "background-color": "#111827" },
          },
          ...basemapLayers,
          {
            id: "terrain-hillshade",
            type: "hillshade",
            source: "hillshade-dem",
            layout: { visibility: "none" },
            paint: {
              "hillshade-exaggeration": 0.35,
              "hillshade-shadow-color": "#1e293b",
              "hillshade-highlight-color": "#ffffff",
            },
          },
          {
            id: "safety-zones-fill",
            type: "fill",
            source: "safety-zones",
            layout: { visibility: "visible" },
            paint: {
              "fill-color": ["get", "color"],
              "fill-opacity": 0.22,
            },
          },
          {
            id: "safety-zones-extrusion",
            type: "fill-extrusion",
            source: "safety-zones",
            layout: { visibility: "none" },
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-height": 220,
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.26,
            },
          },
          {
            id: "safety-zones-line-active",
            type: "line",
            source: "safety-zones",
            filter: ["!=", ["get", "expired"], true],
            paint: {
              "line-color": ["get", "color"],
              "line-width": 2.5,
            },
          },
          {
            id: "safety-zones-line-expired",
            type: "line",
            source: "safety-zones",
            filter: ["==", ["get", "expired"], true],
            paint: {
              "line-color": ["get", "color"],
              "line-width": 2.5,
              "line-dasharray": [2, 2],
            },
          },
          {
            id: "preview-circle-fill",
            type: "fill",
            source: "preview-circle",
            paint: { "fill-color": "#3b82f6", "fill-opacity": 0.18 },
          },
          {
            id: "preview-circle-line",
            type: "line",
            source: "preview-circle",
            paint: { "line-color": "#2563eb", "line-width": 2 },
          },
          {
            id: "route-line-casing",
            type: "line",
            source: "route",
            filter: ["==", ["get", "kind"], "line"],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 },
          },
          {
            id: "route-line",
            type: "line",
            source: "route",
            filter: ["==", ["get", "kind"], "line"],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#2563eb", "line-width": 5 },
          },
          {
            id: "route-origin",
            type: "circle",
            source: "route",
            filter: ["==", ["get", "kind"], "origin"],
            paint: {
              "circle-color": "#2563eb",
              "circle-radius": 7,
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "checkpoints-far",
            type: "symbol",
            source: "checkpoints",
            maxzoom: 14,
            layout: {
              "icon-image": ["get", "pinId"],
              "icon-anchor": "bottom",
              "symbol-sort-key": ["get", "priority"],
              "icon-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                6,
                0.62,
                11,
                0.78,
                13.5,
                0.9,
              ],
              "icon-allow-overlap": false,
              "icon-ignore-placement": false,
              "text-field": ["step", ["zoom"], "", 11, ["get", "label"]],
              "text-font": ["Open Sans Semibold"],
              "text-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                11,
                11.5,
                13.9,
                12.5,
              ],
              "text-anchor": "top",
              "text-offset": [0, 0.2],
              "text-max-width": 12,
              "text-allow-overlap": false,
              "text-optional": true,
            },
            paint: {
              "text-color": ["get", "color"],
              "text-halo-color": isLightMapStyle(mapStyleRef.current)
                ? "rgba(255, 255, 255, 0.97)"
                : "rgba(15, 23, 42, 0.92)",
              "text-halo-width": 2.3,
              "text-halo-blur": 0.25,
            },
          },
          {
            id: "checkpoints-near",
            type: "symbol",
            source: "checkpoints",
            minzoom: 14,
            layout: {
              "icon-image": ["get", "pinId"],
              "icon-anchor": "bottom",
              "symbol-sort-key": ["get", "priority"],
              "icon-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                14,
                0.92,
                16,
                1.06,
                19,
                1.2,
              ],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
              "text-field": ["get", "label"],
              "text-font": ["Open Sans Semibold"],
              "text-size": [
                "interpolate",
                ["linear"],
                ["zoom"],
                14,
                12.5,
                19,
                14,
              ],
              "text-anchor": "top",
              "text-offset": [0, 0.2],
              "text-max-width": 12,
              "text-allow-overlap": false,
              "text-optional": true,
            },
            paint: {
              "text-color": ["get", "color"],
              "text-halo-color": isLightMapStyle(mapStyleRef.current)
                ? "rgba(255, 255, 255, 0.97)"
                : "rgba(15, 23, 42, 0.92)",
              "text-halo-width": 2.3,
              "text-halo-blur": 0.25,
            },
          },
        ],
        sky: {
          "sky-color": "#7dd3fc",
          "horizon-color": "#e0f2fe",
          "fog-color": "#f8fafc",
          "sky-horizon-blend": 0.5,
          "fog-ground-blend": 0.6,
        },
      },
      center: initialFocusRef.current
        ? [initialFocusRef.current.lng, initialFocusRef.current.lat]
        : CAMBODIA_CENTER,
      zoom: initialFocusRef.current?.zoom ?? 6.4,
      minZoom: 4,
      maxZoom: 21,
      attributionControl: false,
      pitch: 0,
      bearing: 0,
      maxPitch: 75,
      maxTileCacheSize: 512,
      refreshExpiredTiles: false,
    })

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      "top-left"
    )
    const isTouchDevice =
      typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: isTouchDevice,
          timeout: 10_000,
          maximumAge: 30_000,
        },
        trackUserLocation: true,
        showUserLocation: true,
      }),
      "top-left"
    )

    // Re-sync once style finishes initializing in case props arrived mid-init
    map.on("style.load", () => {
      void registerCategoryMapIcons(map)
      const cpSrc = map.getSource("checkpoints") as maplibregl.GeoJSONSource | undefined
      cpSrc?.setData(buildCheckpointsGeoJSON(checkpointsRef.current, localeRef.current))
      const szSrc = map.getSource("safety-zones") as maplibregl.GeoJSONSource | undefined
      szSrc?.setData(buildZonesGeoJSON(safetyZonesRef.current))
      const pvSrc = map.getSource("preview-circle") as maplibregl.GeoJSONSource | undefined
      pvSrc?.setData(buildPreviewGeoJSON(selectedPointRef.current, previewRadiusRef.current))

      if (map.getLayer("google-dark-bg")) {
        map.setLayoutProperty("google-dark-bg", "visibility", mapStyleRef.current === "google_dark" ? "visible" : "none")
      }
      for (const s of MAP_STYLES) {
        if (map.getLayer(s.layerId)) {
          map.setLayoutProperty(s.layerId, "visibility", s.id === mapStyleRef.current ? "visible" : "none")
        }
      }

      if (is3DRef.current) {
        map.setTerrain({ source: "terrain-dem", exaggeration: 1.6 })
        if (map.getLayer("terrain-hillshade")) {
          map.setLayoutProperty("terrain-hillshade", "visibility", "visible")
        }
        if (map.getLayer("safety-zones-extrusion")) {
          map.setLayoutProperty("safety-zones-extrusion", "visibility", "visible")
        }
        if (map.getLayer("safety-zones-fill")) {
          map.setLayoutProperty("safety-zones-fill", "visibility", "none")
        }
        if (!navigationCameraRef.current) {
          map.jumpTo({ pitch: 48, bearing: -12 })
        }
      }
    })

    // Click individual checkpoint -> open detail sheet
    const handlePointClick = (e: maplibregl.MapLayerMouseEvent) => {
      const feature = e.features?.[0]
      const id = feature?.properties?.id as string | undefined
      if (!id) return
      const cp = checkpointByIdRef.current.get(id)
      if (cp) {
        onSelectRef.current?.(cp)
      }
    }
    map.on("click", "checkpoints-far", handlePointClick)
    map.on("click", "checkpoints-near", handlePointClick)

    // Pointer cursor on hover
    for (const layerId of ["checkpoints-far", "checkpoints-near"]) {
      map.on("mouseenter", layerId, () => {
        map.getCanvas().style.cursor = "pointer"
      })
      map.on("mouseleave", layerId, () => {
        map.getCanvas().style.cursor = ""
      })
    }

    // Click empty map -> pick location (Admin forms & Suggest dialog)
    map.on("click", (e: maplibregl.MapMouseEvent) => {
      if (!onPickRef.current) return
      const hitLayers = ["checkpoints-far", "checkpoints-near"].filter((id) => Boolean(map.getLayer(id)))
      if (hitLayers.length > 0 && map.queryRenderedFeatures(e.point, { layers: hitLayers }).length > 0) {
        return
      }
      onPickRef.current({
        lng: Number(e.lngLat.lng.toFixed(6)),
        lat: Number(e.lngLat.lat.toFixed(6)),
      })
    })

    const emitView = () => {
      if (!onViewChangeRef.current) return
      const c = map.getCenter()
      const b = map.getBounds()
      onViewChangeRef.current({
        lng: Number(c.lng.toFixed(6)),
        lat: Number(c.lat.toFixed(6)),
        zoom: Number(map.getZoom().toFixed(2)),
        bounds: {
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
        },
      })
    }

    map.on("load", () => {
      void registerCategoryMapIcons(map)
      emitView()
    })
    map.on("moveend", emitView)

    mapRef.current = map
    return () => {
      pickMarkerRef.current?.remove()
      vehicleMarkerRef.current?.remove()
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Update safety zone circles when prop changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const src = map.getSource("safety-zones") as maplibregl.GeoJSONSource | undefined
    src?.setData(buildZonesGeoJSON(safetyZones))
  }, [safetyZones])

  // Update WebGL clustered checkpoints source when prop changes
  useEffect(() => {
    const byId = new Map<string, Checkpoint>()
    for (const cp of checkpoints) {
      byId.set(cp.id, cp)
    }
    checkpointByIdRef.current = byId

    const map = mapRef.current
    if (!map) return
    const src = map.getSource("checkpoints") as maplibregl.GeoJSONSource | undefined
    src?.setData(buildCheckpointsGeoJSON(checkpoints, locale))
  }, [checkpoints, locale])

  // Update single picked location marker + optional preview circle
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    pickMarkerRef.current?.remove()
    pickMarkerRef.current = null

    if (selectedPoint) {
      const pinColor = selectedCategory ? getCategoryColor(selectedCategory) : "#2563eb"
      const isDraggable = Boolean(onPickRef.current)
      const marker = new maplibregl.Marker({
        element: buildCategoryPinElement(selectedCategory, pinColor, isDraggable),
        anchor: "bottom",
        draggable: isDraggable,
      })
        .setLngLat([selectedPoint.lng, selectedPoint.lat])
        .addTo(map)
      if (onPickRef.current) {
        marker.on("dragend", () => {
          const pos = marker.getLngLat()
          onPickRef.current?.({
            lng: Number(pos.lng.toFixed(6)),
            lat: Number(pos.lat.toFixed(6)),
          })
        })
      }
      pickMarkerRef.current = marker
    }

    const src = map.getSource("preview-circle") as maplibregl.GeoJSONSource | undefined
    src?.setData(buildPreviewGeoJSON(selectedPoint, previewRadiusM))
  }, [selectedPoint, previewRadiusM, selectedCategory, selectedSafetyLevel])

  // Update in-app navigation route and fit bounds
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const src = map.getSource("route") as maplibregl.GeoJSONSource | undefined
    src?.setData(buildRouteGeoJSON(routePath, routeOrigin))

    if (routePath && routePath.length >= 2 && !navigationCameraRef.current) {
      const bounds = new maplibregl.LngLatBounds(routePath[0], routePath[0])
      for (const coord of routePath) {
        bounds.extend(coord)
      }
      map.fitBounds(bounds, {
        padding: { top: 72, bottom: 72, left: 48, right: 48 },
        maxZoom: 16,
        duration: 700,
      })
    }
  }, [routePath, routeOrigin])

  // Live car-style camera follow when navigation is active
  const wasNavCameraActiveRef = useRef(false)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!navigationCamera) {
      if (wasNavCameraActiveRef.current) {
        wasNavCameraActiveRef.current = false
        map.easeTo({
          padding: { top: 0, bottom: 0, left: 0, right: 0 },
          pitch: is3DRef.current ? 48 : 0,
          bearing: 0,
          duration: 500,
        })
      }
      return
    }
    wasNavCameraActiveRef.current = true
    const containerH = map.getContainer().clientHeight || 600
    map.easeTo({
      center: [navigationCamera.lng, navigationCamera.lat],
      zoom: navigationCamera.zoom ?? 17.8,
      pitch: navigationCamera.pitch ?? 60,
      bearing: navigationCamera.bearing ?? 0,
      padding: {
        top: Math.round(containerH * 0.34),
        bottom: 24,
        left: 0,
        right: 0,
      },
      duration: 500,
      essential: true,
    })
  }, [navigationCamera])

  // Create/destroy 3D Vehicle / Walk / Arrow marker locked to the 3D map plane
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    vehicleMarkerRef.current?.remove()
    vehicleMarkerRef.current = null

    if (map.getLayer("route-origin")) {
      map.setLayoutProperty("route-origin", "visibility", navActive ? "none" : "visible")
    }

    if (!navActive) {
      return
    }

    const vehicleEl = buildVehicleSvgElement(navVehicle)
    const origin = routeOriginRef.current
    const initialSnap =
      origin && Number.isFinite(origin.lng) && Number.isFinite(origin.lat)
        ? snapToRouteWithBearing(origin, routePathRef.current, navBearing)
        : null

    const marker = new maplibregl.Marker({
      element: vehicleEl,
      anchor: "center",
      rotationAlignment: "map",
      pitchAlignment: "map",
    })
    if (initialSnap) {
      marker.setLngLat([initialSnap.lng, initialSnap.lat]).setRotation(initialSnap.bearing).addTo(map)
    }
    vehicleMarkerRef.current = marker

    return () => {
      marker.remove()
      if (vehicleMarkerRef.current === marker) {
        vehicleMarkerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navActive, navVehicle])

  // Smoothly update vehicle position & road-locked compass bearing without recreating the marker
  useEffect(() => {
    const map = mapRef.current
    const marker = vehicleMarkerRef.current
    if (!map || !marker || !navActive) return
    if (!routeOrigin || !Number.isFinite(routeOrigin.lng) || !Number.isFinite(routeOrigin.lat)) {
      return
    }

    const snapped = snapToRouteWithBearing(routeOrigin, routePath, navBearing)
    marker.setLngLat([snapped.lng, snapped.lat]).setRotation(snapped.bearing)
    if (!marker.getElement().parentElement) {
      marker.addTo(map)
    }
  }, [navActive, navVehicle, routeOrigin, routePath, navBearing])

  // Fly to focusTarget
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusTarget) return
    if (skipInitialFlyRef.current) {
      skipInitialFlyRef.current = false
      return
    }
    const containerH = map.getContainer().clientHeight || 600
    const useMobileBottomPad =
      bottomSheetOpenRef.current && typeof window !== "undefined" && window.innerWidth < 640
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 11,
      pitch: is3DRef.current ? 52 : 0,
      padding: useMobileBottomPad
        ? { top: 48, bottom: Math.round(containerH * 0.52), left: 0, right: 0 }
        : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 800,
    })
  }, [focusTarget])

  // Toggle 3D Terrain & Extrusion vs 2D Flat mode
  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    map.setTerrain(is3D ? { source: "terrain-dem", exaggeration: 1.6 } : null)
    if (map.getLayer("terrain-hillshade")) {
      map.setLayoutProperty("terrain-hillshade", "visibility", is3D ? "visible" : "none")
    }
    if (map.getLayer("safety-zones-extrusion")) {
      map.setLayoutProperty("safety-zones-extrusion", "visibility", is3D ? "visible" : "none")
    }
    if (map.getLayer("safety-zones-fill")) {
      map.setLayoutProperty("safety-zones-fill", "visibility", is3D ? "none" : "visible")
    }
    if (!navigationCameraRef.current) {
      map.easeTo({
        pitch: is3D ? 48 : 0,
        bearing: is3D ? -12 : 0,
        duration: 600,
      })
    }
  }, [is3D])

  // Switch active basemap style visibility
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (map.getLayer("google-dark-bg")) {
      map.setLayoutProperty("google-dark-bg", "visibility", mapStyle === "google_dark" ? "visible" : "none")
    }
    for (const s of MAP_STYLES) {
      if (map.getLayer(s.layerId)) {
        map.setLayoutProperty(s.layerId, "visibility", s.id === mapStyle ? "visible" : "none")
      }
    }
    const haloColor = isLightMapStyle(mapStyle)
      ? "rgba(255, 255, 255, 0.97)"
      : "rgba(15, 23, 42, 0.92)"
    for (const lblLayer of ["checkpoints-far", "checkpoints-near"]) {
      if (map.getLayer(lblLayer)) {
        map.setPaintProperty(lblLayer, "text-halo-color", haloColor)
      }
    }
  }, [mapStyle])

  // Resize MapLibre canvas when expanded/collapsed or container resizes (mobile/tablet rotation & view switch)
  useEffect(() => {
    const map = mapRef.current
    const el = containerRef.current
    if (!map || !el) return
    const timer = window.setTimeout(() => map.resize(), 60)
    const ro = new ResizeObserver(() => {
      map.resize()
    })
    ro.observe(el)
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
    }
  }, [expanded])

  const activeStyleOption = MAP_STYLES.find((s) => s.id === mapStyle) ?? MAP_STYLES[0]

  return (
    <div
      className={
        expanded
          ? "fixed inset-2 z-[60] overflow-hidden rounded-3xl border bg-background shadow-2xl sm:inset-4"
          : `relative ${className}`
      }
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute top-2.5 right-2.5 left-12 z-10 flex flex-wrap items-center gap-1 sm:right-auto sm:left-14 sm:gap-1.5">
        <div ref={styleMenuRef} className="pointer-events-auto relative">
          <button
            type="button"
            onClick={() => setStyleMenuOpen((o) => !o)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-2xl bg-card/90 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
            title="Choose map style"
          >
            <Layers className="size-3.5" />
            {t(locale, STYLE_I18N[activeStyleOption.id].label)}
            <ChevronDown className={`size-3.5 transition-transform ${styleMenuOpen ? "rotate-180" : ""}`} />
          </button>
          {styleMenuOpen && (
            <div className="absolute top-full left-0 mt-1.5 w-52 overflow-hidden rounded-2xl border bg-card/95 p-1 shadow-xl ring-1 ring-border backdrop-blur-md">
              {MAP_STYLES.map((styleOpt) => {
                const selected = styleOpt.id === mapStyle
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => {
                      setMapStyle(styleOpt.id)
                      onStyleChangeRef.current?.(styleOpt.id)
                      setStyleMenuOpen(false)
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      selected
                        ? "bg-primary/10 font-semibold text-primary"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <div>
                      <div>{t(locale, STYLE_I18N[styleOpt.id].label)}</div>
                      <div className="text-[10px] font-normal text-muted-foreground">
                        {t(locale, STYLE_I18N[styleOpt.id].sublabel)}
                      </div>
                    </div>
                    {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded-2xl px-2.5 py-1 text-[11px] font-medium shadow-md ring-1 backdrop-blur-md transition sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
            is3D
              ? "bg-primary text-primary-foreground ring-primary/40 hover:bg-primary/90"
              : "bg-card/90 text-foreground ring-border hover:bg-card"
          }`}
          title={t(locale, "map3dTitle")}
        >
          <Box className="size-3.5" />
          {is3D ? "3D" : "2D"}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded-2xl bg-card/90 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card sm:gap-1.5 sm:py-1.5 sm:text-xs"
          title={expanded ? t(locale, "mapExitLargeTitle") : t(locale, "mapExpandTitle")}
        >
          {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          {expanded ? t(locale, "mapDone") : t(locale, "mapExpand")}
        </button>
      </div>
    </div>
  )
}
