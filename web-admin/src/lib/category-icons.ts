import type * as maplibregl from "maplibre-gl"
import type { CheckpointCategory } from "@/api/types"

/**
 * Crisp, solid-filled white POI glyphs (24x24 viewBox) inspired by
 * Apple Maps (iOS 18 SF Symbols) and Google Maps (Material Rounded) pins.
 * Every glyph is designed for instant legibility on satellite, hybrid, and street maps.
 */
export const DEFAULT_ICON_SVG =
  '<circle cx="12" cy="12" r="4.5" fill="#ffffff"/>'

/** Distinct violet accent + person glyph for personal ("My") checkpoints. */
export const USER_CHECKPOINT_PIN_COLOR = "#7c3aed"
export const USER_CHECKPOINT_PIN_IMAGE_ID = "user-checkpoint-pin"
export const USER_CHECKPOINT_ICON_SVG =
  '<path fill="#ffffff" d="M12 12.4a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4zm-5.7 6.8c0-2.7 2.55-4.75 5.7-4.75s5.7 2.05 5.7 4.75c0 .95-.77 1.7-1.7 1.7H8c-.93 0-1.7-.75-1.7-1.7z"/>'

export const CATEGORY_SVG_PATHS: Record<CheckpointCategory, string> = {
  // Attraction — classic Google/Apple sightseeing camera glyph
  CHECKPOINT_CATEGORY_ATTRACTION:
    '<path fill="#ffffff" fill-rule="evenodd" d="M9.4 4h5.2l1.4 2H19a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 5 6h3l1.4-2zM12 8.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 1 1 0-9zM17.8 8.4a.95.95 0 1 1 0 1.9.95.95 0 1 1 0-1.9z"/><circle cx="12" cy="13" r="2.2" fill="#ffffff"/>',

  // Trailhead — bold twin mountain peaks with snow ridge
  CHECKPOINT_CATEGORY_TRAILHEAD:
    '<path fill="#ffffff" d="M13.6 5.4a1 1 0 0 1 1.72 0l6.4 11.1A1 1 0 0 1 20.86 18H3.14a1 1 0 0 1-.86-1.5l4.6-7.95a1 1 0 0 1 1.72 0l1.95 3.38 3.05-6.53z"/>',

  // Rest Stop — bold picnic pavilion / gazebo roof & bench
  CHECKPOINT_CATEGORY_REST_STOP:
    '<path fill="#ffffff" d="M12 3.2L3.2 8.8a.9.9 0 0 0 .48 1.66H5v7.04H3.5a.9.9 0 0 0 0 1.8h17a.9.9 0 0 0 0-1.8H19v-7.04h1.32a.9.9 0 0 0 .48-1.66L12 3.2zm-4.6 7.26h9.2v7.04h-2.4v-3.2h-4.4v3.2H7.4v-7.04z"/>',

  // Camping — iconic Apple/Google solid A-frame tent with dark doorway cutout
  CHECKPOINT_CATEGORY_CAMPING:
    '<path fill="#ffffff" fill-rule="evenodd" d="M12 3.6c.42 0 .8.24.98.62l7.4 13.78H21a1 1 0 1 1 0 2H3a1 1 0 1 1 0-2h.62l7.4-13.78c.18-.38.56-.62.98-.62zm0 7.6L8.9 18h6.2L12 11.2z"/>',

  // Ranger Station — solid ranger shield with check cutout
  CHECKPOINT_CATEGORY_RANGER_STATION:
    '<path fill="#ffffff" fill-rule="evenodd" d="M12 2.5l7.5 3.1c.48.2.8.67.8 1.2v4.9c0 4.95-3.16 8.98-7.82 10.62a1.4 1.4 0 0 1-.96 0C6.86 20.68 3.7 16.65 3.7 11.7V6.8c0-.53.32-1 .8-1.2L12 2.5zm3.95 7.45a1 1 0 0 0-1.42-1.42l-3.43 3.43-1.48-1.48a1 1 0 1 0-1.42 1.42l2.19 2.19a1 1 0 0 0 1.42 0l4.14-4.14z"/>',

  // Emergency Medical — bold rounded medical cross
  CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL:
    '<path fill="#ffffff" d="M9.5 3.5A1.5 1.5 0 0 1 11 2h2a1.5 1.5 0 0 1 1.5 1.5V9.5h6A1.5 1.5 0 0 1 22 11v2a1.5 1.5 0 0 1-1.5 1.5h-6v6A1.5 1.5 0 0 1 13 22h-2a1.5 1.5 0 0 1-1.5-1.5v-6h-6A1.5 1.5 0 0 1 2 13v-2a1.5 1.5 0 0 1 1.5-1.5h6v-6z"/>',

  // Tourist Police — solid badge shield with star cutout
  CHECKPOINT_CATEGORY_POLICE_TOURIST:
    '<path fill="#ffffff" fill-rule="evenodd" d="M12 2.4l7.6 3c.48.2.8.66.8 1.18v5.1c0 5-3.18 9.05-7.86 10.68a1.6 1.6 0 0 1-1.08 0C6.78 20.73 3.6 16.68 3.6 11.68v-5.1c0-.52.32-.98.8-1.18l7.6-3zm0 5.1l1.18 2.48 2.72.35-2 1.88.5 2.7L12 13.58l-2.4 1.33.5-2.7-2-1.88 2.72-.35L12 7.5z"/>',

  // Water Source — glossy solid water droplet
  CHECKPOINT_CATEGORY_WATER_SOURCE:
    '<path fill="#ffffff" d="M12 2.4c.42 0 .82.2 1.07.55 2.74 3.74 6.18 7.55 6.18 11.3a7.25 7.25 0 1 1-14.5 0c0-3.75 3.44-7.56 6.18-11.3.25-.35.65-.55 1.07-.55z"/>',

  // Fuel & Charging — solid gas station pump
  CHECKPOINT_CATEGORY_FUEL_CHARGING:
    '<path fill="#ffffff" fill-rule="evenodd" d="M5 4.5A2.5 2.5 0 0 1 7.5 2h6A2.5 2.5 0 0 1 16 4.5V10h1.2a2.3 2.3 0 0 1 2.3 2.3v4.2a1 1 0 1 0 2 0V9.7l-1.9-1.9a1 1 0 0 1 1.4-1.4l2.2 2.2c.48.48.75 1.13.75 1.8v6.1a3 3 0 0 1-6 0v-4.2a.3.3 0 0 0-.3-.3H16v7.5h.5a1 1 0 1 1 0 2H4.5a1 1 0 1 1 0-2H5v-15zm2.5 1.2v4.3h6V5.7h-6z"/>',

  // Hazard — solid warning triangle with exclamation cutout
  CHECKPOINT_CATEGORY_HAZARD:
    '<path fill="#ffffff" fill-rule="evenodd" d="M10.44 3.5a1.8 1.8 0 0 1 3.12 0l8.04 14.1A1.8 1.8 0 0 1 20.04 20.3H3.96a1.8 1.8 0 0 1-1.56-2.7l8.04-14.1zM12 8.2a1.1 1.1 0 0 0-1.1 1.1v4a1.1 1.1 0 1 0 2.2 0v-4A1.1 1.1 0 0 0 12 8.2zm0 7.2a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"/>',

  // Waterfall — bold cascading cliff & splash waves
  CHECKPOINT_CATEGORY_WATERFALL:
    '<path fill="#ffffff" d="M6 3.5a1.5 1.5 0 0 1 1.5-1.5h1a1.5 1.5 0 0 1 1.5 1.5V14a1.2 1.2 0 1 1-2.4 0V5.2H7.5V14a1.5 1.5 0 0 1-3 0V3.5H6zm5.5 0A1.5 1.5 0 0 1 13 2h1a1.5 1.5 0 0 1 1.5 1.5v11.2a1.2 1.2 0 1 1-2.4 0V3.5h-1.6zm5 1A1.25 1.25 0 0 1 17.75 3.25h.5A1.25 1.25 0 0 1 19.5 4.5v9a1.25 1.25 0 1 1-2.5 0v-9h-.5zM3.2 18.6c1.6 1.2 3.2 1.2 4.8 0 1.6-1.2 3.2-1.2 4.8 0 1.6 1.2 3.2 1.2 4.8 0 1.1-.82 2.2-1 3.2-.6a1.1 1.1 0 0 1-.8 2.05c-.4-.15-.85-.06-1.35.32-2.25 1.68-4.75 1.68-7 0-.9-.67-1.7-.67-2.6 0-2.25 1.68-4.75 1.68-7 0a1.1 1.1 0 0 1 1.15-1.77z"/>',

  // Viewpoint — bold binoculars / scenic camera eye
  CHECKPOINT_CATEGORY_VIEWPOINT:
    '<path fill="#ffffff" fill-rule="evenodd" d="M12 5C6.4 5 2.5 9.6 2.1 11.4a1.8 1.8 0 0 0 0 1.2C2.5 14.4 6.4 19 12 19s9.5-4.6 9.9-6.4a1.8 1.8 0 0 0 0-1.2C21.5 9.6 17.6 5 12 5zm0 10.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"/><circle cx="12" cy="12" r="1.6" fill="#ffffff"/>',

  // Temple / Pagoda — iconic Khmer stepped Angkor-style spire silhouette
  CHECKPOINT_CATEGORY_TEMPLE_PAGODA:
    '<path fill="#ffffff" fill-rule="evenodd" d="M12 2l2.1 3.6H9.9L12 2zM8 7h8l1.2 2.8H6.8L8 7zm-2.4 4.2h12.8l1.6 2.8H4l1.6-2.8zM5.2 15.2h13.6V21H5.2v-5.8zm4.8 2V21h4v-3.8h-4z"/>',

  // Beach & Island — solid sun + bold ocean waves
  CHECKPOINT_CATEGORY_BEACH_ISLAND:
    '<circle cx="12" cy="8.2" r="4.2" fill="#ffffff"/><path fill="#ffffff" d="M2.6 15.4c1.6 1.15 3.3 1.15 4.9 0 1.7-1.2 3.4-1.2 5.1 0 1.6 1.15 3.3 1.15 4.9 0 1.1-.8 2.2-1 3.3-.6a1.1 1.1 0 0 1-.8 2.05c-.4-.15-.85-.06-1.35.3-2.25 1.65-4.85 1.65-7.1 0-.9-.65-1.7-.65-2.6 0-2.25 1.65-4.85 1.65-7.1 0a1.1 1.1 0 1 1 1.35-1.75zm0 3.8c1.6 1.15 3.3 1.15 4.9 0 1.7-1.2 3.4-1.2 5.1 0 1.6 1.15 3.3 1.15 4.9 0 1.1-.8 2.2-1 3.3-.6a1.1 1.1 0 0 1-.8 2.05c-.4-.15-.85-.06-1.35.3-2.25 1.65-4.85 1.65-7.1 0-.9-.65-1.7-.65-2.6 0-2.25 1.65-4.85 1.65-7.1 0a1.1 1.1 0 1 1 1.35-1.75z"/>',

  // Food & Cafe — classic Apple/Google solid fork & knife
  CHECKPOINT_CATEGORY_FOOD_CAFE:
    '<path fill="#ffffff" d="M6.2 2.8a.9.9 0 0 1 .9.9v4.8h1V3.7a.9.9 0 1 1 1.8 0v4.8h1V3.7a.9.9 0 1 1 1.8 0v5.1a3.2 3.2 0 0 1-2.3 3.07V20a1.1 1.1 0 1 1-2.2 0v-8.13A3.2 3.2 0 0 1 5.3 8.8V3.7a.9.9 0 0 1 .9-.9zm11.4-.1c1.6 0 2.9 2.3 2.9 5.5 0 2.08-.78 3.68-1.8 4.4V20a1.1 1.1 0 1 1-2.2 0V3.8c0-.61.49-1.1 1.1-1.1z"/>',

  // Lodging — classic Apple/Google solid hotel bed
  CHECKPOINT_CATEGORY_LODGING:
    '<path fill="#ffffff" d="M3.2 6.5A1.2 1.2 0 0 1 4.4 5.3h.6a1.2 1.2 0 0 1 1.2 1.2v6.3h14.6a1.2 1.2 0 0 1 1.2 1.2v4.7a1.2 1.2 0 1 1-2.4 0v-1.7H6.2v1.7a1.2 1.2 0 1 1-2.4 0V6.5h-.6z"/><circle cx="9.2" cy="9.4" r="2.2" fill="#ffffff"/><path fill="#ffffff" d="M12.4 7.6h6.2a3.2 3.2 0 0 1 3.2 3.2v1H12.4V7.6z"/>',

  // Repair / Garage — bold solid wrench
  CHECKPOINT_CATEGORY_REPAIR_GARAGE:
    '<path fill="#ffffff" d="M20.6 7.3a5.2 5.2 0 0 1-7.1 5.4l-6.6 6.6a2.1 2.1 0 1 1-3-3l6.6-6.6a5.2 5.2 0 0 1 5.4-7.1l-2.6 2.6a1.2 1.2 0 0 0 0 1.7l1.8 1.8a1.2 1.2 0 0 0 1.7 0l2.6-2.6c.42.36.82.76 1.2 1.2z"/>',

  // Border Gate — bold solid flag
  CHECKPOINT_CATEGORY_BORDER_GATE:
    '<path fill="#ffffff" d="M5.5 3a1.2 1.2 0 0 1 1.2 1.2V5h11.1a1.1 1.1 0 0 1 .96 1.64L16.8 10l1.96 3.36a1.1 1.1 0 0 1-.96 1.64H6.7V20a1.2 1.2 0 1 1-2.4 0V4.2A1.2 1.2 0 0 1 5.5 3z"/>',

  // Pharmacy — bold solid pill capsule with diagonal split
  CHECKPOINT_CATEGORY_PHARMACY:
    '<path fill="#ffffff" fill-rule="evenodd" d="M18.95 5.05a5.2 5.2 0 0 0-7.35 0L5.05 11.6a5.2 5.2 0 1 0 7.35 7.35l6.55-6.55a5.2 5.2 0 0 0 0-7.35zm-2.55 6.03l-3.48-3.48 1.13-1.13a3 3 0 0 1 4.24 4.24l-1.89 1.89z"/>',

  // Resort — bold tropical palm tree
  CHECKPOINT_CATEGORY_RESORT:
    '<path fill="#ffffff" d="M12.2 8.8c-1.8-2.4-5.4-3-8.4-1.2 2.4-.2 4.6.6 6.1 2.2-2.6.4-4.7 2.2-5.4 4.8 1.8-1.4 3.9-2 6-1.7-.4 2.5-.6 5.2-1.4 7.7h3.8c-.4-2.5-.6-5.2-.3-7.7 2.1-.3 4.2.3 6 1.7-.7-2.6-2.8-4.4-5.4-4.8 1.5-1.6 3.7-2.4 6.1-2.2-3-1.8-6.6-1.2-8.4 1.2.4-2.3 1.4-4.2 3.1-5.5-2.6.2-4.6 1.7-5.6 4.1-.3-1.8.2-3.5 1.3-4.9-2.2 1-3.6 3.1-3.6 5.7 1.2-1.3 2.8-1.9 4.5-1.6z"/>',

  // Market / Mart — classic Apple/Google solid shopping bag
  CHECKPOINT_CATEGORY_MARKET_MART:
    '<path fill="#ffffff" fill-rule="evenodd" d="M7.5 7.5V6.8a4.5 4.5 0 1 1 9 0v.7h2.3A1.7 1.7 0 0 1 20.5 9.2v9.6a2.7 2.7 0 0 1-2.7 2.7H6.2a2.7 2.7 0 0 1-2.7-2.7V9.2a1.7 1.7 0 0 1 1.7-1.7h2.3zm2.2 0h4.6V6.8a2.3 2.3 0 1 0-4.6 0v.7zm-1.1 3.7a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm6.8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>',

  // ATM / Bank — bold solid credit card / bank bill
  CHECKPOINT_CATEGORY_ATM_BANK:
    '<path fill="#ffffff" fill-rule="evenodd" d="M4.2 5.2h15.6A2.2 2.2 0 0 1 22 7.4v9.2a2.2 2.2 0 0 1-2.2 2.2H4.2A2.2 2.2 0 0 1 2 16.6V7.4a2.2 2.2 0 0 1 2.2-2.2zm0 3.6v2.2h15.6V8.8H4.2zm2 5.4a1 1 0 1 0 0 2h4.2a1 1 0 1 0 0-2H6.2z"/>',

  // Parking — bold solid rounded P sign
  CHECKPOINT_CATEGORY_PARKING:
    '<path fill="#ffffff" fill-rule="evenodd" d="M6.8 4.2A1.2 1.2 0 0 1 8 3h5.4a5.6 5.6 0 0 1 0 11.2H10v5.6a1.6 1.6 0 1 1-3.2 0V4.2zm3.2 2v4.8h3.4a2.4 2.4 0 0 0 0-4.8H10z"/>',

  // Restroom — clean solid WC figures
  CHECKPOINT_CATEGORY_RESTROOM:
    '<circle cx="8" cy="5.2" r="2" fill="#ffffff"/><path fill="#ffffff" d="M5.5 9.2A1.5 1.5 0 0 1 7 7.7h2a1.5 1.5 0 0 1 1.5 1.5v5.1h-1v5.2a1.1 1.1 0 1 1-2.2 0v-5.2h-.8v5.2a1.1 1.1 0 1 1-2.2 0v-5.2h1.2V9.2z"/><circle cx="16.2" cy="5.2" r="2" fill="#ffffff"/><path fill="#ffffff" d="M14.7 7.7h3a1.5 1.5 0 0 1 1.45 1.15l1.3 5.2a1 1 0 0 1-.97 1.25h-1.2v4.2a1.1 1.1 0 1 1-2.2 0v-4.2h-.4v4.2a1.1 1.1 0 1 1-2.2 0v-4.2h-1.1a1 1 0 0 1-.97-1.25l1.3-5.2A1.5 1.5 0 0 1 14.7 7.7z"/>',

  // Boat Pier — bold solid anchor
  CHECKPOINT_CATEGORY_BOAT_PIER:
    '<path fill="#ffffff" d="M12 2.6a3.1 3.1 0 0 1 1.3 5.91v1.49h2.2a1.1 1.1 0 1 1 0 2.2h-2.2v6.1a6.4 6.4 0 0 0 4.6-4.2h-.9a1 1 0 1 1 0-2h2.4a1.2 1.2 0 0 1 1.2 1.2A8.6 8.6 0 0 1 3.4 13.3a1.2 1.2 0 0 1 1.2-1.2H7a1 1 0 1 1 0 2h-.9a6.4 6.4 0 0 0 4.6 4.2v-6.1H8.5a1.1 1.1 0 1 1 0-2.2h2.2V8.51A3.1 3.1 0 0 1 12 2.6zm0 2a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2z"/>',

  // Bus & Transport — classic Apple/Google solid transit bus
  CHECKPOINT_CATEGORY_BUS_TRANSPORT:
    '<path fill="#ffffff" fill-rule="evenodd" d="M6.4 3h11.2A2.8 2.8 0 0 1 20.4 5.8v10.4a2.4 2.4 0 0 1-1.4 2.18V20a1.3 1.3 0 1 1-2.6 0v-1.2H7.6V20A1.3 1.3 0 1 1 5 20v-1.62a2.4 2.4 0 0 1-1.4-2.18V5.8A2.8 2.8 0 0 1 6.4 3zm-.6 3.2v5.4h12.4V6.2H5.8zm1.9 7.8a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7zm8.6 0a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7z"/>',
}

