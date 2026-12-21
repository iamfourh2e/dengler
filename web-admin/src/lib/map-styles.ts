import type * as maplibregl from "maplibre-gl"

export const TILE_URL =
  (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ||
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png"

export type MapStyleId =
  | "osm"
  | "google_satellite"
  | "google_hybrid"
  | "google_terrain"
  | "opentopo"
  | "google_dark"

export interface MapStyleOption {
  id: MapStyleId
  label: string
  sublabel: string
  layerId: string
  tiles: string[]
  maxzoom: number
  attribution: string
  paint?: maplibregl.RasterLayerSpecification["paint"]
}

export const MAP_STYLES: MapStyleOption[] = [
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

export const TERRAIN_DEM_URL =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

export const GLYPHS_URL =
  "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf"

export function isLightMapStyle(style: MapStyleId): boolean {
  return style === "osm" || style === "google_terrain" || style === "opentopo"
}
