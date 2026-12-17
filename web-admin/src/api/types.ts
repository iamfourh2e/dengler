export type Locale = "en" | "km"

export interface LocalizedText {
  en: string
  km?: string
}

export interface GeoPoint {
  lng: number
  lat: number
}

export type Province =
  | "PROVINCE_PHNOM_PENH"
  | "PROVINCE_BANTEAY_MEANCHEY"
  | "PROVINCE_BATTAMBANG"
  | "PROVINCE_KAMPONG_CHAM"
  | "PROVINCE_KAMPONG_CHHNANG"
  | "PROVINCE_KAMPONG_SPEU"
  | "PROVINCE_KAMPONG_THOM"
  | "PROVINCE_KAMPOT"
  | "PROVINCE_KANDAL"
  | "PROVINCE_KEP"
  | "PROVINCE_KOH_KONG"
  | "PROVINCE_KRATIE"
  | "PROVINCE_MONDULKIRI"
  | "PROVINCE_ODDAR_MEANCHEY"
  | "PROVINCE_PAILIN"
  | "PROVINCE_PREAH_SIHANOUK"
  | "PROVINCE_PREAH_VIHEAR"
  | "PROVINCE_PREY_VENG"
  | "PROVINCE_PURSAT"
  | "PROVINCE_RATANAKIRI"
  | "PROVINCE_SIEM_REAP"
  | "PROVINCE_STUNG_TRENG"
  | "PROVINCE_SVAY_RIENG"
  | "PROVINCE_TAKEO"
  | "PROVINCE_TBOUNG_KHMUM"
  | "PROVINCE_OTHER"

export type CheckpointCategory =
  | "CHECKPOINT_CATEGORY_ATTRACTION"
  | "CHECKPOINT_CATEGORY_TRAILHEAD"
  | "CHECKPOINT_CATEGORY_REST_STOP"
  | "CHECKPOINT_CATEGORY_CAMPING"
  | "CHECKPOINT_CATEGORY_RANGER_STATION"
  | "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL"
  | "CHECKPOINT_CATEGORY_POLICE_TOURIST"
  | "CHECKPOINT_CATEGORY_WATER_SOURCE"
  | "CHECKPOINT_CATEGORY_FUEL_CHARGING"
  | "CHECKPOINT_CATEGORY_HAZARD"
  | "CHECKPOINT_CATEGORY_WATERFALL"
  | "CHECKPOINT_CATEGORY_VIEWPOINT"
  | "CHECKPOINT_CATEGORY_TEMPLE_PAGODA"
  | "CHECKPOINT_CATEGORY_BEACH_ISLAND"
  | "CHECKPOINT_CATEGORY_FOOD_CAFE"
  | "CHECKPOINT_CATEGORY_LODGING"
  | "CHECKPOINT_CATEGORY_REPAIR_GARAGE"
  | "CHECKPOINT_CATEGORY_BORDER_GATE"
  | "CHECKPOINT_CATEGORY_PHARMACY"
  | "CHECKPOINT_CATEGORY_RESORT"
  | "CHECKPOINT_CATEGORY_MARKET_MART"
  | "CHECKPOINT_CATEGORY_ATM_BANK"
  | "CHECKPOINT_CATEGORY_PARKING"
  | "CHECKPOINT_CATEGORY_RESTROOM"
  | "CHECKPOINT_CATEGORY_BOAT_PIER"
  | "CHECKPOINT_CATEGORY_BUS_TRANSPORT"

export type SafetyLevel =
  "SAFETY_LEVEL_SAFE" | "SAFETY_LEVEL_CAUTION" | "SAFETY_LEVEL_RESTRICTED"

export type ReviewState =
  "REVIEW_STATE_ACTIVE" | "REVIEW_STATE_EXPIRED_PENDING_REVIEW"

export type SignalStrength =
  "SIGNAL_STRENGTH_NONE" | "SIGNAL_STRENGTH_WEAK" | "SIGNAL_STRENGTH_GOOD"