/**
 * Vibrant, high-contrast Apple Maps (iOS 18) & Google Maps POI palette.
 */
export const CATEGORY_COLORS: Record<CheckpointCategory, string> = {
  CHECKPOINT_CATEGORY_ATTRACTION: "#00897b",
  CHECKPOINT_CATEGORY_TRAILHEAD: "#16a34a",
  CHECKPOINT_CATEGORY_REST_STOP: "#0891b2",
  CHECKPOINT_CATEGORY_CAMPING: "#15803d",
  CHECKPOINT_CATEGORY_RANGER_STATION: "#059669",
  CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL: "#ef4444",
  CHECKPOINT_CATEGORY_POLICE_TOURIST: "#2563eb",
  CHECKPOINT_CATEGORY_WATER_SOURCE: "#0ea5e9",
  CHECKPOINT_CATEGORY_FUEL_CHARGING: "#2563eb",
  CHECKPOINT_CATEGORY_HAZARD: "#dc2626",
  CHECKPOINT_CATEGORY_WATERFALL: "#0284c7",
  CHECKPOINT_CATEGORY_VIEWPOINT: "#6366f1",
  CHECKPOINT_CATEGORY_TEMPLE_PAGODA: "#d97706",
  CHECKPOINT_CATEGORY_BEACH_ISLAND: "#0d9488",
  CHECKPOINT_CATEGORY_FOOD_CAFE: "#f97316",
  CHECKPOINT_CATEGORY_LODGING: "#8b5cf6",
  CHECKPOINT_CATEGORY_REPAIR_GARAGE: "#475569",
  CHECKPOINT_CATEGORY_BORDER_GATE: "#7c3aed",
  CHECKPOINT_CATEGORY_PHARMACY: "#e11d48",
  CHECKPOINT_CATEGORY_RESORT: "#0f766e",
  CHECKPOINT_CATEGORY_MARKET_MART: "#ea580c",
  CHECKPOINT_CATEGORY_ATM_BANK: "#059669",
  CHECKPOINT_CATEGORY_PARKING: "#4f46e5",
  CHECKPOINT_CATEGORY_RESTROOM: "#0284c7",
  CHECKPOINT_CATEGORY_BOAT_PIER: "#1d4ed8",
  CHECKPOINT_CATEGORY_BUS_TRANSPORT: "#6d28d9",
}

