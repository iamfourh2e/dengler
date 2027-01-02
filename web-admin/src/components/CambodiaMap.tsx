import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import * as maplibregl from "maplibre-gl"
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import "maplibre-gl/dist/maplibre-gl.css"
import {
  BookmarkPlus,
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Moon,
  Mountain,
  Navigation,
  PlusCircle,
  Satellite,
} from "lucide-react"
import type {
  Checkpoint,
  CheckpointCategory,
  GeoPoint,
  Locale,
  SafetyLevel,
  SafetyZone,
} from "@/api/types"
import {
  buildCategoryPinElement,
  buildSelectedCategoryPinElement,
  buildVehicleSvgElement,
  getCategoryColor,
  getCategoryPinImageId,
  registerCategoryMapIcons,
  SELECTED_PIN_WIDTH,
  USER_CHECKPOINT_PIN_COLOR,
  USER_CHECKPOINT_PIN_IMAGE_ID,
  type NavVehicleType,
} from "@/lib/category-icons"
import { t, type TranslationKey } from "@/lib/i18n"
import {
  getCurrentGpsPosition,
  GpsError,
  mapGeolocationErrorCode,
  type GpsErrorCode,
  type GpsFix,
} from "@/lib/gps"

import {
  GLYPHS_URL,
  isLightMapStyle,
  MAP_STYLES,
  resolveDownloadableStyleId,
  TERRAIN_DEM_URL,
  type MapStyleId,
} from "@/lib/map-styles"

export type { MapStyleId }

maplibregl.setWorkerUrl(maplibreWorkerUrl)

const STYLE_ICONS: Record<MapStyleId, typeof Layers> = {
  osm: MapIcon,
  voyager: Compass,
  positron: MapIcon,
  "dark-matter": Moon,
  liberty: MapIcon,
  bright: MapIcon,
  fiord: Moon,
  colorful: Layers,
  eclipse: Moon,
  graybeard: Mountain,
  "arcgis-hybrid": Satellite,
  google_satellite: Satellite,
  google_hybrid: Layers,
  google_terrain: Mountain,
  opentopo: Compass,
  google_dark: Moon,
}

const STYLE_I18N: Record<
  MapStyleId,
  { label: TranslationKey; sublabel: TranslationKey }
> = {
  osm: { label: "mapStyleStreet", sublabel: "mapStyleStreetSub" },
  voyager: { label: "mapStyleVoyager", sublabel: "mapStyleVoyagerSub" },
  positron: { label: "mapStylePositron", sublabel: "mapStylePositronSub" },
  "dark-matter": {
    label: "mapStyleDarkMatter",
    sublabel: "mapStyleDarkMatterSub",
  },
  liberty: { label: "mapStyleLiberty", sublabel: "mapStyleLibertySub" },
  bright: { label: "mapStyleBright", sublabel: "mapStyleBrightSub" },
  fiord: { label: "mapStyleFiord", sublabel: "mapStyleFiordSub" },
  colorful: { label: "mapStyleColorful", sublabel: "mapStyleColorfulSub" },
  eclipse: { label: "mapStyleEclipse", sublabel: "mapStyleEclipseSub" },
  graybeard: { label: "mapStyleGraybeard", sublabel: "mapStyleGraybeardSub" },
  "arcgis-hybrid": {
    label: "mapStyleArcgisHybrid",
    sublabel: "mapStyleArcgisHybridSub",
  },
  google_satellite: {
    label: "mapStyleSatellite",
    sublabel: "mapStyleSatelliteSub",
  },
  google_hybrid: { label: "mapStyleHybrid", sublabel: "mapStyleHybridSub" },
  google_terrain: { label: "mapStyleTerrain", sublabel: "mapStyleTerrainSub" },
  opentopo: { label: "mapStyleTopo", sublabel: "mapStyleTopoSub" },
  google_dark: { label: "mapStyleDark", sublabel: "mapStyleDarkSub" },
}

const RASTER_STYLES = MAP_STYLES.filter(
  (s) => !s.styleUrl && Array.isArray(s.tiles) && s.tiles.length > 0
)

function buildRasterBundleStyle(
  activeStyleId: MapStyleId
): maplibregl.StyleSpecification {
  const basemapSources: Record<string, maplibregl.SourceSpecification> = {}
  const basemapLayers: maplibregl.LayerSpecification[] = []

  for (const s of RASTER_STYLES) {
    basemapSources[s.id] = {
      type: "raster",
      tiles: s.tiles!,
      tileSize: 256,
      maxzoom: s.maxzoom,
      attribution: s.attribution,
    }
    basemapLayers.push({
      id: s.layerId,
      type: "raster",
      source: s.id,
      layout: {
        visibility: s.id === activeStyleId ? "visible" : "none",
      },
      paint: { ...(s.paint ?? {}), "raster-fade-duration": 0 },
    })
    if (s.overlayTiles?.length) {
      const overlaySourceId = `${s.id}-overlay`
      basemapSources[overlaySourceId] = {
        type: "raster",
        tiles: s.overlayTiles,
        tileSize: 256,
        maxzoom: s.maxzoom,
        attribution: s.attribution,
      }
      basemapLayers.push({
        id: `${s.layerId}-overlay`,
        type: "raster",
        source: overlaySourceId,
        layout: {
          visibility: s.id === activeStyleId ? "visible" : "none",
        },
        paint: { "raster-fade-duration": 0 },
      })
    }
  }

  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: basemapSources,
    layers: [
      {
        id: "offline-base-bg",
        type: "background",
        paint: {
          "background-color": isLightMapStyle(activeStyleId)
            ? "#e2e8f0"
            : "#0f172a",
        },
      },
      {
        id: "google-dark-bg",
        type: "background",
        layout: {
          visibility: activeStyleId === "google_dark" ? "visible" : "none",
        },
        paint: { "background-color": "#111827" },
      },
      ...basemapLayers,
    ],
    sky: {
      "sky-color": "#7dd3fc",
      "horizon-color": "#e0f2fe",
      "fog-color": "#f8fafc",
      "sky-horizon-blend": 0.5,
      "fog-ground-blend": 0.6,
    },
  }
}

function getCheckpointLabelStyle(isLight: boolean): {
  textColor: string
  haloColor: string
  haloWidth: number
} {
  return isLight
    ? {
        textColor: "#0f172a",
        haloColor: "rgba(255, 255, 255, 0.94)",
        haloWidth: 1.8,
      }
    : {
        textColor: "#ffffff",
        haloColor: "rgba(15, 23, 42, 0.88)",
        haloWidth: 1.8,
      }
}

/**
 * Applies the active basemap selection (background, raster layer visibility,
 * label text color and halo) for the loaded style. Vector GL styles fall back to
 * the OSM raster tile layers when offline, so callers pass the effective raster style.
 */
