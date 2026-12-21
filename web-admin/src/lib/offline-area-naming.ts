import { t } from "@/lib/i18n"
import { provinceLabel } from "@/lib/labels"
import { PROVINCES, type GeoPoint, type Locale } from "@/api/types"
import {
  inferProvinceFromCoords,
  isPointInCambodia,
  lookupNearbyPlace,
} from "@/lib/osm-lookup"

export const OFFLINE_AREA_LABEL_MAX_LENGTH = 80

function coordinateFallback(center: GeoPoint): string {
  return `${center.lat.toFixed(3)}, ${center.lng.toFixed(3)}`
}

function provinceDisplayName(
  province: ReturnType<typeof inferProvinceFromCoords>,
  locale: Locale
): string | null {
  if (province === "PROVINCE_OTHER") return null
  if (!PROVINCES.some((p) => p.value === province)) return null
  return provinceLabel(province, locale)
}

/**
 * Instant, offline-safe area name suggestion for a map center.
 * Uses the inferred Cambodian province, or rounded coordinates when the
 * center is outside Cambodia / far from known province centers.
 */
export function fallbackOfflineAreaName(
  center: GeoPoint,
  locale: Locale = "en"
): string {
  if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
    return t(locale, "offlineAreaFallback")
  }
  if (!isPointInCambodia(center.lng, center.lat)) {
    return coordinateFallback(center)
  }
  const province = inferProvinceFromCoords(center.lng, center.lat)
  return provinceDisplayName(province, locale) ?? coordinateFallback(center)
}

function cleanPlaceName(value: string | undefined): string {
  return value?.trim().replace(/\s+/g, " ") ?? ""
}

/**
 * Compose a human-readable area name from a locality-level reverse-geocode
 * result. Returns `null` when no place/province can be determined so the
 * caller can keep the local fallback.
 */
export function composeOfflineAreaName(
  info: Awaited<ReturnType<typeof lookupNearbyPlace>>,
  locale: Locale = "en"
): string | null {
  if (!info.inCambodia) return null

  const provinceLabel = provinceDisplayName(info.province, locale)
  const place =
    locale === "km"
      ? cleanPlaceName(info.nameKm) ||
        cleanPlaceName(info.nameEn) ||
        cleanPlaceName(info.sangkat) ||
        cleanPlaceName(info.district)
      : cleanPlaceName(info.nameEn) ||
        cleanPlaceName(info.district) ||
        cleanPlaceName(info.sangkat)

  if (!place && !provinceLabel) return null

  let composed: string
  if (place && provinceLabel) {
    const normalizedPlace = place.toLocaleLowerCase()
    const normalizedProvince = provinceLabel.toLocaleLowerCase()
    composed =
      normalizedPlace === normalizedProvince ||
      normalizedPlace.includes(normalizedProvince)
        ? place
        : `${place}, ${provinceLabel}`
  } else {
    composed = place || provinceLabel || ""
  }

  const trimmed = composed.trim().slice(0, OFFLINE_AREA_LABEL_MAX_LENGTH)
  return trimmed || null
}

/**
 * Suggests a name for the current map area center. Always resolves to a
 * non-empty string; the online reverse geocode fails silently and falls back
 * to the local province / coordinate label.
 */
export async function suggestOfflineAreaName(
  center: GeoPoint,
  locale: Locale = "en",
  signal?: AbortSignal
): Promise<string> {
  const fallback = fallbackOfflineAreaName(center, locale)
  try {
    const info = await lookupNearbyPlace(
      { lng: center.lng, lat: center.lat },
      signal,
      { zoom: 12, locale }
    )
    if (signal?.aborted) return fallback
    return composeOfflineAreaName(info, locale) ?? fallback
  } catch {
    return fallback
  }
}
