import { useEffect, useRef, useState } from "react"
import * as maplibregl from "maplibre-gl"
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import "maplibre-gl/dist/maplibre-gl.css"
import { Box, Layers, Maximize2, Minimize2 } from "lucide-react"
import type { Checkpoint, GeoPoint, SafetyLevel, SafetyZone } from "@/api/types"

maplibregl.setWorkerUrl(maplibreWorkerUrl)

const TILE_URL =
  (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ||
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png"

const GOOGLE_SATELLITE_TILES = [
  "https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
  "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
  "https://mt2.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
  "https://mt3.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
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

function buildCheckpointsGeoJSON(list: Checkpoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: list
      .filter((cp) => cp.location && Number.isFinite(cp.location.lng) && Number.isFinite(cp.location.lat))
      .map((cp) => ({
        type: "Feature" as const,
        properties: {
          id: cp.id,
          name: cp.name.en,
          color: levelColor(cp.safety.status),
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

export interface CambodiaMapProps {
  checkpoints?: Checkpoint[]
  safetyZones?: SafetyZone[]
  selectedPoint?: GeoPoint | null
  previewRadiusM?: number
  focusTarget?: { lng: number; lat: number; zoom?: number } | null
  onSelectCheckpoint?: (cp: Checkpoint) => void
  onPickLocation?: (pt: GeoPoint) => void
  defaultSatellite?: boolean
  className?: string
}

export function CambodiaMap({
  checkpoints = [],
  safetyZones = [],
  selectedPoint,
  previewRadiusM,
  focusTarget,
  onSelectCheckpoint,
  onPickLocation,
  defaultSatellite = false,
  className = "h-full w-full",
}: CambodiaMapProps) {
  const [satellite, setSatellite] = useState(defaultSatellite)
  const [is3D, setIs3D] = useState(true)
  const [expanded, setExpanded] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null)
  const is3DRef = useRef(is3D)

  const onPickRef = useRef(onPickLocation)
  const onSelectRef = useRef(onSelectCheckpoint)
  const checkpointByIdRef = useRef<Map<string, Checkpoint>>(new Map())
  const checkpointsRef = useRef<Checkpoint[]>(checkpoints)
  const safetyZonesRef = useRef<SafetyZone[]>(safetyZones)
  const selectedPointRef = useRef<GeoPoint | null | undefined>(selectedPoint)
  const previewRadiusRef = useRef<number | undefined>(previewRadiusM)

  useEffect(() => {
    is3DRef.current = is3D
    onPickRef.current = onPickLocation
    onSelectRef.current = onSelectCheckpoint
    checkpointsRef.current = checkpoints
    safetyZonesRef.current = safetyZones
    selectedPointRef.current = selectedPoint
    previewRadiusRef.current = previewRadiusM
  }, [is3D, onPickLocation, onSelectCheckpoint, checkpoints, safetyZones, selectedPoint, previewRadiusM])

  useEffect(() => {
    if (!containerRef.current) return

    // Declare all GeoJSON sources & WebGL layers directly in the initial style
    // so points and safety zones render on Frame 1 without waiting for map.on("load").
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: GLYPHS_URL,
        sources: {
          osm: {
            type: "raster",
            tiles: [TILE_URL],
            tileSize: 256,
            maxzoom: 19,
            attribution: "© OpenStreetMap contributors",
          },
          satellite: {
            type: "raster",
            tiles: GOOGLE_SATELLITE_TILES,
            tileSize: 256,
            maxzoom: 21,
            attribution: "Map data © Google",
          },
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
          checkpoints: {
            type: "geojson",
            data: buildCheckpointsGeoJSON(checkpointsRef.current),
            cluster: true,
            clusterMaxZoom: 13,
            clusterRadius: 48,
          },
        },
        layers: [
          {
            id: "osm-tiles",
            type: "raster",
            source: "osm",
            layout: { visibility: defaultSatellite ? "none" : "visible" },
          },
          {
            id: "satellite-tiles",
            type: "raster",
            source: "satellite",
            layout: { visibility: defaultSatellite ? "visible" : "none" },
          },
          {
            id: "terrain-hillshade",
            type: "hillshade",
            source: "hillshade-dem",
            layout: { visibility: "visible" },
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
            layout: { visibility: "none" },
            paint: {
              "fill-color": ["get", "color"],
              "fill-opacity": 0.22,
            },
          },
          {
            id: "safety-zones-extrusion",
            type: "fill-extrusion",
            source: "safety-zones",
            layout: { visibility: "visible" },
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
            id: "clusters",
            type: "circle",
            source: "checkpoints",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#2563eb",
                10,
                "#4f46e5",
                50,
                "#0f172a",
              ],
              "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 50, 26],
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "cluster-count",
            type: "symbol",
            source: "checkpoints",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Semibold"],
              "text-size": 12,
            },
            paint: {
              "text-color": "#ffffff",
            },
          },
          {
            id: "unclustered-point",
            type: "circle",
            source: "checkpoints",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": 9,
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#ffffff",
            },
          },
        ],
        terrain: {
          source: "terrain-dem",
          exaggeration: 1.6,
        },
        sky: {
          "sky-color": "#7dd3fc",
          "horizon-color": "#e0f2fe",
          "fog-color": "#f8fafc",
          "sky-horizon-blend": 0.5,
          "fog-ground-blend": 0.6,
        },
      },
      center: CAMBODIA_CENTER,
      zoom: 6.6,
      minZoom: 4,
      maxZoom: 21,
      pitch: 48,
      bearing: -12,
      maxPitch: 75,
      maxTileCacheSize: 512,
      refreshExpiredTiles: false,
    })

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      "top-right"
    )
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
        showUserLocation: true,
      }),
      "top-right"
    )

    // Re-sync once style finishes initializing in case props arrived mid-init
    map.on("style.load", () => {
      const cpSrc = map.getSource("checkpoints") as maplibregl.GeoJSONSource | undefined
      cpSrc?.setData(buildCheckpointsGeoJSON(checkpointsRef.current))
      const szSrc = map.getSource("safety-zones") as maplibregl.GeoJSONSource | undefined
      szSrc?.setData(buildZonesGeoJSON(safetyZonesRef.current))
      const pvSrc = map.getSource("preview-circle") as maplibregl.GeoJSONSource | undefined
      pvSrc?.setData(buildPreviewGeoJSON(selectedPointRef.current, previewRadiusRef.current))

      if (!is3DRef.current) {
        map.setTerrain(null)
        if (map.getLayer("terrain-hillshade")) {
          map.setLayoutProperty("terrain-hillshade", "visibility", "none")
        }
        if (map.getLayer("safety-zones-extrusion")) {
          map.setLayoutProperty("safety-zones-extrusion", "visibility", "none")
        }
        if (map.getLayer("safety-zones-fill")) {
          map.setLayoutProperty("safety-zones-fill", "visibility", "visible")
        }
        map.jumpTo({ pitch: 0, bearing: 0 })
      }
    })

    // Click cluster -> zoom in to expand
    map.on("click", "clusters", (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: ["clusters"] })
      if (!features.length) return
      const clusterId = features[0].properties?.cluster_id as number | undefined
      if (clusterId === undefined) return
      const source = map.getSource("checkpoints") as maplibregl.GeoJSONSource | undefined
      if (!source) return
      void source.getClusterExpansionZoom(clusterId).then((zoom) => {
        const geom = features[0].geometry
        if (geom.type === "Point") {
          map.easeTo({
            center: geom.coordinates as [number, number],
            zoom: Math.min(zoom + 0.5, 16),
            duration: 500,
          })
        }
      })
    })

    // Click individual checkpoint -> open detail sheet
    map.on("click", "unclustered-point", (e) => {
      const feature = e.features?.[0]
      const id = feature?.properties?.id as string | undefined
      if (!id) return
      const cp = checkpointByIdRef.current.get(id)
      if (cp) {
        onSelectRef.current?.(cp)
      }
    })

    // Pointer cursor on hover
    for (const layerId of ["clusters", "unclustered-point"]) {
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
      const hitLayers = ["clusters", "unclustered-point"].filter((id) => Boolean(map.getLayer(id)))
      if (hitLayers.length > 0 && map.queryRenderedFeatures(e.point, { layers: hitLayers }).length > 0) {
        return
      }
      onPickRef.current({
        lng: Number(e.lngLat.lng.toFixed(6)),
        lat: Number(e.lngLat.lat.toFixed(6)),
      })
    })

    mapRef.current = map
    return () => {
      pickMarkerRef.current?.remove()
      map.remove()
      mapRef.current = null
    }
  }, [defaultSatellite])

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
    src?.setData(buildCheckpointsGeoJSON(checkpoints))
  }, [checkpoints])

  // Update single picked location marker + optional preview circle
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    pickMarkerRef.current?.remove()
    pickMarkerRef.current = null

    if (selectedPoint) {
      const marker = new maplibregl.Marker({
        color: "#2563eb",
        draggable: Boolean(onPickRef.current),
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
  }, [selectedPoint, previewRadiusM])

  // Fly to focusTarget
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusTarget) return
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 11,
      pitch: is3DRef.current ? 52 : 0,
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
    map.easeTo({
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -12 : 0,
      duration: 600,
    })
  }, [is3D])

  // Toggle Street vs Satellite basemap visibility
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (map.getLayer("osm-tiles")) {
      map.setLayoutProperty("osm-tiles", "visibility", satellite ? "none" : "visible")
    }
    if (map.getLayer("satellite-tiles")) {
      map.setLayoutProperty("satellite-tiles", "visibility", satellite ? "visible" : "none")
    }
  }, [satellite])

  // Resize MapLibre canvas when expanded/collapsed
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const timer = window.setTimeout(() => map.resize(), 60)
    return () => window.clearTimeout(timer)
  }, [expanded])

  return (
    <div
      className={
        expanded
          ? "fixed inset-4 z-[60] overflow-hidden rounded-3xl border bg-background shadow-2xl"
          : `relative ${className}`
      }
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-card/90 px-3 py-1.5 text-xs font-medium text-foreground shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card"
          title="Toggle Street / Satellite imagery"
        >
          <Layers className="size-3.5" />
          {satellite ? "Street Map" : "Satellite"}
        </button>
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-medium shadow-md ring-1 backdrop-blur-md transition ${
            is3D
              ? "bg-primary text-primary-foreground ring-primary/40 hover:bg-primary/90"
              : "bg-card/90 text-foreground ring-border hover:bg-card"
          }`}
          title="Toggle 3D Terrain & Extrusion / 2D Flat Map"
        >
          <Box className="size-3.5" />
          {is3D ? "3D" : "2D"}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-card/90 px-2.5 py-1.5 text-xs font-medium text-foreground shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card"
          title={expanded ? "Exit large map" : "Expand map"}
        >
          {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          {expanded ? "Done" : "Expand"}
        </button>
      </div>
    </div>
  )
}
