import type { CheckpointCategory, GeoPoint, Province } from "@/api/types"

export interface NearbyPlaceInfo {
  nameEn: string
  nameKm: string
  category: CheckpointCategory
  province: Province
  sangkat?: string
  district?: string
  address: string
  inCambodia: boolean
  country?: string
}

// Approximate Cambodia national border polygon [lng, lat] (includes islands & border towns)
const CAMBODIA_BORDER_POLYGON: Array<[number, number]> = [
  [102.75, 10.40],
  [102.90, 11.65],
  [102.75, 12.05],
  [102.34, 12.88],
  [102.54, 13.66],
  [102.89, 14.25],
  [104.20, 14.45],
  [105.21, 14.34],
  [105.85, 14.08],
  [106.70, 14.68],
  [107.55, 14.69],
  [107.63, 13.70],
  [107.58, 13.00],
  [107.52, 12.35],
  [106.90, 12.00],
  [106.45, 11.80],
  [105.90, 11.45],
  [106.22, 11.05],
  [106.10, 10.85],
  [105.20, 10.95],
  [104.45, 10.42],
  [104.35, 10.35],
  [103.50, 10.45],
]

/** Checks whether a [lng, lat] point lies within Cambodia's border polygon. */
export function isPointInCambodia(lng: number, lat: number): boolean {
  let inside = false
  for (let i = 0, j = CAMBODIA_BORDER_POLYGON.length - 1; i < CAMBODIA_BORDER_POLYGON.length; j = i++) {
    const [xi, yi] = CAMBODIA_BORDER_POLYGON[i]
    const [xj, yj] = CAMBODIA_BORDER_POLYGON[j]
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const PROVINCE_CENTERS: Array<{ code: Province; lat: number; lng: number; maxDist?: number }> = [
  { code: "PROVINCE_PHNOM_PENH", lat: 11.5564, lng: 104.9282, maxDist: 0.16 },
  { code: "PROVINCE_SIEM_REAP", lat: 13.3633, lng: 103.8564 },
  { code: "PROVINCE_KAMPOT", lat: 10.6104, lng: 104.1814 },
  { code: "PROVINCE_KEP", lat: 10.4829, lng: 104.3167, maxDist: 0.12 },
  { code: "PROVINCE_PREAH_SIHANOUK", lat: 10.6275, lng: 103.5221 },
  { code: "PROVINCE_KOH_KONG", lat: 11.6153, lng: 102.9838 },
  { code: "PROVINCE_MONDULKIRI", lat: 12.4558, lng: 107.1881 },
  { code: "PROVINCE_RATANAKIRI", lat: 13.7394, lng: 106.9873 },
  { code: "PROVINCE_KAMPONG_SPEU", lat: 11.4533, lng: 104.5209 },
  { code: "PROVINCE_BATTAMBANG", lat: 13.0957, lng: 103.2022 },
  { code: "PROVINCE_BATTAMBANG", lat: 12.8200, lng: 102.9200 }, // Ratanak Mondol / Samlout
  { code: "PROVINCE_BANTEAY_MEANCHEY", lat: 13.5859, lng: 102.9737 },
  { code: "PROVINCE_ODDAR_MEANCHEY", lat: 14.1818, lng: 103.5176 },
  { code: "PROVINCE_PAILIN", lat: 12.8489, lng: 102.6093, maxDist: 0.14 },
  { code: "PROVINCE_PREAH_VIHEAR", lat: 13.8073, lng: 104.9805 },
  { code: "PROVINCE_KAMPONG_THOM", lat: 12.7111, lng: 104.8887 },
  { code: "PROVINCE_PURSAT", lat: 12.5388, lng: 103.9192 },
  { code: "PROVINCE_KAMPONG_CHHNANG", lat: 12.2500, lng: 104.6667 },
  { code: "PROVINCE_KAMPONG_CHAM", lat: 11.9934, lng: 105.4635 },
  { code: "PROVINCE_TBOUNG_KHMUM", lat: 11.8891, lng: 105.6596 },
  { code: "PROVINCE_KANDAL", lat: 11.4868, lng: 104.9436 },
  { code: "PROVINCE_TAKEO", lat: 10.9908, lng: 104.7850 },
  { code: "PROVINCE_PREY_VENG", lat: 11.4868, lng: 105.3253 },
  { code: "PROVINCE_SVAY_RIENG", lat: 11.0879, lng: 105.7993 },
  { code: "PROVINCE_KRATIE", lat: 12.4881, lng: 106.0188 },
  { code: "PROVINCE_STUNG_TRENG", lat: 13.5259, lng: 105.9683 },
]

const ISO_TO_PROVINCE: Record<string, Province> = {
  "KH-1": "PROVINCE_BANTEAY_MEANCHEY",
  "KH-2": "PROVINCE_BATTAMBANG",
  "KH-3": "PROVINCE_KAMPONG_CHAM",
  "KH-4": "PROVINCE_KAMPONG_CHHNANG",
  "KH-5": "PROVINCE_KAMPONG_SPEU",
  "KH-6": "PROVINCE_KAMPONG_THOM",
  "KH-7": "PROVINCE_KAMPOT",
  "KH-8": "PROVINCE_KANDAL",
  "KH-9": "PROVINCE_KOH_KONG",
  "KH-10": "PROVINCE_KRATIE",
  "KH-11": "PROVINCE_MONDULKIRI",
  "KH-12": "PROVINCE_PHNOM_PENH",
  "KH-13": "PROVINCE_PREAH_VIHEAR",
  "KH-14": "PROVINCE_PREY_VENG",
  "KH-15": "PROVINCE_PURSAT",
  "KH-16": "PROVINCE_RATANAKIRI",
  "KH-17": "PROVINCE_SIEM_REAP",
  "KH-18": "PROVINCE_PREAH_SIHANOUK",
  "KH-19": "PROVINCE_STUNG_TRENG",
  "KH-20": "PROVINCE_SVAY_RIENG",
  "KH-21": "PROVINCE_TAKEO",
  "KH-22": "PROVINCE_ODDAR_MEANCHEY",
  "KH-23": "PROVINCE_KEP",
  "KH-24": "PROVINCE_PAILIN",
  "KH-25": "PROVINCE_TBOUNG_KHMUM",
}

function mapProvinceNameToEnum(raw: string): Province | null {
  const s = raw.toLowerCase()
  if (s.includes("phnom penh") || s.includes("ភ្នំពេញ")) return "PROVINCE_PHNOM_PENH"
  if (s.includes("banteay meanchey") || s.includes("បន្ទាយមានជ័យ")) return "PROVINCE_BANTEAY_MEANCHEY"
  if (s.includes("oddar meanchey") || s.includes("ឧត្តរមានជ័យ")) return "PROVINCE_ODDAR_MEANCHEY"
  if (s.includes("siem reap") || s.includes("សៀមរាប")) return "PROVINCE_SIEM_REAP"
  if (s.includes("battambang") || s.includes("បាត់ដំបង")) return "PROVINCE_BATTAMBANG"
  if (s.includes("pailin") || s.includes("ប៉ៃលិន")) return "PROVINCE_PAILIN"
  if (s.includes("preah vihear") || s.includes("ព្រះវិហារ")) return "PROVINCE_PREAH_VIHEAR"
  if (s.includes("kampong thom") || s.includes("កំពង់ធំ")) return "PROVINCE_KAMPONG_THOM"
  if (s.includes("pursat") || s.includes("ពោធិ៍សាត់")) return "PROVINCE_PURSAT"
  if (s.includes("kampong chhnang") || s.includes("កំពង់ឆ្នាំង")) return "PROVINCE_KAMPONG_CHHNANG"
  if (s.includes("kampong speu") || s.includes("កំពង់ស្ពឺ")) return "PROVINCE_KAMPONG_SPEU"
  if (s.includes("kampong cham") || s.includes("កំពង់ចាម")) return "PROVINCE_KAMPONG_CHAM"
  if (s.includes("tboung khmum") || s.includes("ត្បូងឃ្មុំ")) return "PROVINCE_TBOUNG_KHMUM"
  if (s.includes("kandal") || s.includes("កណ្តាល")) return "PROVINCE_KANDAL"
  if (s.includes("takeo") || s.includes("តាកែវ")) return "PROVINCE_TAKEO"
  if (s.includes("prey veng") || s.includes("ព្រៃវែង")) return "PROVINCE_PREY_VENG"
  if (s.includes("svay rieng") || s.includes("ស្វាយរៀង")) return "PROVINCE_SVAY_RIENG"
  if (s.includes("kampot") || s.includes("កំពត")) return "PROVINCE_KAMPOT"
  if (s.includes("kep") || s.includes("កែប")) return "PROVINCE_KEP"
  if (s.includes("sihanouk") || s.includes("ព្រះសីហនុ")) return "PROVINCE_PREAH_SIHANOUK"
  if (s.includes("koh kong") || s.includes("កោះកុង")) return "PROVINCE_KOH_KONG"
  if (s.includes("kratie") || s.includes("ក្រចេះ")) return "PROVINCE_KRATIE"
  if (s.includes("stung treng") || s.includes("ស្ទឹងត្រែង")) return "PROVINCE_STUNG_TRENG"
  if (s.includes("mondulkiri") || s.includes("មណ្ឌលគិរី")) return "PROVINCE_MONDULKIRI"
  if (s.includes("ratanakiri") || s.includes("រតនគិរី")) return "PROVINCE_RATANAKIRI"
  if (s.trim()) return "PROVINCE_OTHER"
  return null
}

export function inferProvinceFromCoords(lng: number, lat: number): Province {
  let best: Province = "PROVINCE_OTHER"
  let bestDist = 0.9
  for (const p of PROVINCE_CENTERS) {
    const d = Math.hypot(lat - p.lat, lng - p.lng)
    if (p.maxDist !== undefined && d > p.maxDist) continue
    if (d < bestDist) {
      bestDist = d
      best = p.code
    }
  }
  return best
}

function containsKhmer(s: string): boolean {
  return /[\u1780-\u17FF]/.test(s)
}

function mapTagsToCategory(tags: Record<string, string>): CheckpointCategory {
  if (tags.tourism === "camp_site") return "CHECKPOINT_CATEGORY_CAMPING"
  if (tags.highway === "trailhead") return "CHECKPOINT_CATEGORY_TRAILHEAD"
  if (tags.amenity === "hospital" || tags.amenity === "clinic" || tags.amenity === "pharmacy") {
    return "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL"
  }
  if (tags.amenity === "police") return "CHECKPOINT_CATEGORY_POLICE_TOURIST"
  if (tags.amenity === "fuel" || tags.amenity === "charging_station") {
    return "CHECKPOINT_CATEGORY_FUEL_CHARGING"
  }
  if (tags.amenity === "drinking_water" || tags.natural === "spring") {
    return "CHECKPOINT_CATEGORY_WATER_SOURCE"
  }
  if (tags.amenity === "cafe" || tags.amenity === "restaurant" || tags.tourism === "information") {
    return "CHECKPOINT_CATEGORY_REST_STOP"
  }
  return "CHECKPOINT_CATEGORY_ATTRACTION"
}

const OVERPASS_ENDPOINTS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass-api.de/api/interpreter",
]

const OVERPASS_COOLDOWN_MS = 5 * 60 * 1000
const overpassCooldownUntil = new Map<string, number>()
const lookupCache = new Map<string, NearbyPlaceInfo>()

function withTimeout(parentSignal: AbortSignal, ms: number): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController()
  const t = window.setTimeout(() => ctrl.abort(), ms)
  const onParentAbort = () => ctrl.abort()
  parentSignal.addEventListener("abort", onParentAbort, { once: true })
  return {
    signal: ctrl.signal,
    cleanup: () => {
      window.clearTimeout(t)
      parentSignal.removeEventListener("abort", onParentAbort)
    },
  }
}

