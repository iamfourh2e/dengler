import {
  CATEGORIES,
  PROVINCES,
  type AccessType,
  type Checkpoint,
  type CheckpointCategory,
  type EmergencyContact,
  type Facility,
  type GeoPoint,
  type LocalizedText,
  type Province,
  type SafetyLevel,
  type SignalCoverage,
  type UserCheckpoint,
  type UserCheckpointPhoto,
  type UserCheckpointSyncState,
} from "@/api/types"
import { isPointInCambodia } from "@/lib/osm-lookup"

export const USER_CHECKPOINT_ID_PREFIX = "user:"
export const USER_CHECKPOINT_MAX_PER_OWNER = 500
export const USER_CHECKPOINT_MAX_PHOTOS = 3
/** ~1.5 MB decoded per photo. */
export const USER_CHECKPOINT_MAX_PHOTO_BYTES = 1_500_000
/** ~4 MB decoded per checkpoint. */
export const USER_CHECKPOINT_MAX_PHOTOS_TOTAL_BYTES = 4_000_000

const DEVICE_ID_KEY = "dengler_device_id"

export const DEFAULT_SIGNAL_COVERAGE: SignalCoverage = {
  smart: "SIGNAL_STRENGTH_GOOD",
  cellcard: "SIGNAL_STRENGTH_WEAK",
  metfone: "SIGNAL_STRENGTH_GOOD",
}

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server-device"
  try {
    let deviceId = window.localStorage.getItem(DEVICE_ID_KEY) ?? ""
    if (!deviceId) {
      deviceId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      window.localStorage.setItem(DEVICE_ID_KEY, deviceId)
    }
    return deviceId
  } catch {
    return "server-device"
  }
}

export function deviceOwnerKey(): string {
  return `device:${getOrCreateDeviceId()}`
}

export function userOwnerKey(userId: string): string {
  return `user:${userId}`
}

export function isUserCheckpointId(id: string | undefined | null): boolean {
  return typeof id === "string" && id.startsWith(USER_CHECKPOINT_ID_PREFIX)
}

export function userCheckpointIdFromMapId(id: string): string {
  return id.startsWith(USER_CHECKPOINT_ID_PREFIX)
    ? id.slice(USER_CHECKPOINT_ID_PREFIX.length)
    : id
}

function randomId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export interface UserCheckpointInput {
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
}

export function newUserCheckpoint(
  input: UserCheckpointInput,
  ownerKey: string,
  existing?: UserCheckpoint
): UserCheckpoint {
  const now = new Date().toISOString()
  const id = existing?.id ?? `uc_${randomId()}`
  const ownerIsUser = ownerKey.startsWith("user:")
  const wasSynced = Boolean(existing?.server_id)
  const syncState: UserCheckpointSyncState = ownerIsUser
    ? wasSynced
      ? "pending_upsert"
      : existing?.sync_state === "pending_upsert" ||
          existing?.sync_state === "synced"
        ? existing.sync_state
        : "pending_upsert"
    : existing?.sync_state && existing.sync_state !== "synced"
      ? existing.sync_state
      : "local"
  return {
    id,
    server_id: existing?.server_id,
    client_id: existing?.client_id ?? id,
    owner_key: ownerKey,
    name: {
      en: input.name.en.trim(),
      ...(input.name.km?.trim() ? { km: input.name.km.trim() } : {}),
    },
    notes: trimLocalized(input.notes),
    province: input.province,
    category: input.category,
    location: { lng: input.location.lng, lat: input.location.lat },
    safety_level: input.safety_level,
    safety_summary: trimLocalized(input.safety_summary),
    access_types: input.access_types?.length
      ? [...new Set(input.access_types)]
      : undefined,
    facilities: input.facilities?.length
      ? [...new Set(input.facilities)]
      : undefined,
    signal_coverage: input.signal_coverage,
    emergency_contacts: input.emergency_contacts?.length
      ? input.emergency_contacts
      : undefined,
    photos: input.photos?.length ? input.photos : undefined,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    sync_state: syncState,
    deleted_at: existing?.deleted_at ?? null,
    submitted_submission_id: existing?.submitted_submission_id,
  }
}