const DEFAULT_CATEGORY_COLOR = "#475569"

export function getCategoryColor(category: string | undefined): string {
  if (category && category in CATEGORY_COLORS) {
    return CATEGORY_COLORS[category as CheckpointCategory]
  }
  return DEFAULT_CATEGORY_COLOR
}

export function getCategoryInnerPaths(
  category: string | undefined,
  fillColor = "#ffffff"
): string {
  const raw =
    category && category in CATEGORY_SVG_PATHS
      ? CATEGORY_SVG_PATHS[category as CheckpointCategory]
      : DEFAULT_ICON_SVG
  return raw.replaceAll("#ffffff", fillColor)
}

export function getCategoryMapIconId(category: string | undefined): string {
  if (category && category in CATEGORY_SVG_PATHS) {
    return `cat-${category}`
  }
  return "cat-DEFAULT"
}

export function getCategoryPinImageId(category: string | undefined): string {
  const cat = category && category in CATEGORY_SVG_PATHS ? category : "DEFAULT"
  return `pin-${cat}`
}

function buildWhiteSvgString(innerPaths: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24">${innerPaths}</svg>`
}

/**
 * Modern Apple Maps / Google Maps POI teardrop pin with crisp white circular plate
 * underneath the category-colored icon for maximum contrast on satellite & street tiles.
 */
