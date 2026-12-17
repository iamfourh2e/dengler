import type { GeoPoint, Locale, SafetyLevel, SafetyZone } from "@/api/types"

const EARTH_RADIUS_KM = 6371

/** Returns great-circle distance in kilometers between two WGS84 points. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Formats distance in km/m cleanly for UI chips. */
export function formatDistanceKm(km: number, locale: Locale = "en"): string {
  if (!Number.isFinite(km) || km < 0) return ""
  if (km < 1) {
    const meters = Math.round(km * 1000)
    return locale === "km" ? `${meters} ម៉ែត្រ` : `${meters} m`
  }
  const formatted = km < 10 ? km.toFixed(1) : Math.round(km).toString()
  return locale === "km" ? `${formatted} គ.ម` : `${formatted} km`
}

/** Pure client-side point-in-circle check for offline safety zone alerts. */
export function isPointInSafetyZone(pt: GeoPoint, zone: SafetyZone): boolean {
  if (
    !zone.center ||
    !Number.isFinite(zone.center.lat) ||
    !Number.isFinite(zone.center.lng) ||
    !Number.isFinite(zone.radius_m) ||
    zone.radius_m <= 0
  ) {
    return false
  }
  return haversineKm(pt, zone.center) * 1000 <= zone.radius_m
}

function safetySeverityRank(level: SafetyLevel): number {
  switch (level) {
    case "SAFETY_LEVEL_RESTRICTED":
      return 3
    case "SAFETY_LEVEL_CAUTION":
      return 2
    case "SAFETY_LEVEL_SAFE":
      return 1
    default:
      return 0
  }
}

/** Returns all active/pending safety zones containing `pt`, ordered most severe first. */
export function findContainingSafetyZones(
  pt: GeoPoint,
  zones: SafetyZone[]
): SafetyZone[] {
  return zones
    .filter((z) => isPointInSafetyZone(pt, z))
    .sort((a, b) => safetySeverityRank(b.level) - safetySeverityRank(a.level))
}

/** Formats an ISO sync timestamp into a compact relative age string (EN / KM). */
export function formatRelativeSyncTime(
  iso: string | undefined,
  locale: Locale = "en"
): string {
  if (!iso) return locale === "km" ? "មិនទាន់ធ្វើសមកាលកម្ម" : "never"
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return locale === "km" ? "ថ្មីៗនេះ" : "recently"
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) {
    return locale === "km" ? "អម្បាញ់មិញ" : "just now"
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return locale === "km" ? `${diffMin} នាទីមុន` : `${diffMin}m ago`
  }
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) {
    return locale === "km" ? `${diffHr} ម៉ោងមុន` : `${diffHr}h ago`
  }
  const diffDays = Math.floor(diffHr / 24)
  return locale === "km" ? `${diffDays} ថ្ងៃមុន` : `${diffDays}d ago`
}