function trimLocalized(
  text: LocalizedText | undefined
): LocalizedText | undefined {
  if (!text) return undefined
  const en = text.en?.trim() ?? ""
  const km = text.km?.trim() ?? ""
  if (!en && !km) return undefined
  return { en, ...(km ? { km } : {}) }
}

/** Falls back to Khmer when an EN translation is missing so EN UI never renders blank. */
function localizedForDisplay(
  text: LocalizedText | undefined
): LocalizedText | undefined {
  if (!text) return undefined
  const km = text.km?.trim() ?? ""
  const en = text.en?.trim() ? text.en : km
  return { en, ...(km ? { km } : {}) }
}

export function toMapCheckpoint(uc: UserCheckpoint): Checkpoint {
  return {
    id: `${USER_CHECKPOINT_ID_PREFIX}${uc.id}`,
    slug: uc.client_id,
    name: localizedForDisplay(uc.name) ?? uc.name,
    notes: localizedForDisplay(uc.notes),
    province: uc.province,
    category: uc.category,
    location: uc.location,
    safety: {
      status: uc.safety_level,
      summary: localizedForDisplay(uc.safety_summary),
      last_verified_at: uc.created_at,
      trust_level: "TRUST_LEVEL_COMMUNITY_REPORTED",
      confirm_count: 0,
      is_stale: false,
    },
    access_types: uc.access_types,
    facilities: uc.facilities,
    signal_coverage: uc.signal_coverage,
    emergency_contacts: uc.emergency_contacts,
    photos:
      uc.photos
        ?.map((p) => p.data_url ?? p.url ?? "")
        .filter((url) => url.length > 0)
        .map((url) => ({ url })) ?? [],
    is_published: false,
    is_user_checkpoint: true,
    user_sync_state: uc.sync_state,
    created_at: uc.created_at,
    updated_at: uc.updated_at,
  }
}

export type UserCheckpointValidationCode =
  | "nameRequired"
  | "nameTooLong"
  | "outsideCambodia"
  | "notesTooLong"
  | "summaryTooLong"
  | "tooManyPhotos"
  | "photoTooLarge"
  | "photosTotalTooLarge"
  | "invalidCategory"
  | "invalidProvince"

export interface UserCheckpointValidationResult {
  ok: boolean
  code?: UserCheckpointValidationCode
}

export function dataUrlDecodedBytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(",")
  if (idx < 0) return dataUrl.length
  const body = dataUrl.slice(idx + 1)
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0
  return Math.max(0, Math.floor((body.length * 3) / 4) - padding)
}

function estimatePhotoBytes(p: UserCheckpointPhoto): number {
  if (p.data_url) return dataUrlDecodedBytes(p.data_url)
  return 0
}

function runeLength(text: string | undefined): number {
  return text ? Array.from(text).length : 0
}

export function validateUserCheckpointInput(input: {
  name: LocalizedText
  notes?: LocalizedText
  category: CheckpointCategory | string
  province: Province | string
  location: GeoPoint
  safety_summary?: LocalizedText
  photos?: UserCheckpointPhoto[]
}): UserCheckpointValidationResult {
  const en = input.name.en?.trim() ?? ""
  const km = input.name.km?.trim() ?? ""
  if (!en && !km) return { ok: false, code: "nameRequired" }
  if (runeLength(en) > 120 || runeLength(km) > 160)
    return { ok: false, code: "nameTooLong" }
  if (
    runeLength(input.notes?.en) > 2000 ||
    runeLength(input.notes?.km) > 2000
  ) {
    return { ok: false, code: "notesTooLong" }
  }
  if (
    runeLength(input.safety_summary?.en) > 500 ||
    runeLength(input.safety_summary?.km) > 500
  ) {
    return { ok: false, code: "summaryTooLong" }
  }
  if (
    !Number.isFinite(input.location.lng) ||
    !Number.isFinite(input.location.lat)
  ) {
    return { ok: false, code: "outsideCambodia" }
  }
  if (!isPointInCambodia(input.location.lng, input.location.lat)) {
    return { ok: false, code: "outsideCambodia" }
  }
  if (!CATEGORIES.some((c) => c.value === input.category)) {
    return { ok: false, code: "invalidCategory" }
  }
  if (!PROVINCES.some((p) => p.value === input.province)) {
    return { ok: false, code: "invalidProvince" }
  }
  const photos = input.photos ?? []
  if (photos.length > USER_CHECKPOINT_MAX_PHOTOS) {
    return { ok: false, code: "tooManyPhotos" }
  }
  let total = 0
  for (const p of photos) {
    const bytes = estimatePhotoBytes(p)
    if (bytes > USER_CHECKPOINT_MAX_PHOTO_BYTES)
      return { ok: false, code: "photoTooLarge" }
    total += bytes
  }
  if (total > USER_CHECKPOINT_MAX_PHOTOS_TOTAL_BYTES) {
    return { ok: false, code: "photosTotalTooLarge" }
  }
  return { ok: true }
}