function applyRasterStyleSelection(
  map: maplibregl.Map,
  effectiveStyle: MapStyleId
): void {
  if (map.getLayer("offline-base-bg")) {
    map.setPaintProperty(
      "offline-base-bg",
      "background-color",
      isLightMapStyle(effectiveStyle) ? "#e2e8f0" : "#0f172a"
    )
  }
  if (map.getLayer("google-dark-bg")) {
    map.setLayoutProperty(
      "google-dark-bg",
      "visibility",
      effectiveStyle === "google_dark" ? "visible" : "none"
    )
  }
  for (const s of RASTER_STYLES) {
    if (map.getLayer(s.layerId)) {
      map.setLayoutProperty(
        s.layerId,
        "visibility",
        s.id === effectiveStyle ? "visible" : "none"
      )
    }
    const overlayLayerId = `${s.layerId}-overlay`
    if (map.getLayer(overlayLayerId)) {
      map.setLayoutProperty(
        overlayLayerId,
        "visibility",
        s.id === effectiveStyle ? "visible" : "none"
      )
    }
  }
  const { textColor, haloColor, haloWidth } = getCheckpointLabelStyle(
    isLightMapStyle(effectiveStyle)
  )
  for (const lblLayer of ["checkpoints-far", "checkpoints-near"]) {
    if (map.getLayer(lblLayer)) {
      map.setPaintProperty(lblLayer, "text-color", textColor)
      map.setPaintProperty(lblLayer, "text-halo-color", haloColor)
      map.setPaintProperty(lblLayer, "text-halo-width", haloWidth)
    }
  }
}

function ensureOverlaySourcesAndLayers(
  map: maplibregl.Map,
  isLight: boolean,
  data: {
    safetyZones: SafetyZone[]
    selectedPoint?: GeoPoint | null
    previewRadiusM?: number
    routePath?: [number, number][] | null
    routeOrigin?: GeoPoint | null
    checkpoints: Checkpoint[]
    locale: Locale
    highlightBounds?: MapBounds | null
  }
) {
  if (!map.getSource("terrain-dem")) {
    map.addSource("terrain-dem", {
      type: "raster-dem",
      tiles: [TERRAIN_DEM_URL],
      tileSize: 256,
      maxzoom: 11,
      encoding: "terrarium",
    })
  }
  if (!map.getSource("safety-zones")) {
    map.addSource("safety-zones", {
      type: "geojson",
      data: buildZonesGeoJSON(data.safetyZones),
    })
  }
  if (!map.getSource("preview-circle")) {
    map.addSource("preview-circle", {
      type: "geojson",
      data: buildPreviewGeoJSON(data.selectedPoint, data.previewRadiusM),
    })
  }
  if (!map.getSource("route")) {
    map.addSource("route", {
      type: "geojson",
      data: buildRouteGeoJSON(data.routePath, data.routeOrigin),
    })
  }
  if (!map.getSource("checkpoints")) {
    map.addSource("checkpoints", {
      type: "geojson",
      data: buildCheckpointsGeoJSON(data.checkpoints, data.locale),
      cluster: false,
    })
  }
  if (!map.getSource("offline-bounds")) {
    map.addSource("offline-bounds", {
      type: "geojson",
      data: buildOfflineBoundsGeoJSON(data.highlightBounds),
    })
  }

  const {
    textColor: labelTextColor,
    haloColor,
    haloWidth,
  } = getCheckpointLabelStyle(isLight)

  const layers: maplibregl.LayerSpecification[] = [
    {
      id: "offline-bounds-fill",
      type: "fill",
      source: "offline-bounds",
      paint: { "fill-color": "#2563eb", "fill-opacity": 0.08 },
    },
    {
      id: "offline-bounds-line",
      type: "line",
      source: "offline-bounds",
      paint: {
        "line-color": "#2563eb",
        "line-width": 2,
        "line-dasharray": [2, 1],
      },
    },
    {
      id: "safety-zones-fill",
      type: "fill",
      source: "safety-zones",
      layout: { visibility: "visible" },
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 },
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
      paint: { "line-color": ["get", "color"], "line-width": 2.5 },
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
      id: "user-checkpoints-halo",
      type: "circle",
      source: "checkpoints",
      filter: ["==", ["get", "user"], true],
      paint: {
        "circle-color": USER_CHECKPOINT_PIN_COLOR,
        "circle-opacity": 0.16,
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          6,
          11,
          11,
          17,
          14,
          22,
          19,
          30,
        ],
        "circle-stroke-color": USER_CHECKPOINT_PIN_COLOR,
        "circle-stroke-opacity": 0.8,
        "circle-stroke-width": 1.6,
      },
    },
    {
      id: "checkpoints-far",
      type: "symbol",
      source: "checkpoints",
      maxzoom: 14,
      layout: {
        "icon-image": [
          "case",
          ["get", "user"],
          USER_CHECKPOINT_PIN_IMAGE_ID,
          ["get", "pinId"],
        ],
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
        "text-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          11.5,
          13.9,
          12.5,
        ],
        "text-variable-anchor-offset": [
          "left",
          [1.2, -1.45],
          "right",
          [-1.2, -1.45],
        ],
        "text-justify": "auto",
        "text-max-width": 11,
        "text-allow-overlap": false,
        "text-optional": true,
      },
      paint: {
        "text-color": labelTextColor,
        "text-halo-color": haloColor,
        "text-halo-width": haloWidth,
        "text-halo-blur": 0.25,
      },
    },
    {
      id: "checkpoints-near",
      type: "symbol",
      source: "checkpoints",
      minzoom: 14,
      layout: {
        "icon-image": [
          "case",
          ["get", "user"],
          USER_CHECKPOINT_PIN_IMAGE_ID,
          ["get", "pinId"],
        ],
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
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, 12.5, 19, 14],
        "text-variable-anchor-offset": [
          "left",
          [1.45, -1.8],
          "right",
          [-1.45, -1.8],
        ],
        "text-justify": "auto",
        "text-max-width": 11,
        "text-allow-overlap": false,
        "text-optional": true,
      },
      paint: {
        "text-color": labelTextColor,
        "text-halo-color": haloColor,
        "text-halo-width": haloWidth,
        "text-halo-blur": 0.25,
      },
    },
  ]

  for (const layer of layers) {
    if (!map.getLayer(layer.id)) {
      map.addLayer(layer)
    }
  }
}

const CAMBODIA_CENTER: [number, number] = [104.9, 12.1]