export type AccessType =
  | "ACCESS_TYPE_CAR"
  | "ACCESS_TYPE_MOTORBIKE"
  | "ACCESS_TYPE_FOUR_BY_FOUR"
  | "ACCESS_TYPE_HIKE_ONLY"
  | "ACCESS_TYPE_BOAT"

export type Facility =
  | "FACILITY_PARKING"
  | "FACILITY_RESTROOM"
  | "FACILITY_DRINKING_WATER"
  | "FACILITY_FOOD_STALL"
  | "FACILITY_CAMPING_ALLOWED"
  | "FACILITY_GUIDE_REQUIRED"

export type EmergencyContactType =
  | "EMERGENCY_CONTACT_TYPE_RANGER"
  | "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST"
  | "EMERGENCY_CONTACT_TYPE_MEDICAL"
  | "EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY"

export type SubmissionType =
  | "SUBMISSION_TYPE_NEW_CHECKPOINT"
  | "SUBMISSION_TYPE_UPDATE_CHECKPOINT"
  | "SUBMISSION_TYPE_NEW_SAFETY_ZONE"

export type SubmissionStatus =
  | "SUBMISSION_STATUS_PENDING"
  | "SUBMISSION_STATUS_APPROVED"
  | "SUBMISSION_STATUS_REJECTED"

export type UserRole =
  "USER_ROLE_USER" | "USER_ROLE_APPROVER" | "USER_ROLE_ADMIN"

export type TrustLevel =
  "TRUST_LEVEL_COMMUNITY_REPORTED" | "TRUST_LEVEL_VERIFIED"

export interface EntryFee {
  local_khr?: number
  foreigner_usd?: number
  note?: LocalizedText
}

export interface SignalCoverage {
  smart?: SignalStrength
  cellcard?: SignalStrength
  metfone?: SignalStrength
}

export interface EmergencyContact {
  label: LocalizedText
  phone: string
  type: EmergencyContactType
}

export interface Photo {
  url: string
  caption?: LocalizedText
}

export interface CheckpointSafety {
  status: SafetyLevel
  summary?: LocalizedText
  last_verified_at?: string
  verified_by?: string
  is_stale?: boolean
  trust_level?: TrustLevel
  confirm_count?: number
}

export interface Checkpoint {
  id: string
  slug: string
  name: LocalizedText
  notes?: LocalizedText
  province: Province
  category: CheckpointCategory
  location: GeoPoint
  safety: CheckpointSafety
  access_types?: AccessType[]
  facilities?: Facility[]
  entry_fee?: EntryFee
  signal_coverage?: SignalCoverage
  emergency_contacts?: EmergencyContact[]
  photos?: Photo[]
  is_published?: boolean
  created_at?: string
  updated_at?: string
  /** Client-side only: true for checkpoints stored locally on this device. */
  is_user_checkpoint?: boolean
  /** Client-side only: sync state of a local personal checkpoint. */
  user_sync_state?: UserCheckpointSyncState
}

/** Wire shape of a personal checkpoint returned by /v1/me/checkpoints* (protojson, snake_case). */
export interface RemoteUserCheckpoint {
  id?: string
  client_id: string
  name: LocalizedText
  notes?: LocalizedText
  province: Province
  category: CheckpointCategory
  location: GeoPoint
  safety_level: SafetyLevel
  safety_summary?: LocalizedText
  access_types?: AccessType[]
  facilities?: Facility[]
  signal_coverage?: SignalCoverage
  emergency_contacts?: EmergencyContact[]
  photos?: Photo[]
  created_at?: string
  updated_at?: string
  deleted_at?: string | null
}

export type UserCheckpointSyncState =
  "local" | "pending_upsert" | "pending_delete" | "synced"

export interface UserCheckpointPhoto {
  id: string
  /** Local compressed data URL (authoritative offline copy). */
  data_url?: string
  /** Server URL after upload/sync. */
  url?: string
}