export interface MergeUserCheckpointsOptions {
  /** Only include personal (user) checkpoints, excluding official ones. */
  myOnly?: boolean
  /** Restrict personal checkpoints to the active owner keys. */
  ownerKeys?: string[]
  /** Restrict personal checkpoints to these map ids (`user:<uc.id>`). */
  savedIds?: string[]
}

export function mergeUserCheckpoints(
  official: Checkpoint[],
  user: UserCheckpoint[],
  opts?: MergeUserCheckpointsOptions
): Checkpoint[] {
  const base = opts?.myOnly ? [] : official
  const ownerSet = opts?.ownerKeys?.length ? new Set(opts.ownerKeys) : null
  const savedSet = opts?.savedIds?.length ? new Set(opts.savedIds) : null
  const personal: Checkpoint[] = []
  for (const uc of user) {
    if (uc.deleted_at) continue
    if (uc.sync_state === "pending_delete") continue
    if (ownerSet && !ownerSet.has(uc.owner_key)) continue
    const mapped = toMapCheckpoint(uc)
    if (savedSet && !savedSet.has(mapped.id)) continue
    personal.push(mapped)
  }
  return [...base, ...personal]
}

export function pendingUserCheckpointCount(list: UserCheckpoint[]): number {
  return list.filter(
    (uc) =>
      uc.sync_state === "pending_upsert" || uc.sync_state === "pending_delete"
  ).length
}

export function isPendingDelete(uc: UserCheckpoint): boolean {
  return uc.sync_state === "pending_delete" || Boolean(uc.deleted_at)
}

/**
 * Compress an image File into a JPEG data URL bounded to `maxBytes` decoded bytes.
 * Uses canvas (works offline); returns `null` if the file cannot be decoded.
 */
export async function compressImageToDataUrl(
  file: File,
  maxBytes = USER_CHECKPOINT_MAX_PHOTO_BYTES
): Promise<string | null> {
  if (typeof document === "undefined" || typeof URL === "undefined") return null
  if (file.type && !file.type.startsWith("image/")) return null
  if (file.type === "image/svg+xml") return null

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("image decode failed"))
      el.src = objectUrl
    })

    let maxDim = 1280
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = Math.min(
        1,
        maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
      )
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
      const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
      const canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext("2d")
      if (!ctx) return null
      ctx.drawImage(img, 0, 0, w, h)
      for (const quality of [0.82, 0.7, 0.58, 0.45]) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality)
        if (dataUrlDecodedBytes(dataUrl) <= maxBytes) {
          return dataUrl
        }
      }
      maxDim = Math.round(maxDim * 0.72)
    }
    const fallbackCanvas = document.createElement("canvas")
    const s = Math.min(
      1,
      480 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    )
    fallbackCanvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * s))
    fallbackCanvas.height = Math.max(
      1,
      Math.round((img.naturalHeight || 1) * s)
    )
    const fctx = fallbackCanvas.getContext("2d")
    if (!fctx) return null
    fctx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height)
    const tiny = fallbackCanvas.toDataURL("image/jpeg", 0.4)
    return dataUrlDecodedBytes(tiny) <= maxBytes ? tiny : null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function dataUrlToFile(
  dataUrl: string,
  filename: string
): Promise<File> {
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  const ext = blob.type === "image/png" ? "png" : "jpg"
  return new File([blob], `${filename}.${ext}`, {
    type: blob.type || "image/jpeg",
  })
}