function circlePolygon(
  center: GeoPoint,
  radiusMeters: number,
  points = 36
): number[][] {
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

function checkpointPriority(cp: Checkpoint): number {
  const base =
    cp.safety.status === "SAFETY_LEVEL_RESTRICTED"
      ? 0
      : cp.safety.status === "SAFETY_LEVEL_CAUTION"
        ? 10
        : 20
  const verifiedBonus =
    cp.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED" ? 1 : 0
  const confirmBonus = Math.min(cp.safety.confirm_count ?? 0, 5) * 0.1
  // Personal checkpoints sort ahead of official pins so they are easy to spot.
  const userBonus = cp.is_user_checkpoint ? 100 : 0
  return base - verifiedBonus - confirmBonus - userBonus
}

function syncTerrainForPitch(
  map: maplibregl.Map,
  styleReady: boolean,
  force3d = false
) {
  if (!styleReady) return
  try {
    const want3d = force3d || map.getPitch() > 1
    const hasTerrain = Boolean(map.getTerrain())
    if (want3d && !hasTerrain) {
      map.setTerrain({ source: "terrain-dem", exaggeration: 1.5 })
      if (map.getLayer("safety-zones-extrusion")) {
        map.setLayoutProperty("safety-zones-extrusion", "visibility", "visible")
      }
      if (map.getLayer("safety-zones-fill")) {
        map.setLayoutProperty("safety-zones-fill", "visibility", "none")
      }
    } else if (!want3d && hasTerrain) {
      map.setTerrain(null)
      if (map.getLayer("safety-zones-extrusion")) {
        map.setLayoutProperty("safety-zones-extrusion", "visibility", "none")
      }
      if (map.getLayer("safety-zones-fill")) {
        map.setLayoutProperty("safety-zones-fill", "visibility", "visible")
      }
    }
  } catch {
    // Ignore if style is momentarily reloading
  }
}

const BASE_WEBGL_PIN_WIDTH = 88 / 3

function getWebglPinScaleAtZoom(zoom: number): number {
  if (zoom <= 6) return 0.62
  if (zoom < 11) return 0.62 + ((zoom - 6) / 5) * (0.78 - 0.62)
  if (zoom < 13.5) return 0.78 + ((zoom - 11) / 2.5) * (0.9 - 0.78)
  if (zoom < 14) return 0.9
  if (zoom < 16) return 0.92 + ((zoom - 14) / 2) * (1.06 - 0.92)
  if (zoom < 19) return 1.06 + ((zoom - 16) / 3) * (1.2 - 1.06)
  return 1.2
}

function setSelectedCheckpointLayerFilter(
  map: maplibregl.Map,
  styleReady: boolean,
  excludeId: string | null
) {
  if (!styleReady) return
  const filterExpr: maplibregl.FilterSpecification | null = excludeId
    ? ["!=", ["get", "id"], excludeId]
    : null
  const haloFilter: maplibregl.FilterSpecification = excludeId
    ? ["all", ["==", ["get", "user"], true], ["!=", ["get", "id"], excludeId]]
    : ["==", ["get", "user"], true]
  try {
    for (const layerId of ["checkpoints-far", "checkpoints-near"]) {
      if (map.getLayer(layerId)) {
        map.setFilter(layerId, filterExpr)
      }
    }
    if (map.getLayer("user-checkpoints-halo")) {
      map.setFilter("user-checkpoints-halo", haloFilter)
    }
  } catch {
    // Ignore if style is not ready yet
  }
}

function buildCheckpointsGeoJSON(list: Checkpoint[], locale: Locale = "en") {
  return {
    type: "FeatureCollection" as const,
    features: list
      .filter(
        (cp) =>
          cp.location &&
          Number.isFinite(cp.location.lng) &&
          Number.isFinite(cp.location.lat)
      )
      .map((cp) => {
        const isUser = Boolean(cp.is_user_checkpoint)
        return {
          type: "Feature" as const,
          properties: {
            id: cp.id,
            name: cp.name.en,
            label:
              locale === "km" && cp.name.km?.trim() ? cp.name.km : cp.name.en,
            color: isUser
              ? USER_CHECKPOINT_PIN_COLOR
              : getCategoryColor(cp.category),
            pinId: getCategoryPinImageId(cp.category),
            user: isUser,
            priority: checkpointPriority(cp),
          },
          geometry: {
            type: "Point" as const,
            coordinates: [cp.location.lng, cp.location.lat],
          },
        }
      }),
  }
}

function buildZonesGeoJSON(list: SafetyZone[]) {
  return {
    type: "FeatureCollection" as const,
    features: list
      .filter(
        (z) =>
          z.center &&
          Number.isFinite(z.center.lng) &&
          Number.isFinite(z.center.lat) &&
          z.radius_m > 0
      )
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

function buildPreviewGeoJSON(
  pt: GeoPoint | null | undefined,
  radius: number | undefined
) {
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

function buildOfflineBoundsGeoJSON(bounds: MapBounds | null | undefined) {
  if (
    !bounds ||
    ![bounds.west, bounds.south, bounds.east, bounds.north].every((v) =>
      Number.isFinite(v)
    )
  ) {
    return { type: "FeatureCollection" as const, features: [] }
  }
  const { west, south, east, north } = bounds
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Polygon" as const,
          coordinates: [
            [
              [west, south],
              [east, south],
              [east, north],
              [west, north],
              [west, south],
            ],
          ],
        },
      },
    ],
  }
}

function computeGeoBearing(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
): number {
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
  const metersPerDegLng = Math.max(
    1,
    Math.cos((origin.lat * Math.PI) / 180) * 111320
  )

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
    const t =
      lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0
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
  if (
    routeOrigin &&
    Number.isFinite(routeOrigin.lng) &&
    Number.isFinite(routeOrigin.lat)
  ) {
    features.push({
      type: "Feature",
      properties: { kind: "origin" },
      geometry: {
        type: "Point",
        coordinates: [routeOrigin.lng, routeOrigin.lat],
      },
    })
  }
  return { type: "FeatureCollection" as const, features }
}

export interface MapBounds {
  west: number
  south: number
  east: number
  north: number
}

