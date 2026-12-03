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
  CHECKPOINT_CATEGORY_PHARMACY:
    '<path d="M10.5 20.5L19 12a4.95 4.95 0 1 0-7-7l-8.5 8.5a4.95 4.95 0 0 0 7 7z"/><path d="M8.5 8.5l7 7"/>',
  CHECKPOINT_CATEGORY_RESORT:
    '<path d="M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4"/><path d="M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3"/><path d="M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35z"/><path d="M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14"/>',
  CHECKPOINT_CATEGORY_MARKET_MART:
    '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  CHECKPOINT_CATEGORY_ATM_BANK:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
  CHECKPOINT_CATEGORY_PARKING:
    '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
  CHECKPOINT_CATEGORY_RESTROOM:
    '<circle cx="9" cy="5" r="1.5"/><path d="M7 9h4v5H9.5v5H8v-5H7V9z"/><circle cx="16" cy="5" r="1.5"/><path d="M14.5 9h3l1 6h-1.5v4h-2v-4H13.5l1-6z"/>',
  CHECKPOINT_CATEGORY_BOAT_PIER:
    '<circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V21M5 13H2a10 10 0 0 0 20 0h-3"/>',
  CHECKPOINT_CATEGORY_BUS_TRANSPORT:
    '<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M4 11h16M7 17v2M17 17v2M8 14h.01M16 14h.01"/>',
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
  CHECKPOINT_CATEGORY_PHARMACY: "#e11d48",
  CHECKPOINT_CATEGORY_RESORT: "#0d9488",
  CHECKPOINT_CATEGORY_MARKET_MART: "#ea580c",
  CHECKPOINT_CATEGORY_ATM_BANK: "#059669",
  CHECKPOINT_CATEGORY_PARKING: "#4f46e5",
  CHECKPOINT_CATEGORY_RESTROOM: "#0284c7",
  CHECKPOINT_CATEGORY_BOAT_PIER: "#1d4ed8",
  CHECKPOINT_CATEGORY_BUS_TRANSPORT: "#6d28d9",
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

export type NavVehicleType = "car" | "moto" | "walk" | "arrow"

export function buildVehicleSvgElement(vehicle: NavVehicleType = "car"): HTMLDivElement {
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
