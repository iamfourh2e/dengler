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
  | "PROVINCE_KAMPOT"
  | "PROVINCE_MONDULKIRI"
  | "PROVINCE_SIEM_REAP"
  | "PROVINCE_KOH_KONG"
  | "PROVINCE_PREAH_SIHANOUK"
  | "PROVINCE_KEP"
  | "PROVINCE_RATANAKIRI"
  | "PROVINCE_KAMPONG_SPEU"
  | "PROVINCE_PHNOM_PENH"
  | "PROVINCE_BATTAMBANG"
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

export type SafetyLevel =
  | "SAFETY_LEVEL_SAFE"
  | "SAFETY_LEVEL_CAUTION"
  | "SAFETY_LEVEL_RESTRICTED"

export type ReviewState =
  | "REVIEW_STATE_ACTIVE"
  | "REVIEW_STATE_EXPIRED_PENDING_REVIEW"

export type SignalStrength =
  | "SIGNAL_STRENGTH_NONE"
  | "SIGNAL_STRENGTH_WEAK"
  | "SIGNAL_STRENGTH_GOOD"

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
  | "USER_ROLE_USER"
  | "USER_ROLE_APPROVER"
  | "USER_ROLE_ADMIN"

export type TrustLevel =
  | "TRUST_LEVEL_COMMUNITY_REPORTED"
  | "TRUST_LEVEL_VERIFIED"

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

export const PROVINCES: { value: Province; label: string; km: string }[] = [
  { value: "PROVINCE_KAMPOT", label: "Kampot", km: "កំពត" },
  { value: "PROVINCE_MONDULKIRI", label: "Mondulkiri", km: "មណ្ឌលគិរី" },
  { value: "PROVINCE_SIEM_REAP", label: "Siem Reap", km: "សៀមរាប" },
  { value: "PROVINCE_KOH_KONG", label: "Koh Kong / Cardamom", km: "កោះកុង" },
  { value: "PROVINCE_PREAH_SIHANOUK", label: "Preah Sihanouk / Koh Rong", km: "ព្រះសីហនុ" },
  { value: "PROVINCE_KEP", label: "Kep", km: "កែប" },
  { value: "PROVINCE_RATANAKIRI", label: "Ratanakiri", km: "រតនគិរី" },
  { value: "PROVINCE_KAMPONG_SPEU", label: "Kampong Speu", km: "កំពង់ស្ពឺ" },
  { value: "PROVINCE_PHNOM_PENH", label: "Phnom Penh", km: "ភ្នំពេញ" },
  { value: "PROVINCE_BATTAMBANG", label: "Battambang", km: "បាត់ដំបង" },
  { value: "PROVINCE_OTHER", label: "Other", km: "ផ្សេងៗ" },
]

export const CATEGORIES: { value: CheckpointCategory; label: string }[] = [
  { value: "CHECKPOINT_CATEGORY_ATTRACTION", label: "Attraction" },
  { value: "CHECKPOINT_CATEGORY_TRAILHEAD", label: "Trailhead" },
  { value: "CHECKPOINT_CATEGORY_REST_STOP", label: "Rest Stop" },
  { value: "CHECKPOINT_CATEGORY_CAMPING", label: "Camping" },
  { value: "CHECKPOINT_CATEGORY_RANGER_STATION", label: "Ranger Station" },
  { value: "CHECKPOINT_CATEGORY_EMERGENCY_MEDICAL", label: "Emergency Medical" },
  { value: "CHECKPOINT_CATEGORY_POLICE_TOURIST", label: "Tourist Police" },
  { value: "CHECKPOINT_CATEGORY_WATER_SOURCE", label: "Water Source" },
  { value: "CHECKPOINT_CATEGORY_FUEL_CHARGING", label: "Fuel / Charging" },
  { value: "CHECKPOINT_CATEGORY_HAZARD", label: "Hazard" },
]

export function localize(text: LocalizedText | undefined, locale: Locale): string {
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