export interface MapViewInfo {
  lng: number
  lat: number
  zoom: number
  bounds: MapBounds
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
  navigationCamera?: {
    lng: number
    lat: number
    bearing?: number
    pitch?: number
    zoom?: number
  } | null
  selectedCheckpoint?: Checkpoint | null
  focusTarget?: { lng: number; lat: number; zoom?: number } | null
  recenterTarget?: { lng: number; lat: number; nonce?: number } | null
  highlightBounds?: MapBounds | null
  fitBoundsTarget?: {
    bounds: MapBounds
    padding?: number
    maxZoom?: number
    duration?: number
    nonce?: number
  } | null
  disablePitch?: boolean
  showControls?: boolean
  onUserInteraction?: () => void
  bottomSheetOpen?: boolean
  bottomSheetDetent?: "peek" | "half" | "full"
  topToolbarSlot?: React.ReactNode
  onSelectCheckpoint?: (cp: Checkpoint) => void
  onPickLocation?: (pt: GeoPoint) => void
  onContextAddCheckpoint?: (pt: GeoPoint) => void
  onContextAddMyCheckpoint?: (pt: GeoPoint) => void
  onStyleChange?: (style: MapStyleId) => void
  onViewChange?: (view: MapViewInfo) => void
  onUserLocationChange?: (fix: GpsFix) => void
  onGeolocateError?: (code: GpsErrorCode) => void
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
  selectedCheckpoint = null,
  focusTarget,
  recenterTarget,
  highlightBounds,
  fitBoundsTarget,
  disablePitch = false,
  showControls = true,
  onUserInteraction,
  bottomSheetOpen = false,
  bottomSheetDetent = "half",
  topToolbarSlot,
  onSelectCheckpoint,
  onPickLocation,
  onContextAddCheckpoint,
  onContextAddMyCheckpoint,
  onStyleChange,
  onViewChange,
  onUserLocationChange,
  onGeolocateError,
  defaultSatellite = false,
  defaultStyle,
  locale = "en",
  className = "h-full w-full",
}: CambodiaMapProps) {
  const [mapStyle, setMapStyle] = useState<MapStyleId>(
    defaultStyle ?? (defaultSatellite ? "google_satellite" : "bright")
  )
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const [layersCtrlHost, setLayersCtrlHost] = useState<HTMLDivElement | null>(
    null
  )
  const [ctxMenu, setCtxMenu] = useState<{
    x: number
    y: number
    lat: number
    lng: number
  } | null>(null)
  const [ctxCopied, setCtxCopied] = useState(false)
  const [ctxGpsBusy, setCtxGpsBusy] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const styleMenuRef = useRef<HTMLDivElement | null>(null)
  const ctxMenuRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const styleLoadedRef = useRef(false)
  const pendingForce3dRef = useRef(false)
  const selectedCheckpointIdRef = useRef<string | null>(
    selectedCheckpoint?.id ?? null
  )
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null)
  const vehicleMarkerRef = useRef<maplibregl.Marker | null>(null)
  const selectedMarkerRef = useRef<{
    id: string
    marker: maplibregl.Marker
    pinBody: HTMLDivElement
    labelEl: HTMLDivElement
    anim?: Animation
    cleanupTimer?: number
  } | null>(null)
  const mapStyleRef = useRef(mapStyle)
  const loadedStyleKindRef = useRef<string>(
    MAP_STYLES.find((s) => s.id === mapStyle)?.styleUrl ?? "raster"
  )
  const bottomSheetOpenRef = useRef(bottomSheetOpen)
  const bottomSheetDetentRef = useRef(bottomSheetDetent)
  useEffect(() => {
    bottomSheetOpenRef.current = bottomSheetOpen
    bottomSheetDetentRef.current = bottomSheetDetent
  }, [bottomSheetOpen, bottomSheetDetent])

  const onPickRef = useRef(onPickLocation)
  const onContextAddCheckpointRef = useRef(onContextAddCheckpoint)
  const onContextAddMyCheckpointRef = useRef(onContextAddMyCheckpoint)
  const onSelectRef = useRef(onSelectCheckpoint)
  const onStyleChangeRef = useRef(onStyleChange)
  const onViewChangeRef = useRef(onViewChange)
  const onUserLocationChangeRef = useRef(onUserLocationChange)
  const onGeolocateErrorRef = useRef(onGeolocateError)
  const onUserInteractionRef = useRef(onUserInteraction)
  const highlightBoundsRef = useRef(highlightBounds)
  const disablePitchRef = useRef(disablePitch)
  const showControlsRef = useRef(showControls)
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
    mapStyleRef.current = mapStyle
    onPickRef.current = onPickLocation
    onContextAddCheckpointRef.current = onContextAddCheckpoint
    onContextAddMyCheckpointRef.current = onContextAddMyCheckpoint
    onSelectRef.current = onSelectCheckpoint
    onStyleChangeRef.current = onStyleChange
    onViewChangeRef.current = onViewChange
    onUserLocationChangeRef.current = onUserLocationChange
    onGeolocateErrorRef.current = onGeolocateError
    onUserInteractionRef.current = onUserInteraction
    highlightBoundsRef.current = highlightBounds
    disablePitchRef.current = disablePitch
    showControlsRef.current = showControls
    checkpointsRef.current = checkpoints
    localeRef.current = locale
    safetyZonesRef.current = safetyZones
    selectedPointRef.current = selectedPoint
    previewRadiusRef.current = previewRadiusM
    routePathRef.current = routePath
    routeOriginRef.current = routeOrigin
    navigationCameraRef.current = navigationCamera
  }, [
    mapStyle,
    onPickLocation,
    onContextAddCheckpoint,
    onContextAddMyCheckpoint,
    onSelectCheckpoint,
    onStyleChange,
    onViewChange,
    onUserLocationChange,
    onGeolocateError,
    onUserInteraction,
    highlightBounds,
    disablePitch,
    showControls,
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
      if (
        styleMenuRef.current &&
        !styleMenuRef.current.contains(e.target as Node)
      ) {
        setStyleMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    return () => document.removeEventListener("mousedown", handlePointerDown)
  }, [styleMenuOpen])

  useEffect(() => {
    if (!containerRef.current) return

    const initialStyleOpt = MAP_STYLES.find((s) => s.id === mapStyleRef.current)
    const isOffline =
      typeof navigator !== "undefined" && navigator.onLine === false
    const initialStyle: string | maplibregl.StyleSpecification =
      initialStyleOpt?.styleUrl && !isOffline
        ? initialStyleOpt.styleUrl
        : buildRasterBundleStyle(
            resolveDownloadableStyleId(mapStyleRef.current)
          )
    loadedStyleKindRef.current =
      initialStyleOpt?.styleUrl && !isOffline
        ? initialStyleOpt.styleUrl
        : "raster"

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: initialStyle,
      center: initialFocusRef.current
        ? [initialFocusRef.current.lng, initialFocusRef.current.lat]
        : CAMBODIA_CENTER,
      zoom: initialFocusRef.current?.zoom ?? 6.4,
      minZoom: 4,
      maxZoom: 21,
      attributionControl: false,
      pitch: 0,
      bearing: 0,
      maxPitch: disablePitchRef.current ? 0 : 75,
      dragRotate: !disablePitchRef.current,
      touchZoomRotate: true,
      touchPitch: !disablePitchRef.current,
      pitchWithRotate: !disablePitchRef.current,
      pixelRatio:
        typeof window !== "undefined"
          ? Math.min(window.devicePixelRatio || 1, 2)
          : 1,
      fadeDuration: 0,
      cancelPendingTileRequestsWhileZooming: true,
      maxTileCacheSize: 256,
      refreshExpiredTiles: false,
    })

    if (showControlsRef.current) {
      map.addControl(
        new maplibregl.NavigationControl({
          showCompass: true,
          visualizePitch: true,
        }),
        "top-left"
      )
      const isTouchDevice =
        typeof window !== "undefined" &&
        window.matchMedia("(pointer: coarse)").matches
      const geolocate = new maplibregl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: isTouchDevice,
          timeout: 10_000,
          maximumAge: 15_000,
        },
        fitBoundsOptions: { maxZoom: 16 },
        trackUserLocation: true,
        showUserLocation: true,
        showAccuracyCircle: true,
      })
      geolocate.on("geolocate", (ev) => {
        if (!ev?.coords) return
        onUserLocationChangeRef.current?.({
          lat: Number(ev.coords.latitude.toFixed(6)),
          lng: Number(ev.coords.longitude.toFixed(6)),
          accuracy: Number.isFinite(ev.coords.accuracy)
            ? ev.coords.accuracy
            : null,
          heading:
            typeof ev.coords.heading === "number" &&
            Number.isFinite(ev.coords.heading)
              ? ev.coords.heading
              : null,
          speed:
            typeof ev.coords.speed === "number" &&
            Number.isFinite(ev.coords.speed)
              ? ev.coords.speed
              : null,
          timestamp: ev.timestamp || Date.now(),
        })
      })
      geolocate.on("error", (err) => {
        const isSecure =
          typeof window !== "undefined" ? window.isSecureContext : true
        const code: GpsErrorCode = !isSecure
          ? "INSECURE_CONTEXT"
          : mapGeolocationErrorCode(err)
        onGeolocateErrorRef.current?.(code)
      })
      map.addControl(geolocate, "top-left")

      const layersHost = document.createElement("div")
      layersHost.className = "maplibregl-ctrl relative"
      const layersControl: maplibregl.IControl = {
        onAdd: () => layersHost,
        onRemove: () => {
          layersHost.remove()
        },
      }
      map.addControl(layersControl, "top-left")
      setLayersCtrlHost(layersHost)
    }

    const openContextMenuAt = (
      clientPoint: { x: number; y: number },
      lngLat: { lng: number; lat: number }
    ) => {
      const el = containerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const menuW = 228
      const menuH = 295
      const x = Math.max(8, Math.min(clientPoint.x, rect.width - menuW - 8))
      const y = Math.max(8, Math.min(clientPoint.y, rect.height - menuH - 8))
      setCtxCopied(false)
      setCtxMenu({
        x,
        y,
        lat: Number(lngLat.lat.toFixed(6)),
        lng: Number(lngLat.lng.toFixed(6)),
      })
    }

    map.on("contextmenu", (e) => {
      e.preventDefault()
      openContextMenuAt(e.point, e.lngLat)
    })

    // Mobile long-press (500ms hold) opens the same context menu
    const mapEl = containerRef.current
    let longPressTimer: number | null = null
    let touchStartPos: { x: number; y: number } | null = null
    const cancelLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer)
        longPressTimer = null
      }
      touchStartPos = null
    }
    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) {
        cancelLongPress()
        return
      }
      const touch = ev.touches[0]
      const rect = mapEl.getBoundingClientRect()
      const relX = touch.clientX - rect.left
      const relY = touch.clientY - rect.top
      touchStartPos = { x: relX, y: relY }
      longPressTimer = window.setTimeout(() => {
        longPressTimer = null
        const lngLat = map.unproject([relX, relY])
        openContextMenuAt({ x: relX, y: relY }, lngLat)
      }, 500)
    }
    const onTouchMove = (ev: TouchEvent) => {
      if (!touchStartPos || ev.touches.length !== 1) {
        cancelLongPress()
        return
      }
      const touch = ev.touches[0]
      const rect = mapEl.getBoundingClientRect()
      const dx = touch.clientX - rect.left - touchStartPos.x
      const dy = touch.clientY - rect.top - touchStartPos.y
      if (Math.hypot(dx, dy) > 10) {
        cancelLongPress()
      }
    }
    mapEl.addEventListener("touchstart", onTouchStart, { passive: true })
    mapEl.addEventListener("touchmove", onTouchMove, { passive: true })
    mapEl.addEventListener("touchend", cancelLongPress, { passive: true })
    mapEl.addEventListener("touchcancel", cancelLongPress, { passive: true })

    // Re-sync once style finishes initializing (initial load or vector GL style switch)
    map.on("style.load", () => {
      styleLoadedRef.current = true
      const effectiveStyle =
        loadedStyleKindRef.current === "raster"
          ? resolveDownloadableStyleId(mapStyleRef.current)
          : mapStyleRef.current
      ensureOverlaySourcesAndLayers(map, isLightMapStyle(effectiveStyle), {
        safetyZones: safetyZonesRef.current,
        selectedPoint: selectedPointRef.current,
        previewRadiusM: previewRadiusRef.current,
        routePath: routePathRef.current,
        routeOrigin: routeOriginRef.current,
        checkpoints: checkpointsRef.current,
        locale: localeRef.current,
        highlightBounds: highlightBoundsRef.current,
      })
      void registerCategoryMapIcons(map)
      const cpSrc = map.getSource("checkpoints") as
        maplibregl.GeoJSONSource | undefined
      cpSrc?.setData(
        buildCheckpointsGeoJSON(checkpointsRef.current, localeRef.current)
      )
      const szSrc = map.getSource("safety-zones") as
        maplibregl.GeoJSONSource | undefined
      szSrc?.setData(buildZonesGeoJSON(safetyZonesRef.current))
      const pvSrc = map.getSource("preview-circle") as
        maplibregl.GeoJSONSource | undefined
      pvSrc?.setData(
        buildPreviewGeoJSON(selectedPointRef.current, previewRadiusRef.current)
      )

      applyRasterStyleSelection(map, effectiveStyle)

      setSelectedCheckpointLayerFilter(
        map,
        true,
        selectedCheckpointIdRef.current
      )
      // Enable 3D terrain & extrusions only when pitched (> 1 deg); keep top-down 2D fast when pitch === 0
      if (disablePitchRef.current) {
        syncTerrainForPitch(map, true, false)
      } else {
        syncTerrainForPitch(map, true, pendingForce3dRef.current)
      }
      pendingForce3dRef.current = false
    })

    const onPitch = () => {
      if (!styleLoadedRef.current || disablePitchRef.current) return
      if (map.getPitch() > 1 && !map.getTerrain()) {
        syncTerrainForPitch(map, true, true)
      }
    }
    const onPitchEnd = () => {
      if (!styleLoadedRef.current || disablePitchRef.current) return
      syncTerrainForPitch(map, true)
    }
    map.on("pitch", onPitch)
    map.on("pitchend", onPitchEnd)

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
      const hitLayers = ["checkpoints-far", "checkpoints-near"].filter((id) =>
        Boolean(map.getLayer(id))
      )
      if (
        hitLayers.length > 0 &&
        map.queryRenderedFeatures(e.point, { layers: hitLayers }).length > 0
      ) {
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
    map.on("dragstart", () => {
      onUserInteractionRef.current?.()
    })
    map.on("zoomstart", (e) => {
      if (e.originalEvent) onUserInteractionRef.current?.()
    })
    map.on("error", () => {
      // If a remote vector GL style.json fails to load (e.g. offline), fall back to local raster bundle
      if (!styleLoadedRef.current && loadedStyleKindRef.current !== "raster") {
        loadedStyleKindRef.current = "raster"
        map.setStyle(
          buildRasterBundleStyle(resolveDownloadableStyleId(mapStyleRef.current))
        )
      }
    })

    const onBackOnline = () => {
      const opt = MAP_STYLES.find((s) => s.id === mapStyleRef.current)
      if (opt?.styleUrl && loadedStyleKindRef.current === "raster") {
        styleLoadedRef.current = false
        loadedStyleKindRef.current = opt.styleUrl
        map.setStyle(opt.styleUrl)
      }
    }
    window.addEventListener("online", onBackOnline)

    mapRef.current = map
    return () => {
      window.removeEventListener("online", onBackOnline)
      cancelLongPress()
      mapEl.removeEventListener("touchstart", onTouchStart)
      mapEl.removeEventListener("touchmove", onTouchMove)
      mapEl.removeEventListener("touchend", cancelLongPress)
      mapEl.removeEventListener("touchcancel", cancelLongPress)
      pickMarkerRef.current?.remove()
      vehicleMarkerRef.current?.remove()
      if (selectedMarkerRef.current) {
        if (selectedMarkerRef.current.cleanupTimer !== undefined) {
          window.clearTimeout(selectedMarkerRef.current.cleanupTimer)
        }
        selectedMarkerRef.current.anim?.cancel()
        selectedMarkerRef.current.marker.remove()
        selectedMarkerRef.current = null
      }
      setLayersCtrlHost(null)
      styleLoadedRef.current = false
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Update safety zone circles when prop changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const src = map.getSource("safety-zones") as
      maplibregl.GeoJSONSource | undefined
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
    const src = map.getSource("checkpoints") as
      maplibregl.GeoJSONSource | undefined
    src?.setData(buildCheckpointsGeoJSON(checkpoints, locale))
  }, [checkpoints, locale])

  // Show selected checkpoint pin animating smoothly from its current map size up to large highlighted size
  useEffect(() => {
    selectedCheckpointIdRef.current = selectedCheckpoint?.id ?? null
    const map = mapRef.current
    if (!map) return

    const clearSelectedMarkerNow = () => {
      const prev = selectedMarkerRef.current
      if (!prev) return
      if (prev.cleanupTimer !== undefined) {
        window.clearTimeout(prev.cleanupTimer)
      }
      prev.anim?.cancel()
      prev.marker.remove()
      selectedMarkerRef.current = null
    }

    if (
      !selectedCheckpoint ||
      !selectedCheckpoint.location ||
      !Number.isFinite(selectedCheckpoint.location.lng) ||
      !Number.isFinite(selectedCheckpoint.location.lat)
    ) {
      const prev = selectedMarkerRef.current
      if (prev) {
        if (prev.cleanupTimer !== undefined) {
          window.clearTimeout(prev.cleanupTimer)
          prev.cleanupTimer = undefined
        }
        prev.anim?.cancel()
        const endRatio = Math.max(
          0.28,
          (getWebglPinScaleAtZoom(map.getZoom()) * BASE_WEBGL_PIN_WIDTH) /
            SELECTED_PIN_WIDTH
        )
        const reducedMotion =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        if (reducedMotion || typeof prev.pinBody.animate !== "function") {
          clearSelectedMarkerNow()
          setSelectedCheckpointLayerFilter(map, styleLoadedRef.current, null)
          return
        }
        prev.anim = prev.pinBody.animate(
          [
            { transform: "scale(1) translateY(0px)" },
            { transform: `scale(${endRatio.toFixed(3)}) translateY(0px)` },
          ],
          {
            duration: 220,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
            fill: "forwards",
          }
        )
        prev.cleanupTimer = window.setTimeout(() => {
          if (selectedMarkerRef.current === prev) {
            prev.marker.remove()
            selectedMarkerRef.current = null
            setSelectedCheckpointLayerFilter(map, styleLoadedRef.current, null)
          }
        }, 220)
      } else {
        setSelectedCheckpointLayerFilter(map, styleLoadedRef.current, null)
      }
      return
    }

    const label =
      locale === "km" && selectedCheckpoint.name.km?.trim()
        ? selectedCheckpoint.name.km
        : selectedCheckpoint.name.en
    const color = selectedCheckpoint.is_user_checkpoint
      ? USER_CHECKPOINT_PIN_COLOR
      : getCategoryColor(selectedCheckpoint.category)
    const isLight = isLightMapStyle(mapStyleRef.current)

    // If re-rendering the already-selected checkpoint (e.g. bookmark/confirmation update), keep it steady
    const existing = selectedMarkerRef.current
    if (existing && existing.id === selectedCheckpoint.id) {
      if (existing.cleanupTimer !== undefined) {
        window.clearTimeout(existing.cleanupTimer)
        existing.cleanupTimer = undefined
        const liveTransform =
          (typeof window !== "undefined" &&
            window.getComputedStyle(existing.pinBody).transform) ||
          "scale(0.8)"
        existing.anim?.cancel()
        existing.anim = existing.pinBody.animate?.(
          [
            {
              transform:
                liveTransform === "none" ? "scale(0.8)" : liveTransform,
            },
            { transform: "scale(1) translateY(0px)" },
          ],
          {
            duration: 240,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "forwards",
          }
        )
      }
      existing.marker.setLngLat([
        selectedCheckpoint.location.lng,
        selectedCheckpoint.location.lat,
      ])
      existing.labelEl.textContent = label
      existing.labelEl.style.color = "#ffffff"
      setSelectedCheckpointLayerFilter(
        map,
        styleLoadedRef.current,
        selectedCheckpoint.id
      )
      return
    }

    clearSelectedMarkerNow()
    setSelectedCheckpointLayerFilter(
      map,
      styleLoadedRef.current,
      selectedCheckpoint.id
    )

    const startRatio = Math.max(
      0.28,
      (getWebglPinScaleAtZoom(map.getZoom()) * BASE_WEBGL_PIN_WIDTH) /
        SELECTED_PIN_WIDTH
    )
    const { element, pinBody, labelEl } = buildSelectedCategoryPinElement(
      selectedCheckpoint.category,
      color,
      label,
      isLight
    )
    element.addEventListener("click", (e) => {
      e.stopPropagation()
      const currentCp =
        checkpointByIdRef.current.get(selectedCheckpoint.id) ??
        selectedCheckpoint
      onSelectRef.current?.(currentCp)
    })

    const marker = new maplibregl.Marker({
      element,
      anchor: "bottom",
    })
      .setLngLat([
        selectedCheckpoint.location.lng,
        selectedCheckpoint.location.lat,
      ])
      .addTo(map)

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    let anim: Animation | undefined
    if (!reducedMotion && typeof pinBody.animate === "function") {
      anim = pinBody.animate(
        [
          { transform: `scale(${startRatio.toFixed(3)}) translateY(0px)` },
          { transform: "scale(1.08) translateY(-3px)", offset: 0.68 },
          { transform: "scale(1) translateY(0px)" },
        ],
        {
          duration: 460,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        }
      )
    }

    selectedMarkerRef.current = {
      id: selectedCheckpoint.id,
      marker,
      pinBody,
      labelEl,
      anim,
    }
  }, [selectedCheckpoint, locale])

  // Update single picked location marker + optional preview circle
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    pickMarkerRef.current?.remove()
    pickMarkerRef.current = null

    if (selectedPoint) {
      const pinColor = selectedCategory
        ? getCategoryColor(selectedCategory)
        : "#2563eb"
      const isDraggable = Boolean(onPickRef.current)
      const marker = new maplibregl.Marker({
        element: buildCategoryPinElement(
          selectedCategory,
          pinColor,
          isDraggable
        ),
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

    const src = map.getSource("preview-circle") as
      maplibregl.GeoJSONSource | undefined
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
          pitch: 0,
          bearing: 0,
          duration: 500,
        })
      }
      return
    }
    wasNavCameraActiveRef.current = true
    const wantNav3d = (navigationCamera.pitch ?? 60) > 1
    pendingForce3dRef.current = wantNav3d
    syncTerrainForPitch(map, styleLoadedRef.current, wantNav3d)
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

    if (styleLoadedRef.current && map.getLayer("route-origin")) {
      map.setLayoutProperty(
        "route-origin",
        "visibility",
        navActive ? "none" : "visible"
      )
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
      marker
        .setLngLat([initialSnap.lng, initialSnap.lat])
        .setRotation(initialSnap.bearing)
        .addTo(map)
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
    if (
      !routeOrigin ||
      !Number.isFinite(routeOrigin.lng) ||
      !Number.isFinite(routeOrigin.lat)
    ) {
      return
    }

    const snapped = snapToRouteWithBearing(routeOrigin, routePath, navBearing)
    marker.setLngLat([snapped.lng, snapped.lat]).setRotation(snapped.bearing)
    if (!marker.getElement().parentElement) {
      marker.addTo(map)
    }
  }, [navActive, navVehicle, routeOrigin, routePath, navBearing])

  // Update highlighted offline-area rectangle
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const src = map.getSource("offline-bounds") as
      maplibregl.GeoJSONSource | undefined
    src?.setData(buildOfflineBoundsGeoJSON(highlightBounds))
  }, [highlightBounds])

  // Frame an offline-area bounds selection (picker open / "Use current view")
  useEffect(() => {
    const map = mapRef.current
    if (!map || !fitBoundsTarget) return
    const { bounds } = fitBoundsTarget
    if (
      ![bounds.west, bounds.south, bounds.east, bounds.north].every((v) =>
        Number.isFinite(v)
      )
    ) {
      return
    }
    try {
      const lngLatBounds = new maplibregl.LngLatBounds(
        [bounds.west, bounds.south],
        [bounds.east, bounds.north]
      )
      map.fitBounds(lngLatBounds, {
        padding: fitBoundsTarget.padding ?? 16,
        maxZoom: fitBoundsTarget.maxZoom ?? 17,
        duration: fitBoundsTarget.duration ?? 250,
      })
    } catch {
      // Ignore invalid bounds
    }
  }, [fitBoundsTarget])

  // Recenter picker on tap while keeping the current zoom/span
  useEffect(() => {
    const map = mapRef.current
    if (!map || !recenterTarget) return
    if (
      !Number.isFinite(recenterTarget.lng) ||
      !Number.isFinite(recenterTarget.lat)
    ) {
      return
    }
    map.flyTo({
      center: [recenterTarget.lng, recenterTarget.lat],
      pitch: disablePitchRef.current ? 0 : map.getPitch(),
      bearing: disablePitchRef.current ? 0 : map.getBearing(),
      duration: 300,
      essential: true,
    })
  }, [recenterTarget])

  // Dynamically turn off 3D pitch when flat picker mode is enabled
  useEffect(() => {
    const map = mapRef.current
    if (!map || !disablePitch) return
    try {
      map.setMaxPitch(0)
      map.dragRotate.disable()
      map.touchPitch.disable()
      map.easeTo({ pitch: 0, bearing: 0, duration: 0 })
      syncTerrainForPitch(map, styleLoadedRef.current, false)
    } catch {
      // Ignore if map is not fully ready
    }
  }, [disablePitch])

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
      bottomSheetOpenRef.current &&
      typeof window !== "undefined" &&
      window.innerWidth < 640
    const mobileBottomPad =
      bottomSheetDetentRef.current === "peek"
        ? 168
        : bottomSheetDetentRef.current === "full"
          ? Math.round(containerH * 0.76)
          : Math.round(containerH * 0.52)
    const targetZoom = focusTarget.zoom ?? 11
    const targetPitch = disablePitchRef.current ? 0 : targetZoom >= 13 ? 48 : 0
    if (disablePitchRef.current) {
      pendingForce3dRef.current = false
      syncTerrainForPitch(map, styleLoadedRef.current, false)
    } else {
      pendingForce3dRef.current = targetPitch > 1
      syncTerrainForPitch(map, styleLoadedRef.current, targetPitch > 1)
    }
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: targetZoom,
      pitch: targetPitch,
      padding: useMobileBottomPad
        ? { top: 48, bottom: mobileBottomPad, left: 0, right: 0 }
        : { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 800,
    })
  }, [focusTarget])

  // When exiting the checkpoint detail view, stay on the current map view and ease back to flat top-down 2D view
  const wasBottomSheetOpenRef = useRef(false)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (bottomSheetOpen) {
      wasBottomSheetOpenRef.current = true
      return
    }
    if (wasBottomSheetOpenRef.current) {
      wasBottomSheetOpenRef.current = false
      if (navActive || navigationCameraRef.current) return
      map.easeTo({
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        pitch: 0,
        bearing: 0,
        duration: 500,
      })
    }
  }, [bottomSheetOpen, navActive])

  // Switch active basemap style (vector GL styleUrl or raster layer visibility)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleLoadedRef.current) return

    const styleOpt = MAP_STYLES.find((s) => s.id === mapStyle)
    const targetKind = styleOpt?.styleUrl ?? "raster"
    const isOffline =
      typeof navigator !== "undefined" && navigator.onLine === false

    if (styleOpt?.styleUrl) {
      if (isOffline) {
        // Offline: never fetch remote vector style JSON; use the raster bundle.
        if (loadedStyleKindRef.current !== "raster") {
          styleLoadedRef.current = false
          loadedStyleKindRef.current = "raster"
          map.setStyle(
            buildRasterBundleStyle(resolveDownloadableStyleId(mapStyle))
          )
        } else {
          applyRasterStyleSelection(
            map,
            resolveDownloadableStyleId(mapStyle)
          )
        }
        return
      }
      if (loadedStyleKindRef.current !== targetKind) {
        styleLoadedRef.current = false
        loadedStyleKindRef.current = targetKind
        map.setStyle(styleOpt.styleUrl)
      }
      return
    }

    if (loadedStyleKindRef.current !== "raster") {
      styleLoadedRef.current = false
      loadedStyleKindRef.current = "raster"
      map.setStyle(buildRasterBundleStyle(mapStyle))
      return
    }

    applyRasterStyleSelection(map, mapStyle)
    if (selectedMarkerRef.current) {
      selectedMarkerRef.current.labelEl.style.textShadow =
        "0 0 3px rgba(15,23,42,0.98), 0 1px 4px rgba(15,23,42,0.95), 0 0 6px rgba(15,23,42,0.9)"
    }
  }, [mapStyle])

  // Resize MapLibre canvas when container resizes (mobile/tablet rotation & view switch)
  useEffect(() => {
    const map = mapRef.current
    const el = containerRef.current
    if (!map || !el) return
    const timer = window.setTimeout(() => map.resize(), 60)
    let rafId = 0
    const ro = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        map.resize()
      })
    })
    ro.observe(el)
    return () => {
      window.clearTimeout(timer)
      if (rafId) window.cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [])

  // Dismiss map context menu on outside click/touch or Escape
  useEffect(() => {
    if (!ctxMenu) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        ctxMenuRef.current &&
        !ctxMenuRef.current.contains(e.target as Node)
      ) {
        setCtxMenu(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxMenu(null)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown, { passive: true })
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [ctxMenu])

  const activeStyleOption =
    MAP_STYLES.find((s) => s.id === mapStyle) ?? MAP_STYLES[0]

  return (
    <div className={`relative ${className}`}>
      <div ref={containerRef} className="h-full w-full" />
      {topToolbarSlot && (
        <div className="explorer-map-toolbar pointer-events-none absolute top-2.5 right-[max(0.625rem,env(safe-area-inset-right))] left-[calc(3rem+env(safe-area-inset-left))] z-19 flex flex-wrap items-center gap-1.5 sm:right-auto sm:left-[calc(3.5rem+env(safe-area-inset-left))] md:left-14">
          <div className="pointer-events-auto min-w-0 flex-1 sm:flex-initial">
            {topToolbarSlot}
          </div>
        </div>
      )}
      {ctxMenu && (
        <div
          ref={ctxMenuRef}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="absolute z-40 w-57 overflow-hidden rounded-2xl border border-border/70 bg-popover/95 p-1.5 text-xs text-popover-foreground shadow-2xl ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/10"
          role="menu"
        >
          <div className="mb-1 flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            <span className="truncate">
              {ctxMenu.lat.toFixed(5)}, {ctxMenu.lng.toFixed(5)}
            </span>
          </div>

          {onPickLocation && (
            <button
              type="button"
              onClick={() => {
                onPickRef.current?.({ lat: ctxMenu.lat, lng: ctxMenu.lng })
                setCtxMenu(null)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition hover:bg-muted"
            >
              <MapPin className="size-3.5 shrink-0 text-primary" />
              <span>{t(locale, "mapCtxPickLocation")}</span>
            </button>
          )}

          {onContextAddCheckpoint && (
            <button
              type="button"
              onClick={() => {
                onContextAddCheckpointRef.current?.({
                  lat: ctxMenu.lat,
                  lng: ctxMenu.lng,
                })
                setCtxMenu(null)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition hover:bg-muted"
            >
              <PlusCircle className="size-3.5 shrink-0 text-primary" />
              <span>{t(locale, "mapCtxAddCheckpoint")}</span>
            </button>
          )}

          {onContextAddMyCheckpoint && (
            <button
              type="button"
              onClick={() => {
                onContextAddMyCheckpointRef.current?.({
                  lat: ctxMenu.lat,
                  lng: ctxMenu.lng,
                })
                setCtxMenu(null)
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition hover:bg-muted"
            >
              <BookmarkPlus className="size-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
              <span>{t(locale, "addMyCheckpoint")}</span>
            </button>
          )}

          <button
            type="button"
            disabled={ctxGpsBusy}
            onClick={async () => {
              setCtxGpsBusy(true)
              try {
                const fix = await getCurrentGpsPosition({
                  highAccuracyTimeoutMs: 6000,
                  fallbackTimeoutMs: 8000,
                })
                onUserLocationChangeRef.current?.(fix)
                onPickRef.current?.({ lat: fix.lat, lng: fix.lng })
                mapRef.current?.flyTo({
                  center: [fix.lng, fix.lat],
                  zoom: Math.max(mapRef.current?.getZoom() ?? 14, 15),
                  duration: 700,
                })
                setCtxMenu(null)
              } catch (err) {
                if (err instanceof GpsError) {
                  onGeolocateErrorRef.current?.(err.code)
                }
              } finally {
                setCtxGpsBusy(false)
              }
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted disabled:opacity-50"
          >
            {ctxGpsBusy ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-emerald-600" />
            ) : (
              <Crosshair className="size-3.5 shrink-0 text-emerald-600" />
            )}
            <span>{t(locale, "mapCtxUseMyGps")}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard?.writeText(
                  `${ctxMenu.lat}, ${ctxMenu.lng}`
                )
                setCtxCopied(true)
                window.setTimeout(() => setCtxMenu(null), 650)
              } catch {
                setCtxMenu(null)
              }
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted"
          >
            {ctxCopied ? (
              <Check className="size-3.5 shrink-0 text-emerald-600" />
            ) : (
              <Copy className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <span>
              {ctxCopied
                ? t(locale, "mapCtxCopied")
                : t(locale, "mapCtxCopyCoords")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              mapRef.current?.easeTo({
                center: [ctxMenu.lng, ctxMenu.lat],
                duration: 500,
              })
              setCtxMenu(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted"
          >
            <Navigation className="size-3.5 shrink-0 text-muted-foreground" />
            <span>{t(locale, "mapCtxCenterHere")}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              window.open(
                `https://www.google.com/maps?q=${ctxMenu.lat},${ctxMenu.lng}`,
                "_blank",
                "noopener,noreferrer"
              )
              setCtxMenu(null)
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted"
          >
            <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
            <span>{t(locale, "mapCtxOpenGoogleMaps")}</span>
          </button>
        </div>
      )}
      {layersCtrlHost &&
        createPortal(
          <div ref={styleMenuRef} className="relative">
            <div className="maplibregl-ctrl-group">
              <button
                type="button"
                onClick={() => setStyleMenuOpen((o) => !o)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                className={`cursor-pointer transition ${
                  styleMenuOpen ? "text-primary" : "text-foreground"
                }`}
                title={t(locale, STYLE_I18N[activeStyleOption.id].label)}
                aria-label={t(locale, "mapLayers")}
                aria-expanded={styleMenuOpen}
              >
                <Layers className="size-4" />
              </button>
            </div>
            {styleMenuOpen && (
              <div className="absolute top-0 left-full z-30 ml-2 max-h-[65dvh] w-56 overflow-y-auto rounded-2xl border bg-card p-1 shadow-xl ring-1 ring-border">
                {MAP_STYLES.map((styleOpt) => {
                  const selected = styleOpt.id === mapStyle
                  const StyleIcon = STYLE_ICONS[styleOpt.id]
                  return (
                    <button
                      key={styleOpt.id}
                      type="button"
                      onClick={() => {
                        setMapStyle(styleOpt.id)
                        onStyleChangeRef.current?.(styleOpt.id)
                        setStyleMenuOpen(false)
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                        selected
                          ? "bg-primary/10 font-semibold text-primary"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <StyleIcon
                          className={`size-4 shrink-0 ${selected ? "text-primary" : "text-muted-foreground"}`}
                        />
                        <div className="min-w-0">
                          <div className="truncate">
                            {t(locale, STYLE_I18N[styleOpt.id].label)}
                          </div>
                          <div className="truncate text-[10px] font-normal text-muted-foreground">
                            {t(locale, STYLE_I18N[styleOpt.id].sublabel)}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <Check className="size-3.5 shrink-0 text-primary" />
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>,
          layersCtrlHost
        )}
    </div>
  )
}
