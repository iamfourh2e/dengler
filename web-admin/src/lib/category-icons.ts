import type * as maplibregl from "maplibre-gl"
import type { CheckpointCategory } from "@/api/types"

const DEFAULT_ICON_SVG =
  '<circle cx="12" cy="12" r="4" fill="#ffffff"/>'

export const CATEGORY_SVG_PATHS: Record<CheckpointCategory, string> = {
  CHECKPOINT_CATEGORY_ATTRACTION:
    '<path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01z"/>',
  CHECKPOINT_CATEGORY_TRAILHEAD:
    '<path d="M4 20l5-10 4 6 3-4 4 8H4z"/>',
  CHECKPOINT_CATEGORY_REST_STOP:
    '<path d="M4 15h16M6 15v4M18 15v4M12 4v11M5 10c0-3.5 3.1-6 7-6s7 2.5 7 6H5z"/>',
  CHECKPOINT_CATEGORY_CAMPING:
    '<path d="M3 20h18M5 20L12 5l7 15M12 13v7"/>',
  CHECKPOINT_CATEGORY_RANGER_STATION:
    '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
  CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL:
    '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z"/>',
  CHECKPOINT_CATEGORY_POLICE_TOURIST:
    '<path d="M12 2l7 3v6c0 5-3 8-7 10-4-2-7-5-7-10V5l7-3z"/><circle cx="12" cy="11" r="2.5"/>',
  CHECKPOINT_CATEGORY_WATER_SOURCE:
    '<path d="M12 2.7l5.3 6.6a7 7 0 1 1-10.6 0L12 2.7z"/>',
  CHECKPOINT_CATEGORY_FUEL_CHARGING:
    '<path d="M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14M3 20h12M14 10h2a2 2 0 0 1 2 2v4a2 2 0 0 0 4 0V9l-3-3M7 8h4v4H7z"/>',
  CHECKPOINT_CATEGORY_HAZARD:
    '<path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4"/><circle cx="12" cy="17" r="0.8" fill="#ffffff"/>',
  CHECKPOINT_CATEGORY_WATERFALL:
    '<path d="M7 4v10M12 4v12M17 4v9M4 18c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 4 0"/>',
  CHECKPOINT_CATEGORY_VIEWPOINT:
    '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
  CHECKPOINT_CATEGORY_TEMPLE_PAGODA:
    '<path d="M12 2l2 4h-4l2-4zM7 9h10l-1-3H8L7 9zM5 13h14l-1.5-4h-11L5 13zM6 13v7h12v-7M10 20v-4h4v4"/>',
  CHECKPOINT_CATEGORY_BEACH_ISLAND:
    '<circle cx="12" cy="8" r="3.5"/><path d="M3 16c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0M3 20c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0"/>',
  CHECKPOINT_CATEGORY_FOOD_CAFE:
    '<path d="M6 3v7a3 3 0 0 0 6 0V3M9 3v18M17 3v18M17 3c2 2 2 6 0 8"/>',
  CHECKPOINT_CATEGORY_LODGING:
    '<path d="M3 19v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M3 15h18M7 10V7h4v3"/>',
  CHECKPOINT_CATEGORY_REPAIR_GARAGE:
    '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1 2.4-2.2z"/>',
  CHECKPOINT_CATEGORY_BORDER_GATE:
    '<path d="M5 21V4M5 5h11l-2 4 2 4H5"/>',
}