async function fetchOverpassWithFallback(query: string, signal: AbortSignal): Promise<Response | null> {
  const now = Date.now()
  for (const url of OVERPASS_ENDPOINTS) {
    if ((overpassCooldownUntil.get(url) ?? 0) > now) {
      continue
    }
    const sub = withTimeout(signal, 1500)
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: sub.signal,
      })
      if (res.ok) return res
      overpassCooldownUntil.set(url, now + OVERPASS_COOLDOWN_MS)
    } catch (err) {
      if (signal.aborted) throw err
      overpassCooldownUntil.set(url, now + OVERPASS_COOLDOWN_MS)
    } finally {
      sub.cleanup()
    }
  }
  return null
}

export async function lookupNearbyPlace(pt: GeoPoint, signal?: AbortSignal): Promise<NearbyPlaceInfo> {
  const cacheKey = `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`
  const cached = lookupCache.get(cacheKey)
  if (cached) return cached

  const province = inferProvinceFromCoords(pt.lng, pt.lat)
  const polyInside = isPointInCambodia(pt.lng, pt.lat)
  const fallback: NearbyPlaceInfo = {
    nameEn: "",
    nameKm: "",
    category: "CHECKPOINT_CATEGORY_ATTRACTION",
    province,
    address: "",
    inCambodia: polyInside,
  }

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 2500)
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true })
  }

  try {
    const overpassQuery = `[out:json][timeout:4];(node(around:45,${pt.lat},${pt.lng})["name"];way(around:45,${pt.lat},${pt.lng})["name"];);out center 5;`
    const [ovRes, nomRes] = await Promise.allSettled([
      fetchOverpassWithFallback(overpassQuery, controller.signal),
      fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pt.lat}&lon=${pt.lng}&zoom=18&addressdetails=1`,
        { signal: controller.signal }
      ),
    ])

    let nameEn = ""
    let nameKm = ""
    let category: CheckpointCategory = "CHECKPOINT_CATEGORY_ATTRACTION"
    let address = ""

    if (ovRes.status === "fulfilled" && ovRes.value?.ok) {
      const ovJson = (await ovRes.value.json()) as {
        elements?: Array<{
          lat?: number
          lon?: number
          center?: { lat: number; lon: number }
          tags?: Record<string, string>
        }>
      }
      const bestEl = (ovJson.elements ?? [])
        .filter((el) => el.tags?.name)
        .sort((a, b) => {
          const aLat = a.lat ?? a.center?.lat ?? 0
          const aLon = a.lon ?? a.center?.lon ?? 0
          const bLat = b.lat ?? b.center?.lat ?? 0
          const bLon = b.lon ?? b.center?.lon ?? 0
          return Math.hypot(aLat - pt.lat, aLon - pt.lng) - Math.hypot(bLat - pt.lat, bLon - pt.lng)
        })[0]

      if (bestEl?.tags) {
        const raw = (bestEl.tags.name ?? "").trim()
        nameEn = (bestEl.tags["name:en"] ?? bestEl.tags.int_name ?? "").trim()
        nameKm = (bestEl.tags["name:km"] ?? "").trim()
        if (!nameKm && containsKhmer(raw)) nameKm = raw
        if (!nameEn) nameEn = raw
        category = mapTagsToCategory(bestEl.tags)
      }
    }

    let resolvedProvince = province
    let sangkat: string | undefined
    let district: string | undefined
    let inCambodia = polyInside
    let country: string | undefined

    if (nomRes.status === "fulfilled" && nomRes.value.ok) {
      const nomJson = (await nomRes.value.json()) as {
        name?: string
        display_name?: string
        address?: {
          suburb?: string
          quarter?: string
          village?: string
          neighbourhood?: string
          hamlet?: string
          town?: string
          city_district?: string
          district?: string
          county?: string
          municipality?: string
          city?: string
          state?: string
          province?: string
          country?: string
          country_code?: string
          "ISO3166-2-lvl4"?: string
        }
      }
      const addr = nomJson.address
      if (!nameEn && nomJson.name) {
        nameEn = nomJson.name.trim()
      }
      if (nomJson.display_name) {
        address = nomJson.display_name
      }
      if (addr?.country_code) {
        inCambodia = addr.country_code.toLowerCase() === "kh"
      }
      if (addr?.country) {
        country = addr.country
      }
      const stateText = addr?.state ?? addr?.province ?? ""
      sangkat =
        addr?.suburb ||
        addr?.quarter ||
        addr?.village ||
        addr?.neighbourhood ||
        addr?.hamlet ||
        undefined
      const rawDistrict =
        addr?.city_district ||
        addr?.district ||
        addr?.county ||
        addr?.municipality ||
        addr?.city ||
        addr?.town ||
        undefined
      if (rawDistrict && rawDistrict !== stateText) {
        district = rawDistrict
      }
      const iso = addr?.["ISO3166-2-lvl4"]?.toUpperCase()
      if (iso && ISO_TO_PROVINCE[iso]) {
        resolvedProvince = ISO_TO_PROVINCE[iso]
      } else {
        const stateName = stateText || addr?.city || ""
        const mapped = mapProvinceNameToEnum(stateName)
        if (mapped) {
          resolvedProvince = mapped
        }
      }
    }

    const result: NearbyPlaceInfo = {
      nameEn,
      nameKm,
      category,
      province: resolvedProvince,
      sangkat,
      district,
      address,
      inCambodia,
      country,
    }
    if (address || nameEn) {
      if (lookupCache.size > 200) lookupCache.clear()
      lookupCache.set(cacheKey, result)
    }
    return result
  } catch {
    return fallback
  } finally {
    window.clearTimeout(timer)
  }
}