export interface UserCheckpoint {
  /** Client UUID, e.g. `uc_<uuid>`. */
  id: string
  /** Server document id once synced. */
  server_id?: string
  /** Stable idempotency key for sync (= id). */
  client_id: string
  /** `device:<deviceId>` or `user:<userId>`. */
  owner_key: string
  name: LocalizedText
  notes?: LocalizedText
  province: Province
  category: CheckpointCategory
  location: GeoPoint
  safety_level: SafetyLevel
  safety_summary?: LocalizedText
  access_types?: AccessType[]
  facilities?: Facility[]
  signal_coverage?: SignalCoverage
  emergency_contacts?: EmergencyContact[]
  photos?: UserCheckpointPhoto[]
  created_at: string
  updated_at: string
  sync_state: UserCheckpointSyncState
  deleted_at?: string | null
  submitted_submission_id?: string
}

export interface SafetyZone {
  id: string
  name: LocalizedText
  province: Province
  level: SafetyLevel
  reason?: LocalizedText
  geometry_type?: string
  center: GeoPoint
  radius_m: number
  valid_from?: string
  valid_until?: string
  last_verified_at?: string
  verified_by?: string
  is_active?: boolean
  review_state?: ReviewState
  is_stale?: boolean
  created_at?: string
  updated_at?: string
}

export interface MapBundle {
  checkpoints: Checkpoint[]
  safety_zones: SafetyZone[]
  synced_at: string
  etag?: string
  is_demo?: boolean
  is_offline_cache?: boolean
}

export interface SubmissionPayload {
  name?: LocalizedText
  notes?: LocalizedText
  category?: CheckpointCategory
  location?: GeoPoint
  radius_m?: number
  safety_level?: SafetyLevel
  safety_summary?: LocalizedText
  access_types?: AccessType[]
  facilities?: Facility[]
  signal_coverage?: SignalCoverage
  emergency_contacts?: EmergencyContact[]
  photos?: Photo[]
}

export interface SubmitterInfo {
  user_id?: string
  name?: string
  contact?: string
  note?: string
}

export interface Submission {
  id: string
  type: SubmissionType
  status: SubmissionStatus
  target_id?: string
  province: Province
  payload: SubmissionPayload
  submitter?: SubmitterInfo
  reviewed_by?: string
  reviewed_at?: string
  review_note?: string
  resulting_entity_id?: string
  created_at?: string
  updated_at?: string
}

export interface UserProfile {
  id: string
  email: string
  display_name: string
  avatar_url?: string
  role: UserRole
  is_active: boolean
  created_at?: string
}

export interface CheckpointComment {
  id: string
  checkpoint_id: string
  parent_id?: string
  user_id: string
  user_name: string
  user_avatar?: string
  content: string
  link_url?: string
  media_urls?: string[]
  created_at: string
  updated_at?: string
}

