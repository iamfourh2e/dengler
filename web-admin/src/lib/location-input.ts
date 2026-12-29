import type { CheckpointCategory, GeoPoint } from "@/api/types"

const KHMER_RE = /[\u1780-\u17FF]/
const LATIN_RE = /[A-Za-z]/
const COORD_ONLY_RE =
  /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/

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

  const direct = input.match(COORD_ONLY_RE)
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
      const qp = val.match(COORD_ONLY_RE)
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

function cleanPlaceTitle(raw: string): string {
  let s = raw.trim()
  if (!s || /^google maps$/i.test(s) || s === "Google ផែនទី") return ""
  const middleDot = s.indexOf(" · ")
  if (middleDot > 0) s = s.slice(0, middleDot).trim()
  s = s.replace(/\s*[-–]\s*Google Maps$/i, "").trim()
  if (COORD_ONLY_RE.test(s)) return ""
  return s
}

/** Splits bilingual place names like `Kaiyo Cafe & Eatery | ខៃយ៉ូ` into EN and KM fields. */
export function splitBilingualPlaceName(raw: string): {
  placeName: string
  nameEn: string
  nameKm: string
} {
  const cleaned = cleanPlaceTitle(raw)
  if (!cleaned) return { placeName: "", nameEn: "", nameKm: "" }

  let parts: string[] = []
  for (const sep of ["|", "｜"]) {
    if (cleaned.includes(sep)) {
      parts = cleaned
        .split(sep)
        .map((p) => p.trim())
        .filter(Boolean)
      break
    }
  }
  if (parts.length === 0 && KHMER_RE.test(cleaned) && LATIN_RE.test(cleaned)) {
    for (const sep of [" / ", " - ", " – ", " • "]) {
      if (cleaned.includes(sep)) {
        parts = cleaned
          .split(sep)
          .map((p) => p.trim())
          .filter(Boolean)
        break
      }
    }
  }

  if (parts.length <= 1) {
    if (KHMER_RE.test(cleaned) && !LATIN_RE.test(cleaned)) {
      return { placeName: cleaned, nameEn: cleaned, nameKm: cleaned }
    }
    return { placeName: cleaned, nameEn: cleaned, nameKm: "" }
  }

  const enParts: string[] = []
  const kmParts: string[] = []
  for (const part of parts) {
    const hasKm = KHMER_RE.test(part)
    const hasLat = LATIN_RE.test(part)
    if (hasKm && !hasLat) {
      kmParts.push(part)
    } else if (hasLat && !hasKm) {
      enParts.push(part)
    } else if (hasKm) {
      kmParts.push(part)
    } else {
      enParts.push(part)
    }
  }
  const nameEn = enParts.join(" · ").trim() || cleaned
  const nameKm = kmParts.join(" · ").trim()
  return { placeName: cleaned, nameEn, nameKm }
}

