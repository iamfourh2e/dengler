import type * as maplibregl from "maplibre-gl"

function resolveTileUrl(): string {
  try {
    const configured = import.meta.env.VITE_MAP_TILE_URL as
      | string
      | undefined
    if (configured) return configured
  } catch {
    // import.meta.env is only provided by Vite (e.g. plain Node tests)
  }
  return "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
}

export const TILE_URL = resolveTileUrl()

export type MapStyleId =
  | "osm"
  | "voyager"
  | "positron"
  | "dark-matter"
  | "liberty"
  | "bright"
  | "fiord"
  | "colorful"
  | "eclipse"
  | "graybeard"
  | "arcgis-hybrid"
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
  styleUrl?: string
  tiles?: string[]
  overlayTiles?: string[]
  maxzoom: number
  attribution: string
  paint?: maplibregl.RasterLayerSpecification["paint"]
}

export const MAP_STYLES: MapStyleOption[] = [
  {
    id: "osm",
    label: "OSM",
    sublabel: "OpenStreetMap",
    layerId: "osm-tiles",
    tiles: [TILE_URL],
    maxzoom: 19,
    attribution: "© OpenStreetMap contributors",
  },
  {
    id: "voyager",
    label: "Voyager",
    sublabel: "CARTO",
    layerId: "voyager-gl",
    styleUrl: "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json",
    maxzoom: 20,
    attribution: "© CARTO © OpenStreetMap contributors",
  },
  {
    id: "positron",
    label: "Positron",
    sublabel: "CARTO",
    layerId: "positron-gl",
    styleUrl: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    maxzoom: 20,
    attribution: "© CARTO © OpenStreetMap contributors",
  },
  {
    id: "dark-matter",
    label: "Dark Matter",
    sublabel: "CARTO",
    layerId: "dark-matter-gl",
    styleUrl:
      "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    maxzoom: 20,
    attribution: "© CARTO © OpenStreetMap contributors",
  },
  {
    id: "liberty",
    label: "Liberty",
    sublabel: "OpenFreeMap",
    layerId: "liberty-gl",
    styleUrl: "https://tiles.openfreemap.org/styles/liberty",
    maxzoom: 20,
    attribution: "© OpenFreeMap © OpenStreetMap contributors",
  },
  {
    id: "bright",
    label: "Bright",
    sublabel: "OpenFreeMap",
    layerId: "bright-gl",
    styleUrl: "https://tiles.openfreemap.org/styles/bright",
    maxzoom: 20,
    attribution: "© OpenFreeMap © OpenStreetMap contributors",
  },
  {
    id: "fiord",
    label: "Fiord",
    sublabel: "OpenFreeMap",
    layerId: "fiord-gl",
    styleUrl: "https://tiles.openfreemap.org/styles/fiord",
    maxzoom: 20,
    attribution: "© OpenFreeMap © OpenStreetMap contributors",
  },
  {
    id: "colorful",
    label: "Colorful",
    sublabel: "VersaTiles",
    layerId: "colorful-gl",
    styleUrl: "https://tiles.versatiles.org/assets/styles/colorful/style.json",
    maxzoom: 20,
    attribution: "© VersaTiles © OpenStreetMap contributors",
  },
  {
    id: "eclipse",
    label: "Eclipse",
    sublabel: "VersaTiles",
    layerId: "eclipse-gl",
    styleUrl: "https://tiles.versatiles.org/assets/styles/eclipse/style.json",
    maxzoom: 20,
    attribution: "© VersaTiles © OpenStreetMap contributors",
  },
  {
    id: "graybeard",
    label: "Graybeard",
    sublabel: "VersaTiles",
    layerId: "graybeard-gl",
    styleUrl: "https://tiles.versatiles.org/assets/styles/graybeard/style.json",
    maxzoom: 20,
    attribution: "© VersaTiles © OpenStreetMap contributors",
  },
  {
    id: "arcgis-hybrid",
    label: "ArcGIS Hybrid",
    sublabel: "Esri imagery + labels",
    layerId: "arcgis-hybrid-tiles",
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ],
    overlayTiles: [
      "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    ],
    maxzoom: 19,
    attribution: "Tiles © Esri",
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

function hasDownloadableTileTemplate(style: MapStyleOption | undefined) {
  const template = style?.tiles?.[0]
  return Boolean(
    template &&
      template.includes("{z}") &&
      template.includes("{x}") &&
      template.includes("{y}")
  )
}

/** True when the style can be downloaded as offline raster tiles. */
export function isDownloadableMapStyle(styleId: MapStyleId): boolean {
  return hasDownloadableTileTemplate(
    MAP_STYLES.find((style) => style.id === styleId)
  )
}

/**
 * Offline tile downloads only support raster tile-template styles.
 * Vector GL styles fall back to the OSM raster style so downloads still work
 * regardless of the active basemap.
 */
export function resolveDownloadableStyleId(styleId: MapStyleId): MapStyleId {
  return isDownloadableMapStyle(styleId) ? styleId : "osm"
}

export function isLightMapStyle(style: MapStyleId): boolean {
  return (
    style === "osm" ||
    style === "voyager" ||
    style === "positron" ||
    style === "liberty" ||
    style === "bright" ||
    style === "colorful" ||
    style === "graybeard" ||
    style === "google_terrain" ||
    style === "opentopo"
  )
}
