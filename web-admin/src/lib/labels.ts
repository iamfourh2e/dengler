import type {
  AccessType,
  EmergencyContactType,
  Facility,
  Locale,
  SafetyLevel,
  SignalStrength,
  SubmissionStatus,
  SubmissionType,
  UserRole,
} from "@/api/types"
import { t, type TranslationKey } from "@/lib/i18n"

export function categoryLabel(
  category: string | undefined,
  locale: Locale
): string {
  if (!category) return t(locale, "enumUnknown")
  return t(locale, `cat_${category}` as TranslationKey)
}

export function provinceLabel(
  province: string | undefined,
  locale: Locale
): string {
  if (!province) return t(locale, "enumUnknown")
  return t(locale, `prov_${province}` as TranslationKey)
}

const ENUM_KEYS: Record<string, TranslationKey> = {
  SAFETY_LEVEL_SAFE: "enum_SAFETY_LEVEL_SAFE",
  SAFETY_LEVEL_CAUTION: "enum_SAFETY_LEVEL_CAUTION",
  SAFETY_LEVEL_RESTRICTED: "enum_SAFETY_LEVEL_RESTRICTED",
  REVIEW_STATE_ACTIVE: "enum_REVIEW_STATE_ACTIVE",
  REVIEW_STATE_EXPIRED_PENDING_REVIEW:
    "enum_REVIEW_STATE_EXPIRED_PENDING_REVIEW",
  TRUST_LEVEL_COMMUNITY_REPORTED: "enum_TRUST_LEVEL_COMMUNITY_REPORTED",
  TRUST_LEVEL_VERIFIED: "enum_TRUST_LEVEL_VERIFIED",
  ACCESS_TYPE_CAR: "enum_ACCESS_TYPE_CAR",
  ACCESS_TYPE_MOTORBIKE: "enum_ACCESS_TYPE_MOTORBIKE",
  ACCESS_TYPE_FOUR_BY_FOUR: "enum_ACCESS_TYPE_FOUR_BY_FOUR",
  ACCESS_TYPE_HIKE_ONLY: "enum_ACCESS_TYPE_HIKE_ONLY",
  ACCESS_TYPE_BOAT: "enum_ACCESS_TYPE_BOAT",
  FACILITY_PARKING: "enum_FACILITY_PARKING",
  FACILITY_RESTROOM: "enum_FACILITY_RESTROOM",
  FACILITY_DRINKING_WATER: "enum_FACILITY_DRINKING_WATER",
  FACILITY_FOOD_STALL: "enum_FACILITY_FOOD_STALL",
  FACILITY_CAMPING_ALLOWED: "enum_FACILITY_CAMPING_ALLOWED",
  FACILITY_GUIDE_REQUIRED: "enum_FACILITY_GUIDE_REQUIRED",
  SIGNAL_STRENGTH_GOOD: "enum_SIGNAL_STRENGTH_GOOD",
  SIGNAL_STRENGTH_WEAK: "enum_SIGNAL_STRENGTH_WEAK",
  SIGNAL_STRENGTH_NONE: "enum_SIGNAL_STRENGTH_NONE",
  EMERGENCY_CONTACT_TYPE_RANGER: "enum_EMERGENCY_CONTACT_TYPE_RANGER",
  EMERGENCY_CONTACT_TYPE_POLICE_TOURIST:
    "enum_EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
  EMERGENCY_CONTACT_TYPE_MEDICAL: "enum_EMERGENCY_CONTACT_TYPE_MEDICAL",
  EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY:
    "enum_EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
  SUBMISSION_TYPE_NEW_CHECKPOINT: "enum_SUBMISSION_TYPE_NEW_CHECKPOINT",
  SUBMISSION_TYPE_UPDATE_CHECKPOINT: "enum_SUBMISSION_TYPE_UPDATE_CHECKPOINT",
  SUBMISSION_TYPE_NEW_SAFETY_ZONE: "enum_SUBMISSION_TYPE_NEW_SAFETY_ZONE",
  SUBMISSION_STATUS_PENDING: "enum_SUBMISSION_STATUS_PENDING",
  SUBMISSION_STATUS_APPROVED: "enum_SUBMISSION_STATUS_APPROVED",
  SUBMISSION_STATUS_REJECTED: "enum_SUBMISSION_STATUS_REJECTED",
  USER_ROLE_USER: "enum_USER_ROLE_USER",
  USER_ROLE_APPROVER: "enum_USER_ROLE_APPROVER",
  USER_ROLE_ADMIN: "enum_USER_ROLE_ADMIN",
}

