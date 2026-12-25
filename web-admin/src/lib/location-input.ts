import type { GeoPoint } from "@/api/types"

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

  const direct = input.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/
  )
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
      const qp = val.match(
        /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/
      )
      if (qp) {
        const pt = toValidGeoPoint(qp[1], qp[2])
        if (pt) return pt
      }
    }
  } catch {
    // Not a full URL; continue regex checks
  }

  const searchMatch = input.match(
    /\/maps\/(?:search|place)\/(-?\d+(?:\.\d+)?),(?:\+|%20|\s)*(-?\d+(?:\.\d+)?)/
  )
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