export const PROVINCES: { value: Province; label: string; km: string }[] = [
  { value: "PROVINCE_PHNOM_PENH", label: "Phnom Penh", km: "ភ្នំពេញ" },
  {
    value: "PROVINCE_BANTEAY_MEANCHEY",
    label: "Banteay Meanchey",
    km: "បន្ទាយមានជ័យ",
  },
  { value: "PROVINCE_BATTAMBANG", label: "Battambang", km: "បាត់ដំបង" },
  { value: "PROVINCE_KAMPONG_CHAM", label: "Kampong Cham", km: "កំពង់ចាម" },
  {
    value: "PROVINCE_KAMPONG_CHHNANG",
    label: "Kampong Chhnang",
    km: "កំពង់ឆ្នាំង",
  },
  { value: "PROVINCE_KAMPONG_SPEU", label: "Kampong Speu", km: "កំពង់ស្ពឺ" },
  { value: "PROVINCE_KAMPONG_THOM", label: "Kampong Thom", km: "កំពង់ធំ" },
  { value: "PROVINCE_KAMPOT", label: "Kampot", km: "កំពត" },
  { value: "PROVINCE_KANDAL", label: "Kandal", km: "កណ្តាល" },
  { value: "PROVINCE_KEP", label: "Kep", km: "កែប" },
  { value: "PROVINCE_KOH_KONG", label: "Koh Kong / Cardamom", km: "កោះកុង" },
  { value: "PROVINCE_KRATIE", label: "Kratie", km: "ក្រចេះ" },
  { value: "PROVINCE_MONDULKIRI", label: "Mondulkiri", km: "មណ្ឌលគិរី" },
  {
    value: "PROVINCE_ODDAR_MEANCHEY",
    label: "Oddar Meanchey",
    km: "ឧត្តរមានជ័យ",
  },
  { value: "PROVINCE_PAILIN", label: "Pailin", km: "ប៉ៃលិន" },
  {
    value: "PROVINCE_PREAH_SIHANOUK",
    label: "Preah Sihanouk / Koh Rong",
    km: "ព្រះសីហនុ",
  },
  { value: "PROVINCE_PREAH_VIHEAR", label: "Preah Vihear", km: "ព្រះវិហារ" },
  { value: "PROVINCE_PREY_VENG", label: "Prey Veng", km: "ព្រៃវែង" },
  { value: "PROVINCE_PURSAT", label: "Pursat", km: "ពោធិ៍សាត់" },
  { value: "PROVINCE_RATANAKIRI", label: "Ratanakiri", km: "រតនគិរី" },
  { value: "PROVINCE_SIEM_REAP", label: "Siem Reap", km: "សៀមរាប" },
  { value: "PROVINCE_STUNG_TRENG", label: "Stung Treng", km: "ស្ទឹងត្រែង" },
  { value: "PROVINCE_SVAY_RIENG", label: "Svay Rieng", km: "ស្វាយរៀង" },
  { value: "PROVINCE_TAKEO", label: "Takeo", km: "តាកែវ" },
  { value: "PROVINCE_TBOUNG_KHMUM", label: "Tboung Khmum", km: "ត្បូងឃ្មុំ" },
  { value: "PROVINCE_OTHER", label: "Other", km: "ផ្សេងៗ" },
]

