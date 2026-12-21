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

export const PROVINCES: { value: Province }[] = [
  { value: "PROVINCE_PHNOM_PENH" },
  { value: "PROVINCE_BANTEAY_MEANCHEY" },
  { value: "PROVINCE_BATTAMBANG" },
  { value: "PROVINCE_KAMPONG_CHAM" },
  { value: "PROVINCE_KAMPONG_CHHNANG" },
  { value: "PROVINCE_KAMPONG_SPEU" },
  { value: "PROVINCE_KAMPONG_THOM" },
  { value: "PROVINCE_KAMPOT" },
  { value: "PROVINCE_KANDAL" },
  { value: "PROVINCE_KEP" },
  { value: "PROVINCE_KOH_KONG" },
  { value: "PROVINCE_KRATIE" },
  { value: "PROVINCE_MONDULKIRI" },
  { value: "PROVINCE_ODDAR_MEANCHEY" },
  { value: "PROVINCE_PAILIN" },
  { value: "PROVINCE_PREAH_SIHANOUK" },
  { value: "PROVINCE_PREAH_VIHEAR" },
  { value: "PROVINCE_PREY_VENG" },
  { value: "PROVINCE_PURSAT" },
  { value: "PROVINCE_RATANAKIRI" },
  { value: "PROVINCE_SIEM_REAP" },
  { value: "PROVINCE_STUNG_TRENG" },
  { value: "PROVINCE_SVAY_RIENG" },
  { value: "PROVINCE_TAKEO" },
  { value: "PROVINCE_TBOUNG_KHMUM" },
  { value: "PROVINCE_OTHER" },
]

export const CATEGORIES: { value: CheckpointCategory }[] = [
  { value: "CHECKPOINT_CATEGORY_ATTRACTION" },
  { value: "CHECKPOINT_CATEGORY_TRAILHEAD" },
  { value: "CHECKPOINT_CATEGORY_REST_STOP" },
  { value: "CHECKPOINT_CATEGORY_CAMPING" },
  { value: "CHECKPOINT_CATEGORY_RANGER_STATION" },
  { value: "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL" },
  { value: "CHECKPOINT_CATEGORY_POLICE_TOURIST" },
  { value: "CHECKPOINT_CATEGORY_WATER_SOURCE" },
  { value: "CHECKPOINT_CATEGORY_FUEL_CHARGING" },
  { value: "CHECKPOINT_CATEGORY_HAZARD" },
  { value: "CHECKPOINT_CATEGORY_WATERFALL" },
  { value: "CHECKPOINT_CATEGORY_VIEWPOINT" },
  { value: "CHECKPOINT_CATEGORY_TEMPLE_PAGODA" },
  { value: "CHECKPOINT_CATEGORY_BEACH_ISLAND" },
  { value: "CHECKPOINT_CATEGORY_FOOD_CAFE" },
  { value: "CHECKPOINT_CATEGORY_LODGING" },
  { value: "CHECKPOINT_CATEGORY_REPAIR_GARAGE" },
  { value: "CHECKPOINT_CATEGORY_BORDER_GATE" },
  { value: "CHECKPOINT_CATEGORY_PHARMACY" },
  { value: "CHECKPOINT_CATEGORY_RESORT" },
  { value: "CHECKPOINT_CATEGORY_MARKET_MART" },
  { value: "CHECKPOINT_CATEGORY_ATM_BANK" },
  { value: "CHECKPOINT_CATEGORY_PARKING" },
  { value: "CHECKPOINT_CATEGORY_RESTROOM" },
  { value: "CHECKPOINT_CATEGORY_BOAT_PIER" },
  { value: "CHECKPOINT_CATEGORY_BUS_TRANSPORT" },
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
