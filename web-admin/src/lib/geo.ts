import type { GeoPoint, Locale, SafetyLevel, SafetyZone } from "@/api/types"
import { t } from "@/lib/i18n"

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
    return t(locale, "distMeters", { meters })
  }
  const formatted = km < 10 ? km.toFixed(1) : Math.round(km).toString()
  return t(locale, "distKm", { formatted })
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
  if (!iso) return t(locale, "syncNever")
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return t(locale, "syncRecently")
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) {
    return t(locale, "syncJustNow")
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return t(locale, "syncMinAgo", { n: diffMin })
  }
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) {
    return t(locale, "syncHourAgo", { n: diffHr })
  }
  const diffDays = Math.floor(diffHr / 24)
  return t(locale, "syncDayAgo", { n: diffDays })
}

function toValidGeoPoint(latStr: string, lngStr: string): GeoPoint | null {
  const lat = Number.parseFloat(latStr.trim())
  const lng = Number.parseFloat(lngStr.trim())
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (lat === 0 && lng === 0) return null
  return { lat, lng }
}

/**
 * Parses direct `lat, lng` coordinates or full Google Maps URLs with inline coordinates
 * (`!3d...!4d...`, `/maps/search/lat,+lng`, `@lat,lng`, `?q=lat,lng`, `?ll=lat,lng`).
 * Returns null for short share links like `maps.app.goo.gl/...` that require server-side resolution.
 */
export function parseLocationInput(rawInput: string): GeoPoint | null {
  const input = rawInput.trim()
  if (!input) return null

  const direct = input.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (direct) {
    return toValidGeoPoint(direct[1], direct[2])
  }

  const placePin = input.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
  if (placePin) {
    const pt = toValidGeoPoint(placePin[1], placePin[2])
    if (pt) return pt
  }

  try {
    const url = new URL(input)
    for (const key of ["q", "ll", "query", "center", "destination", "sll"]) {
      const val = url.searchParams.get(key)
      if (!val) continue
      const qp = val.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/)
      if (qp) {
        const pt = toValidGeoPoint(qp[1], qp[2])
        if (pt) return pt
      }
    }
  } catch {
    // Not a full URL; continue regex checks
  }

  const searchMatch = input.match(/\/maps\/(?:search|place)\/(-?\d+(?:\.\d+)?),(?:\+|%20|\s)*(-?\d+(?:\.\d+)?)/)
  if (searchMatch) {
    const pt = toValidGeoPoint(searchMatch[1], searchMatch[2])
    if (pt) return pt
  }

  const atMatch = input.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (atMatch) {
    const pt = toValidGeoPoint(atMatch[1], atMatch[2])
    if (pt) return pt
  }

  return null
}