export const CATEGORIES: {
  value: CheckpointCategory
  label: string
  km: string
}[] = [
  {
    value: "CHECKPOINT_CATEGORY_ATTRACTION",
    label: "Attraction",
    km: "តំបន់ទេសចរណ៍",
  },
  {
    value: "CHECKPOINT_CATEGORY_TRAILHEAD",
    label: "Trailhead",
    km: "ច្រកចូលផ្លូវដើរព្រៃ",
  },
  {
    value: "CHECKPOINT_CATEGORY_REST_STOP",
    label: "Rest Stop",
    km: "កន្លែងឈប់សម្រាក",
  },
  { value: "CHECKPOINT_CATEGORY_CAMPING", label: "Camping", km: "កន្លែងបោះតង់" },
  {
    value: "CHECKPOINT_CATEGORY_RANGER_STATION",
    label: "Ranger Station",
    km: "ស្ថានីយ៍ឧទ្យានុរក្ស",
  },
  {
    value: "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL",
    label: "Emergency Medical",
    km: "សង្គ្រោះបន្ទាន់វេជ្ជសាស្ត្រ",
  },
  {
    value: "CHECKPOINT_CATEGORY_POLICE_TOURIST",
    label: "Tourist Police",
    km: "នគរបាលទេសចរណ៍",
  },
  {
    value: "CHECKPOINT_CATEGORY_WATER_SOURCE",
    label: "Water Source",
    km: "ប្រភពទឹក",
  },
  {
    value: "CHECKPOINT_CATEGORY_FUEL_CHARGING",
    label: "Fuel / Charging",
    km: "សាំង / សាកថ្ម",
  },
  { value: "CHECKPOINT_CATEGORY_HAZARD", label: "Hazard", km: "តំបន់គ្រោះថ្នាក់" },
  { value: "CHECKPOINT_CATEGORY_WATERFALL", label: "Waterfall", km: "ទឹកជ្រោះ" },
  {
    value: "CHECKPOINT_CATEGORY_VIEWPOINT",
    label: "Viewpoint",
    km: "កន្លែងទស្សនាទេសភាព",
  },
  {
    value: "CHECKPOINT_CATEGORY_TEMPLE_PAGODA",
    label: "Temple / Pagoda",
    km: "ប្រាសាទ / វត្តអារាម",
  },
  {
    value: "CHECKPOINT_CATEGORY_BEACH_ISLAND",
    label: "Beach / Island",
    km: "ឆ្នេរ / កោះ",
  },
  {
    value: "CHECKPOINT_CATEGORY_FOOD_CAFE",
    label: "Food / Cafe",
    km: "អាហារដ្ឋាន / កាហ្វេ",
  },
  {
    value: "CHECKPOINT_CATEGORY_LODGING",
    label: "Homestay / Hotel",
    km: "ផ្ទះសំណាក់ / សណ្ឋាគារ",
  },
  {
    value: "CHECKPOINT_CATEGORY_REPAIR_GARAGE",
    label: "Mechanic / Garage",
    km: "ជាងជួសជុលយានយន្ត",
  },
  {
    value: "CHECKPOINT_CATEGORY_BORDER_GATE",
    label: "Border / Checkpoint",
    km: "ច្រកព្រំដែន / ប៉ុស្តិ៍ត្រួតពិនិត្យ",
  },
  {
    value: "CHECKPOINT_CATEGORY_PHARMACY",
    label: "Pharmacy",
    km: "ឱសថស្ថាន / លក់ថ្នាំពេទ្យ",
  },
  { value: "CHECKPOINT_CATEGORY_RESORT", label: "Resort", km: "រីស័ត" },
  {
    value: "CHECKPOINT_CATEGORY_MARKET_MART",
    label: "Market / Mini-Mart",
    km: "ផ្សារ / ម៉ាត",
  },
  {
    value: "CHECKPOINT_CATEGORY_ATM_BANK",
    label: "ATM / Bank",
    km: "ធនាគារ / ទូ ATM",
  },
  { value: "CHECKPOINT_CATEGORY_PARKING", label: "Parking", km: "ចំណតយានយន្ត" },
  {
    value: "CHECKPOINT_CATEGORY_RESTROOM",
    label: "Public Restroom",
    km: "បន្ទប់ទឹកសាធារណៈ",
  },
  {
    value: "CHECKPOINT_CATEGORY_BOAT_PIER",
    label: "Boat / Pier",
    km: "កំពង់ទូក / កំពង់ផែ",
  },
  {
    value: "CHECKPOINT_CATEGORY_BUS_TRANSPORT",
    label: "Bus / Transport",
    km: "ចំណតរថយន្តក្រុង",
  },
]

export function localize(
  text: LocalizedText | undefined,
  locale: Locale
): string {
  if (!text) return ""
  if (locale === "km" && text.km && text.km.trim().length > 0) {
    return text.km
  }
  return text.en
}

export function formatEnumLabel(raw: string | undefined): string {
  if (!raw) return "Unknown"
  return raw
    .replace(
      /^(PROVINCE_|CHECKPOINT_CATEGORY_|SAFETY_LEVEL_|REVIEW_STATE_|ACCESS_TYPE_|FACILITY_|SIGNAL_STRENGTH_|EMERGENCY_CONTACT_TYPE_|SUBMISSION_TYPE_|SUBMISSION_STATUS_|USER_ROLE_)/,
      ""
    )
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export type PopularFeedTab = "trending" | "nearby" | "province"

export interface PopularFeedStats {
  view_count: number
  like_count: number
  nav_start_count: number
  confirm_count: number
  is_liked: boolean
  average_rating?: number
  rating_count?: number
  popularity_score: number
  distance_m?: number
}

export interface CheckpointRatingSummary {
  average_rating: number
  rating_count: number
  user_rating: number
  user_confirmed?: boolean
}

export interface PopularFeedItem {
  checkpoint: Checkpoint
  stats: PopularFeedStats
}

export interface PopularFeedResponse {
  items: PopularFeedItem[]
  next_cursor: string
  has_more: boolean
  total: number
}