function humanizeEnum(raw: string): string {
  return raw
    .replace(
      /^(PROVINCE_|CHECKPOINT_CATEGORY_|SAFETY_LEVEL_|REVIEW_STATE_|ACCESS_TYPE_|FACILITY_|SIGNAL_STRENGTH_|EMERGENCY_CONTACT_TYPE_|SUBMISSION_TYPE_|SUBMISSION_STATUS_|USER_ROLE_|TRUST_LEVEL_)/,
      ""
    )
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function enumLabel(raw: string | undefined, locale: Locale): string {
  if (!raw) return t(locale, "enumUnknown")
  if (raw.startsWith("PROVINCE_")) return provinceLabel(raw, locale)
  if (raw.startsWith("CHECKPOINT_CATEGORY_")) return categoryLabel(raw, locale)
  const key = ENUM_KEYS[raw]
  if (key) return t(locale, key)
  return humanizeEnum(raw) || t(locale, "enumUnknown")
}

export const SAFETY_LEVEL_OPTIONS: {
  value: SafetyLevel
  key: TranslationKey
}[] = [
  { value: "SAFETY_LEVEL_SAFE", key: "enum_SAFETY_LEVEL_SAFE" },
  { value: "SAFETY_LEVEL_CAUTION", key: "enum_SAFETY_LEVEL_CAUTION" },
  { value: "SAFETY_LEVEL_RESTRICTED", key: "enum_SAFETY_LEVEL_RESTRICTED" },
]

export const SIGNAL_STRENGTH_OPTIONS: {
  value: SignalStrength
  key: TranslationKey
}[] = [
  { value: "SIGNAL_STRENGTH_GOOD", key: "enum_SIGNAL_STRENGTH_GOOD" },
  { value: "SIGNAL_STRENGTH_WEAK", key: "enum_SIGNAL_STRENGTH_WEAK" },
  { value: "SIGNAL_STRENGTH_NONE", key: "enum_SIGNAL_STRENGTH_NONE" },
]

export const ACCESS_TYPE_OPTIONS: {
  value: AccessType
  key: TranslationKey
}[] = [
  { value: "ACCESS_TYPE_CAR", key: "enum_ACCESS_TYPE_CAR" },
  { value: "ACCESS_TYPE_MOTORBIKE", key: "enum_ACCESS_TYPE_MOTORBIKE" },
  { value: "ACCESS_TYPE_FOUR_BY_FOUR", key: "enum_ACCESS_TYPE_FOUR_BY_FOUR" },
  { value: "ACCESS_TYPE_HIKE_ONLY", key: "enum_ACCESS_TYPE_HIKE_ONLY" },
  { value: "ACCESS_TYPE_BOAT", key: "enum_ACCESS_TYPE_BOAT" },
]

export const FACILITY_OPTIONS: {
  value: Facility
  key: TranslationKey
}[] = [
  { value: "FACILITY_PARKING", key: "enum_FACILITY_PARKING" },
  { value: "FACILITY_RESTROOM", key: "enum_FACILITY_RESTROOM" },
  { value: "FACILITY_DRINKING_WATER", key: "enum_FACILITY_DRINKING_WATER" },
  { value: "FACILITY_FOOD_STALL", key: "enum_FACILITY_FOOD_STALL" },
  { value: "FACILITY_CAMPING_ALLOWED", key: "enum_FACILITY_CAMPING_ALLOWED" },
  { value: "FACILITY_GUIDE_REQUIRED", key: "enum_FACILITY_GUIDE_REQUIRED" },
]

export const EMERGENCY_CONTACT_TYPE_OPTIONS: {
  value: EmergencyContactType
  key: TranslationKey
}[] = [
  {
    value: "EMERGENCY_CONTACT_TYPE_RANGER",
    key: "enum_EMERGENCY_CONTACT_TYPE_RANGER",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
    key: "enum_EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_MEDICAL",
    key: "enum_EMERGENCY_CONTACT_TYPE_MEDICAL",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
    key: "enum_EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
  },
]

export const SUBMISSION_TYPE_OPTIONS: {
  value: SubmissionType
  key: TranslationKey
}[] = [
  {
    value: "SUBMISSION_TYPE_NEW_CHECKPOINT",
    key: "enum_SUBMISSION_TYPE_NEW_CHECKPOINT",
  },
  {
    value: "SUBMISSION_TYPE_UPDATE_CHECKPOINT",
    key: "enum_SUBMISSION_TYPE_UPDATE_CHECKPOINT",
  },
  {
    value: "SUBMISSION_TYPE_NEW_SAFETY_ZONE",
    key: "enum_SUBMISSION_TYPE_NEW_SAFETY_ZONE",
  },
]

export const SUBMISSION_STATUS_OPTIONS: {
  value: SubmissionStatus
  key: TranslationKey
}[] = [
  {
    value: "SUBMISSION_STATUS_PENDING",
    key: "enum_SUBMISSION_STATUS_PENDING",
  },
  {
    value: "SUBMISSION_STATUS_APPROVED",
    key: "enum_SUBMISSION_STATUS_APPROVED",
  },
  {
    value: "SUBMISSION_STATUS_REJECTED",
    key: "enum_SUBMISSION_STATUS_REJECTED",
  },
]

export const USER_ROLE_OPTIONS: { value: UserRole; key: TranslationKey }[] = [
  { value: "USER_ROLE_USER", key: "enum_USER_ROLE_USER" },
  { value: "USER_ROLE_APPROVER", key: "enum_USER_ROLE_APPROVER" },
  { value: "USER_ROLE_ADMIN", key: "enum_USER_ROLE_ADMIN" },
]