export const CATEGORY_COLORS: Record<CheckpointCategory, string> = {
  CHECKPOINT_CATEGORY_ATTRACTION: "#ec4899",
  CHECKPOINT_CATEGORY_TRAILHEAD: "#16a34a",
  CHECKPOINT_CATEGORY_REST_STOP: "#06b6d4",
  CHECKPOINT_CATEGORY_CAMPING: "#15803d",
  CHECKPOINT_CATEGORY_RANGER_STATION: "#059669",
  CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL: "#ef4444",
  CHECKPOINT_CATEGORY_POLICE_TOURIST: "#2563eb",
  CHECKPOINT_CATEGORY_WATER_SOURCE: "#0ea5e9",
  CHECKPOINT_CATEGORY_FUEL_CHARGING: "#3b82f6",
  CHECKPOINT_CATEGORY_HAZARD: "#dc2626",
  CHECKPOINT_CATEGORY_WATERFALL: "#0284c7",
  CHECKPOINT_CATEGORY_VIEWPOINT: "#6366f1",
  CHECKPOINT_CATEGORY_TEMPLE_PAGODA: "#d97706",
  CHECKPOINT_CATEGORY_BEACH_ISLAND: "#14b8a6",
  CHECKPOINT_CATEGORY_FOOD_CAFE: "#f97316",
  CHECKPOINT_CATEGORY_LODGING: "#8b5cf6",
  CHECKPOINT_CATEGORY_REPAIR_GARAGE: "#64748b",
  CHECKPOINT_CATEGORY_BORDER_GATE: "#7c3aed",
}

const DEFAULT_CATEGORY_COLOR = "#64748b"

export function getCategoryColor(category: string | undefined): string {
  if (category && category in CATEGORY_COLORS) {
    return CATEGORY_COLORS[category as CheckpointCategory]
  }
  return DEFAULT_CATEGORY_COLOR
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${innerPaths}</svg>`
}

function buildApplePinSvg(innerPaths: string, color: string, width = 36, height = 44): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 44">
    <defs>
      <linearGradient id="applePinSheen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.08"/>
      </linearGradient>
    </defs>
    <path d="M18 2C9.716 2 3 8.716 3 17c0 8.9 10.6 19.6 14.15 23.1a1.2 1.2 0 0 0 1.7 0C22.4 36.6 33 25.9 33 17 33 8.716 26.284 2 18 2z" fill="${color}" stroke="#ffffff" stroke-width="2.4"/>
    <path d="M18 2C9.716 2 3 8.716 3 17c0 8.9 10.6 19.6 14.15 23.1a1.2 1.2 0 0 0 1.7 0C22.4 36.6 33 25.9 33 17 33 8.716 26.284 2 18 2z" fill="url(#applePinSheen)"/>
    <svg x="9" y="8" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${innerPaths}</svg>
  </svg>`
}

function loadSvgImage(svg: string, width = 36, height = 44): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image(width, height)
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

export function buildCategoryPinElement(
  category?: CheckpointCategory | string,
  color = "#2563eb",
  draggable = false
): HTMLDivElement {
  const inner =
    category && category in CATEGORY_SVG_PATHS
      ? CATEGORY_SVG_PATHS[category as CheckpointCategory]
      : DEFAULT_ICON_SVG

  const el = document.createElement("div")
  el.style.width = "36px"
  el.style.height = "44px"
  el.style.cursor = draggable ? "grab" : "pointer"
  el.style.filter = "drop-shadow(0 3px 6px rgba(0,0,0,0.35))"
  el.innerHTML = buildApplePinSvg(inner, color, 36, 44)
  return el
}

export async function registerCategoryMapIcons(map: maplibregl.Map): Promise<void> {
  const categoryEntries: Array<[string, string]> = [
    ["DEFAULT", DEFAULT_ICON_SVG],
    ...Object.entries(CATEGORY_SVG_PATHS),
  ]

  const tasks: Array<Promise<void>> = []

  for (const [cat, inner] of categoryEntries) {
    const iconId = `cat-${cat}`
    if (!map.hasImage(iconId)) {
      tasks.push(
        loadSvgImage(buildWhiteSvgString(inner), 32, 32)
          .then((img) => {
            if (!map.hasImage(iconId)) {
              map.addImage(iconId, img, { pixelRatio: 2 })
            }
          })
          .catch(() => {})
      )
    }

    const pinId = `pin-${cat}`
    const color = cat === "DEFAULT" ? DEFAULT_CATEGORY_COLOR : CATEGORY_COLORS[cat as CheckpointCategory]
    if (!map.hasImage(pinId)) {
      tasks.push(
        loadSvgImage(buildApplePinSvg(inner, color, 36, 44), 36, 44)
          .then((img) => {
            if (!map.hasImage(pinId)) {
              map.addImage(pinId, img, { pixelRatio: 2 })
            }
          })
          .catch(() => {})
      )
    }
  }

  await Promise.all(tasks)
}