/** Infers checkpoint category from English/Khmer place names or Google Maps category text. */
export function inferCategoryFromPlaceText(
  text: string
): CheckpointCategory | undefined {
  const s = text.toLowerCase()
  if (!s.trim()) return undefined
  if (
    /\b(cafe|coffee|eatery|restaurant|bistro|bakery|tea|noodle|kitchen|grill|bbq|dining|food)\b/.test(
      s
    ) ||
    /កាហ្វេ|ភោជនីយដ្ឋាន|អាហារ/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_FOOD_CAFE"
  }
  if (
    /\b(gas|petrol|fuel|charging|ev|tela|caltex|ptt|total|sokimex|savimex)\b/.test(
      s
    ) ||
    /ប្រេង|សាំង/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_FUEL_CHARGING"
  }
  if (/\b(pharmacy)\b/.test(s) || /ឱសថ/.test(text)) {
    return "CHECKPOINT_CATEGORY_PHARMACY"
  }
  if (
    /\b(hospital|clinic|medical|health|doctor)\b/.test(s) ||
    /មន្ទីរពេទ្យ|គ្លីនិក/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL"
  }
  if (/\b(police|gendarmerie)\b/.test(s) || /ប៉ូលិស|នគរបាល/.test(text)) {
    return "CHECKPOINT_CATEGORY_POLICE_TOURIST"
  }
  if (/\branger\b/.test(s) || /ឧទ្យានុរក្ស/.test(text)) {
    return "CHECKPOINT_CATEGORY_RANGER_STATION"
  }
  if (/\b(camp|camping|campsite|glamping)\b/.test(s) || /បោះតង់/.test(text)) {
    return "CHECKPOINT_CATEGORY_CAMPING"
  }
  if (/\b(trail|trailhead|hike|trek)\b/.test(s) || /ផ្លូវដើរ/.test(text)) {
    return "CHECKPOINT_CATEGORY_TRAILHEAD"
  }
  if (
    /\b(viewpoint|lookout|cliff|peak|summit)\b/.test(s) ||
    /ទេសភាព|កំពូល/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_VIEWPOINT"
  }
  if (/\b(waterfall)\b/.test(s) || /ទឹកជ្រោះ/.test(text)) {
    return "CHECKPOINT_CATEGORY_WATERFALL"
  }
  if (/\b(temple|wat|pagoda)\b/.test(s) || /វត្ត|ប្រាសាទ/.test(text)) {
    return "CHECKPOINT_CATEGORY_TEMPLE_PAGODA"
  }
  if (/\b(beach|island)\b/.test(s) || /ឆ្នេរ|កោះ/.test(text)) {
    return "CHECKPOINT_CATEGORY_BEACH_ISLAND"
  }
  if (/\b(resort)\b/.test(s) || /រីសត/.test(text)) {
    return "CHECKPOINT_CATEGORY_RESORT"
  }
  if (
    /\b(hotel|guesthouse|lodge|hostel|motel)\b/.test(s) ||
    /សណ្ឋាគារ|ផ្ទះសំណាក់/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_LODGING"
  }
  if (/\b(atm|aba|acleda|wing|bank)\b/.test(s) || /ធនាគារ/.test(text)) {
    return "CHECKPOINT_CATEGORY_ATM_BANK"
  }
  if (/\b(market|mart|minimart|shop|store)\b/.test(s) || /ផ្សារ/.test(text)) {
    return "CHECKPOINT_CATEGORY_MARKET_MART"
  }
  if (/\b(repair|garage|mechanic)\b/.test(s) || /ជួសជុល/.test(text)) {
    return "CHECKPOINT_CATEGORY_REPAIR_GARAGE"
  }
  if (/\b(pier|ferry|port|dock|boat)\b/.test(s) || /កំពង់ផែ/.test(text)) {
    return "CHECKPOINT_CATEGORY_BOAT_PIER"
  }
  if (
    /\b(park|lake|museum|attraction)\b/.test(s) ||
    /បឹង|សារមន្ទីរ|ឧទ្យាន/.test(text)
  ) {
    return "CHECKPOINT_CATEGORY_ATTRACTION"
  }
  return undefined
}

export interface GoogleMapsParsedDetails {
  point: GeoPoint | null
  placeName: string
  nameEn: string
  nameKm: string
  inferredCategory?: CheckpointCategory
}

/** Parses coordinates, bilingual place names, and category hint directly from a Google Maps URL. */
export function parseGoogleMapsDetails(
  rawInput: string
): GoogleMapsParsedDetails {
  const input = rawInput.trim()
  const point = parseLocationInput(input)
  let rawName = ""

  const placeMatch = input.match(/\/maps\/place\/([^/@?#]+)/)
  if (placeMatch) {
    try {
      rawName = decodeURIComponent(placeMatch[1].replace(/\+/g, " "))
    } catch {
      rawName = placeMatch[1].replace(/\+/g, " ")
    }
  } else {
    try {
      const u = new URL(input)
      rawName = u.searchParams.get("q") || u.searchParams.get("query") || ""
    } catch {
      // ignore non-URL
    }
  }

  const { placeName, nameEn, nameKm } = splitBilingualPlaceName(rawName)
  const inferredCategory = inferCategoryFromPlaceText(placeName)
  return { point, placeName, nameEn, nameKm, inferredCategory }
}