export function buildApplePinSvg(
  innerPaths: string,
  color: string,
  width = 44,
  height = 54,
  idSuffix = "pin"
): string {
  const sheenId = `pinSheen-${idSuffix}`
  const shadowId = `pinGround-${idSuffix}`
  const coloredPaths = innerPaths.replaceAll("#ffffff", color)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 44 54">
    <defs>
      <linearGradient id="${sheenId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.26"/>
        <stop offset="45%" stop-color="#ffffff" stop-opacity="0.04"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.18"/>
      </linearGradient>
      <radialGradient id="${shadowId}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.46"/>
        <stop offset="60%" stop-color="#000000" stop-opacity="0.20"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <!-- Soft ground contact shadow anchored directly beneath pin tip -->
    <ellipse cx="22" cy="50.4" rx="8.8" ry="3.1" fill="url(#${shadowId})"/>
    <!-- Sculpted Apple/Google teardrop pin body with crisp white outer border -->
    <path d="M22 2.5C12.335 2.5 4.5 10.335 4.5 20c0 10.4 11.4 22.8 15.85 27.65a2.25 2.25 0 0 0 3.3 0C28.1 42.8 39.5 30.4 39.5 20 39.5 10.335 31.665 2.5 22 2.5z" fill="${color}" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/>
    <!-- Subtle specular depth sheen -->
    <path d="M22 3.8C13.05 3.8 5.8 11.05 5.8 20c0 9.8 10.9 21.75 15.25 26.5a1.3 1.3 0 0 0 1.9 0C27.3 41.75 38.2 29.8 38.2 20 38.2 11.05 30.95 3.8 22 3.8z" fill="url(#${sheenId})"/>
    <!-- Crisp white circular plate underneath the category icon -->
    <circle cx="22" cy="19.6" r="12.2" fill="#ffffff"/>
    <!-- Vibrant category-colored POI glyph centered on white plate -->
    <svg x="13" y="10.6" width="18" height="18" viewBox="0 0 24 24">${coloredPaths}</svg>
  </svg>`
}

function loadSvgImage(
  svg: string,
  width = 88,
  height = 108
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image(width, height)
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

export const SELECTED_PIN_WIDTH = 38
export const SELECTED_PIN_HEIGHT = 47

export function buildSelectedCategoryPinElement(
  category?: CheckpointCategory | string,
  color = "#2563eb",
  label = "",
  _isLightMapStyle = false
): {
  element: HTMLDivElement
  pinBody: HTMLDivElement
  labelEl: HTMLDivElement
} {
  const inner = getCategoryInnerPaths(category)
  const suffix = (category ?? "selected").replace(/[^a-zA-Z0-9_-]/g, "")

  const outer = document.createElement("div")
  outer.style.position = "relative"
  outer.style.width = `${SELECTED_PIN_WIDTH}px`
  outer.style.height = `${SELECTED_PIN_HEIGHT}px`
  outer.style.cursor = "pointer"
  outer.style.pointerEvents = "auto"
  outer.style.zIndex = "6"

  // Soft pulsing ground ring anchored beneath pin tip
  const pulseRing = document.createElement("div")
  pulseRing.style.position = "absolute"
  pulseRing.style.bottom = "1px"
  pulseRing.style.left = "50%"
  pulseRing.style.width = "16px"
  pulseRing.style.height = "8px"
  pulseRing.style.borderRadius = "9999px"
  pulseRing.style.border = `2px solid ${color}`
  pulseRing.style.background = `${color}33`
  pulseRing.style.pointerEvents = "none"
  pulseRing.style.transform = "translate(-50%, 50%) scale(0.75)"
  pulseRing.animate?.(
    [
      { transform: "translate(-50%, 50%) scale(0.72)", opacity: 0.78 },
      { transform: "translate(-50%, 50%) scale(1.95)", opacity: 0 },
    ],
    {
      duration: 1600,
      iterations: Infinity,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    }
  )
  outer.appendChild(pulseRing)

  const pinBody = document.createElement("div")
  pinBody.style.width = `${SELECTED_PIN_WIDTH}px`
  pinBody.style.height = `${SELECTED_PIN_HEIGHT}px`
  pinBody.style.transformOrigin = "50% 100%"
  pinBody.style.willChange = "transform"
  pinBody.style.filter = "drop-shadow(0 4px 10px rgba(0,0,0,0.38))"
  pinBody.innerHTML = buildApplePinSvg(
    inner,
    color,
    SELECTED_PIN_WIDTH,
    SELECTED_PIN_HEIGHT,
    `sel-${suffix}`
  )
  outer.appendChild(pinBody)

  const labelEl = document.createElement("div")
  labelEl.style.position = "absolute"
  labelEl.style.top = "calc(100% + 2px)"
  labelEl.style.left = "50%"
  labelEl.style.transform = "translateX(-50%)"
  labelEl.style.whiteSpace = "nowrap"
  labelEl.style.fontSize = "12px"
  labelEl.style.fontWeight = "600"
  labelEl.style.lineHeight = "1.2"
  labelEl.style.letterSpacing = "-0.01em"
  labelEl.style.color = "#ffffff"
  labelEl.style.pointerEvents = "none"
  void _isLightMapStyle
  labelEl.style.textShadow =
    "0 0 3px rgba(15,23,42,0.98), 0 1px 4px rgba(15,23,42,0.95), 0 0 6px rgba(15,23,42,0.9)"
  labelEl.textContent = label
  outer.appendChild(labelEl)

  return { element: outer, pinBody, labelEl }
}

export function buildCategoryPinElement(
  category?: CheckpointCategory | string,
  color = "#2563eb",
  draggable = false
): HTMLDivElement {
  const inner = getCategoryInnerPaths(category)
  const suffix = (category ?? "picked").replace(/[^a-zA-Z0-9_-]/g, "")

  const el = document.createElement("div")
  el.style.width = "40px"
  el.style.height = "49px"
  el.style.cursor = draggable ? "grab" : "pointer"
  el.style.filter = "drop-shadow(0 3px 6px rgba(0,0,0,0.32))"
  el.innerHTML = buildApplePinSvg(inner, color, 40, 49, `dom-${suffix}`)
  return el
}

export type NavVehicleType = "car" | "moto" | "walk" | "arrow"

export function buildVehicleSvgElement(
  vehicle: NavVehicleType = "car"
): HTMLDivElement {
  const el = document.createElement("div")
  el.style.width = "72px"
  el.style.height = "72px"
  el.style.display = "flex"
  el.style.alignItems = "center"
  el.style.justifyContent = "center"
  el.style.pointerEvents = "none"

  if (vehicle === "car") {
    // High-contrast 3D Pearl-White Sports SUV with blue GPS road ring & headlight beams
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64">
      <defs>
        <radialGradient id="proCarGlow" cx="50%" cy="54%" r="50%">
          <stop offset="40%" stop-color="#2563eb" stop-opacity="0.34"/>
          <stop offset="85%" stop-color="#2563eb" stop-opacity="0.08"/>
          <stop offset="100%" stop-color="#2563eb" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="proBeam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#fef08a" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="proBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="48%" stop-color="#f1f5f9"/>
          <stop offset="100%" stop-color="#94a3b8"/>
        </linearGradient>
        <linearGradient id="proSideShade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#cbd5e1"/>
          <stop offset="18%" stop-color="#ffffff"/>
          <stop offset="82%" stop-color="#f8fafc"/>
          <stop offset="100%" stop-color="#94a3b8"/>
        </linearGradient>
        <linearGradient id="proGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.92"/>
          <stop offset="40%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
        <filter id="proShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3.5" stdDeviation="2.8" flood-color="#000000" flood-opacity="0.58"/>
        </filter>
      </defs>
      <!-- Ambient GPS road halo + crisp ring -->
      <circle cx="32" cy="34" r="27" fill="url(#proCarGlow)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
      <!-- Headlight beams projecting forward -->
      <polygon points="22,12 14,0 27,0 26,12" fill="url(#proBeam)"/>
      <polygon points="38,12 37,0 50,0 42,12" fill="url(#proBeam)"/>
      <g filter="url(#proShadow)">
        <!-- 4 Recessed dark rubber tires -->
        <rect x="16.5" y="16" width="4.2" height="9" rx="2" fill="#090d16"/>
        <rect x="43.3" y="16" width="4.2" height="9" rx="2" fill="#090d16"/>
        <rect x="16.5" y="40" width="4.2" height="9" rx="2" fill="#090d16"/>
        <rect x="43.3" y="40" width="4.2" height="9" rx="2" fill="#090d16"/>
        <!-- Aerodynamic side mirrors -->
        <path d="M14.5 23.5l5-1.6v2.9l-4.4 1.1a.8.8 0 0 1-.6-1.4z" fill="#ffffff" stroke="#64748b" stroke-width="0.7"/>
        <path d="M49.5 23.5l-5-1.6v2.9l4.4 1.1a.8.8 0 0 0 .6-1.4z" fill="#ffffff" stroke="#64748b" stroke-width="0.7"/>
        <!-- Sculpted metallic lower chassis -->
        <rect x="19" y="10" width="26" height="45" rx="9.5" fill="url(#proBody)" stroke="#475569" stroke-width="0.9"/>
        <!-- Side fender & shoulder contour -->
        <rect x="20.2" y="11.2" width="23.6" height="42.6" rx="8.5" fill="url(#proSideShade)"/>
        <!-- Sculpted hood lines -->
        <path d="M23.5 13.5l1.5 6.5M40.5 13.5l-1.5 6.5" stroke="#cbd5e1" stroke-width="0.9" stroke-linecap="round"/>
        <!-- Panoramic cabin glass (windshield + side glass + rear glass) -->
        <path d="M22.2 20c2.2-1.8 17.4-1.8 19.6 0l1.2 21c-.8 5.5-2.5 7.5-11 7.5s-10.2-2-11-7.5l1.2-21z" fill="url(#proGlass)" stroke="#334155" stroke-width="0.7"/>
        <!-- Specular windshield reflection -->
        <path d="M23.5 20.5h7l-2.5 6h-5.3l.8-6z" fill="#ffffff" opacity="0.22"/>
        <!-- 3D Raised Metallic Roof + Tinted Sunroof -->
        <rect x="23.5" y="26.5" width="17" height="14.5" rx="3.8" fill="#ffffff" stroke="#94a3b8" stroke-width="0.7"/>
        <rect x="25.3" y="28.2" width="13.4" height="7.5" rx="2.2" fill="#0f172a" opacity="0.88"/>
        <!-- Roof rails -->
        <path d="M24.2 27.5v12.5M39.8 27.5v12.5" stroke="#94a3b8" stroke-width="0.9" stroke-linecap="round"/>
        <!-- Front LED DRLs -->
        <path d="M21 12.6c1.5-.8 3.2-1 4.8-.9" fill="none" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/>
        <path d="M43 12.6c-1.5-.8-3.2-1-4.8-.9" fill="none" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/>
        <!-- Glowing Rear LED Light Bar -->
        <path d="M21.2 52.2c3 1.1 18.6 1.1 21.6 0" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M21.5 52.2h4.5M38 52.2h4.5" stroke="#fecaca" stroke-width="1.2" stroke-linecap="round"/>
      </g>
    </svg>`
  } else if (vehicle === "moto") {
    // Sleek 3D Top-Down Motorcycle & Rider
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="58" height="58" viewBox="0 0 64 64">
      <defs>
        <radialGradient id="tdMotoGlow" cx="50%" cy="50%" r="50%">
          <stop offset="50%" stop-color="#059669" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#059669" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="tdMotoBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#34d399"/>
          <stop offset="100%" stop-color="#047857"/>
        </linearGradient>
        <radialGradient id="tdHelmet" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="55%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#64748b"/>
        </radialGradient>
        <filter id="tdMShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.4" flood-color="#000000" flood-opacity="0.48"/>
        </filter>
      </defs>
      <circle cx="32" cy="32" r="26" fill="url(#tdMotoGlow)"/>
      <g filter="url(#tdMShadow)">
        <rect x="29" y="10" width="6" height="10" rx="3" fill="#0f172a"/>
        <rect x="29" y="44" width="6" height="10" rx="3" fill="#0f172a"/>
        <path d="M19 21c4-2 22-2 26 0" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
        <rect x="26" y="16" width="12" height="31" rx="6" fill="url(#tdMotoBody)" stroke="#064e3b" stroke-width="0.9"/>
        <path d="M22 30l5-7M42 30l-5-7" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>
        <ellipse cx="32" cy="31" rx="9" ry="5.5" fill="#1e293b"/>
        <circle cx="32" cy="28" r="6.2" fill="url(#tdHelmet)" stroke="#334155" stroke-width="0.9"/>
        <path d="M27 24.5c3-1.4 7-1.4 10 0" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
        <circle cx="32" cy="12" r="2" fill="#fef08a"/>
        <rect x="29.5" y="49.5" width="5" height="2" rx="1" fill="#ef4444"/>
      </g>
    </svg>`
  } else if (vehicle === "walk") {
    // Sleek 3D Top-Down Pedestrian with directional cone
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="58" height="58" viewBox="0 0 64 64">
      <defs>
        <linearGradient id="tdWalkCone" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#0284c7" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="#0284c7" stop-opacity="0"/>
        </linearGradient>
        <radialGradient id="tdWalkHead" cx="40%" cy="32%" r="65%">
          <stop offset="0%" stop-color="#fde68a"/>
          <stop offset="100%" stop-color="#b45309"/>
        </radialGradient>
        <filter id="tdWShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#000000" flood-opacity="0.45"/>
        </filter>
      </defs>
      <polygon points="24,28 14,4 50,4 40,28" fill="url(#tdWalkCone)"/>
      <g filter="url(#tdWShadow)">
        <ellipse cx="27" cy="24" rx="3" ry="4.8" fill="#0f172a"/>
        <ellipse cx="37" cy="40" rx="3" ry="4.8" fill="#0f172a"/>
        <path d="M22 30l4-6M42 34l-4 6" stroke="#2563eb" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="32" cy="32" rx="10.5" ry="6.2" fill="#2563eb" stroke="#ffffff" stroke-width="1.4"/>
        <rect x="26" y="34" width="12" height="6.5" rx="2.5" fill="#f97316" stroke="#ffffff" stroke-width="1"/>
        <circle cx="32" cy="29.5" r="5.5" fill="url(#tdWalkHead)" stroke="#ffffff" stroke-width="1.4"/>
        <path d="M27 28.5c2-2.8 8-2.8 10 0z" fill="#1e293b"/>
      </g>
    </svg>`
  } else {
    // Sleek 3D cobalt-blue navigation chevron
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="58" height="58" viewBox="0 0 64 64">
      <defs>
        <linearGradient id="tdArrow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#60a5fa"/>
          <stop offset="100%" stop-color="#1d4ed8"/>
        </linearGradient>
        <filter id="tdAShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.6" flood-color="#000000" flood-opacity="0.48"/>
        </filter>
      </defs>
      <g filter="url(#tdAShadow)">
        <path d="M32 10L49 48l-17-7.5L15 48 32 10z" fill="url(#tdArrow)" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>
      </g>
    </svg>`
  }
  return el
}

export async function registerCategoryMapIcons(
  map: maplibregl.Map
): Promise<void> {
  const categoryEntries: Array<[string, string]> = [
    ["DEFAULT", DEFAULT_ICON_SVG],
    ...Object.entries(CATEGORY_SVG_PATHS),
  ]

  const tasks: Array<Promise<void>> = []

  for (const [cat, inner] of categoryEntries) {
    const iconId = `cat-${cat}`
    if (!map.hasImage(iconId)) {
      tasks.push(
        loadSvgImage(buildWhiteSvgString(inner), 48, 48)
          .then((img) => {
            if (!map.hasImage(iconId)) {
              map.addImage(iconId, img, { pixelRatio: 2 })
            }
          })
          .catch(() => {})
      )
    }

    const pinId = `pin-${cat}`
    const color =
      cat === "DEFAULT"
        ? DEFAULT_CATEGORY_COLOR
        : CATEGORY_COLORS[cat as CheckpointCategory]
    if (!map.hasImage(pinId)) {
      // Render at high resolution (88x108 @ pixelRatio 3 => ~29.3x36 logical px)
      // for razor-sharp Apple/Google Maps pins on Retina & 4K displays.
      tasks.push(
        loadSvgImage(buildApplePinSvg(inner, color, 88, 108, cat), 88, 108)
          .then((img) => {
            if (!map.hasImage(pinId)) {
              map.addImage(pinId, img, { pixelRatio: 3 })
            }
          })
          .catch(() => {})
      )
    }
  }

  if (!map.hasImage(USER_CHECKPOINT_PIN_IMAGE_ID)) {
    tasks.push(
      loadSvgImage(
        buildApplePinSvg(
          USER_CHECKPOINT_ICON_SVG,
          USER_CHECKPOINT_PIN_COLOR,
          88,
          108,
          "user"
        ),
        88,
        108
      )
        .then((img) => {
          if (!map.hasImage(USER_CHECKPOINT_PIN_IMAGE_ID)) {
            map.addImage(USER_CHECKPOINT_PIN_IMAGE_ID, img, { pixelRatio: 3 })
          }
        })
        .catch(() => {})
    )
  }

  await Promise.all(tasks)
}
