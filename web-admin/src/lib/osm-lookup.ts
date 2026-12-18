import type {
  CheckpointCategory,
  GeoPoint,
  Locale,
  Province,
} from "@/api/types"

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
  [102.75, 10.4],
  [102.9, 11.65],
  [102.75, 12.05],
  [102.34, 12.88],
  [102.54, 13.66],
  [102.89, 14.25],
  [104.2, 14.45],
  [105.21, 14.34],
  [105.85, 14.08],
  [106.7, 14.68],
  [107.55, 14.69],
  [107.63, 13.7],
  [107.58, 13.0],
  [107.52, 12.35],
  [106.9, 12.0],
  [106.45, 11.8],
  [105.9, 11.45],
  [106.22, 11.05],
  [106.1, 10.85],
  [105.2, 10.95],
  [104.45, 10.42],
  [104.35, 10.35],
  [103.5, 10.45],
]

/** Checks whether a [lng, lat] point lies within Cambodia's border polygon. */
export function isPointInCambodia(lng: number, lat: number): boolean {
  let inside = false
  for (
    let i = 0, j = CAMBODIA_BORDER_POLYGON.length - 1;
    i < CAMBODIA_BORDER_POLYGON.length;
    j = i++
  ) {
    const [xi, yi] = CAMBODIA_BORDER_POLYGON[i]
    const [xj, yj] = CAMBODIA_BORDER_POLYGON[j]
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const PROVINCE_CENTERS: Array<{
  code: Province
  lat: number
  lng: number
  maxDist?: number
}> = [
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
  { code: "PROVINCE_BATTAMBANG", lat: 12.82, lng: 102.92 }, // Ratanak Mondol / Samlout
  { code: "PROVINCE_BANTEAY_MEANCHEY", lat: 13.5859, lng: 102.9737 },
  { code: "PROVINCE_ODDAR_MEANCHEY", lat: 14.1818, lng: 103.5176 },
  { code: "PROVINCE_PAILIN", lat: 12.8489, lng: 102.6093, maxDist: 0.14 },
  { code: "PROVINCE_PREAH_VIHEAR", lat: 13.8073, lng: 104.9805 },
  { code: "PROVINCE_KAMPONG_THOM", lat: 12.7111, lng: 104.8887 },
  { code: "PROVINCE_PURSAT", lat: 12.5388, lng: 103.9192 },
  { code: "PROVINCE_KAMPONG_CHHNANG", lat: 12.25, lng: 104.6667 },
  { code: "PROVINCE_KAMPONG_CHAM", lat: 11.9934, lng: 105.4635 },
  { code: "PROVINCE_TBOUNG_KHMUM", lat: 11.8891, lng: 105.6596 },
  { code: "PROVINCE_KANDAL", lat: 11.4868, lng: 104.9436 },
  { code: "PROVINCE_TAKEO", lat: 10.9908, lng: 104.785 },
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
  if (s.includes("phnom penh") || s.includes("ភ្នំពេញ"))
    return "PROVINCE_PHNOM_PENH"
  if (s.includes("banteay meanchey") || s.includes("បន្ទាយមានជ័យ"))
    return "PROVINCE_BANTEAY_MEANCHEY"
  if (s.includes("oddar meanchey") || s.includes("ឧត្តរមានជ័យ"))
    return "PROVINCE_ODDAR_MEANCHEY"
  if (s.includes("siem reap") || s.includes("សៀមរាប"))
    return "PROVINCE_SIEM_REAP"
  if (s.includes("battambang") || s.includes("បាត់ដំបង"))
    return "PROVINCE_BATTAMBANG"
  if (s.includes("pailin") || s.includes("ប៉ៃលិន")) return "PROVINCE_PAILIN"
  if (s.includes("preah vihear") || s.includes("ព្រះវិហារ"))
    return "PROVINCE_PREAH_VIHEAR"
  if (s.includes("kampong thom") || s.includes("កំពង់ធំ"))
    return "PROVINCE_KAMPONG_THOM"
  if (s.includes("pursat") || s.includes("ពោធិ៍សាត់")) return "PROVINCE_PURSAT"
  if (s.includes("kampong chhnang") || s.includes("កំពង់ឆ្នាំង"))
    return "PROVINCE_KAMPONG_CHHNANG"
  if (s.includes("kampong speu") || s.includes("កំពង់ស្ពឺ"))
    return "PROVINCE_KAMPONG_SPEU"
  if (s.includes("kampong cham") || s.includes("កំពង់ចាម"))
    return "PROVINCE_KAMPONG_CHAM"
  if (s.includes("tboung khmum") || s.includes("ត្បូងឃ្មុំ"))
    return "PROVINCE_TBOUNG_KHMUM"
  if (s.includes("kandal") || s.includes("កណ្តាល")) return "PROVINCE_KANDAL"
  if (s.includes("takeo") || s.includes("តាកែវ")) return "PROVINCE_TAKEO"
  if (s.includes("prey veng") || s.includes("ព្រៃវែង"))
    return "PROVINCE_PREY_VENG"
  if (s.includes("svay rieng") || s.includes("ស្វាយរៀង"))
    return "PROVINCE_SVAY_RIENG"
  if (s.includes("kampot") || s.includes("កំពត")) return "PROVINCE_KAMPOT"
  if (s.includes("kep") || s.includes("កែប")) return "PROVINCE_KEP"
  if (s.includes("sihanouk") || s.includes("ព្រះសីហនុ"))
    return "PROVINCE_PREAH_SIHANOUK"
  if (s.includes("koh kong") || s.includes("កោះកុង")) return "PROVINCE_KOH_KONG"
  if (s.includes("kratie") || s.includes("ក្រចេះ")) return "PROVINCE_KRATIE"
  if (s.includes("stung treng") || s.includes("ស្ទឹងត្រែង"))
    return "PROVINCE_STUNG_TRENG"
  if (s.includes("mondulkiri") || s.includes("មណ្ឌលគិរី"))
    return "PROVINCE_MONDULKIRI"
  if (s.includes("ratanakiri") || s.includes("រតនគិរី"))
    return "PROVINCE_RATANAKIRI"
  if (s.trim()) return "PROVINCE_OTHER"
  return null
}

export function getProvinceCenter(
  province: Province
): { lng: number; lat: number; zoom: number } | null {
  const found = PROVINCE_CENTERS.find((p) => p.code === province)
  if (!found) return null
  return {
    lng: found.lng,
    lat: found.lat,
    zoom: province === "PROVINCE_PHNOM_PENH" ? 12 : 10.2,
  }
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

const lookupCache = new Map<string, NearbyPlaceInfo>()

export interface LookupNearbyPlaceOptions {
  /** Nominatim reverse-geocoding zoom (default 18 for POI-level lookup). */
  zoom?: number
  /** Preferred response language; also included in the cache key. */
  locale?: Locale
}

export async function lookupNearbyPlace(
  pt: GeoPoint,
  signal?: AbortSignal,
  options?: LookupNearbyPlaceOptions
): Promise<NearbyPlaceInfo> {
  const zoom = options?.zoom ?? 18
  const locale = options?.locale
  const cacheKey = `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}|z${zoom}|${locale ?? "default"}`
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
  const timer = window.setTimeout(() => controller.abort(), 3000)
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true })
  }

  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      lat: String(pt.lat),
      lon: String(pt.lng),
      zoom: String(zoom),
      addressdetails: "1",
      namedetails: "1",
    })
    const headers: HeadersInit | undefined = locale
      ? { "Accept-Language": locale === "km" ? "km,en" : "en,km" }
      : undefined
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
      { signal: controller.signal, headers }
    )

    let nameEn = ""
    let nameKm = ""
    const category: CheckpointCategory = "CHECKPOINT_CATEGORY_ATTRACTION"
    let address = ""
    let resolvedProvince = province
    let sangkat: string | undefined
    let district: string | undefined
    let inCambodia = polyInside
    let country: string | undefined

    if (nomRes.ok) {
      const nomJson = (await nomRes.json()) as {
        name?: string
        display_name?: string
        namedetails?: Record<string, string>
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
      const rawName = nomJson.name?.trim() ?? ""
      const detailEn = nomJson.namedetails?.["name:en"]?.trim() ?? ""
      const detailKm = nomJson.namedetails?.["name:km"]?.trim() ?? ""
      if (locale === "km") {
        nameEn = detailEn || (rawName && !detailKm ? rawName : "")
        nameKm = detailKm || rawName
      } else {
        nameEn = detailEn || rawName
        nameKm = detailKm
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
    if (address || nameEn || nameKm) {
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
