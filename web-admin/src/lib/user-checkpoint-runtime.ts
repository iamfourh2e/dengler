import type { UserCheckpoint, UserProfile } from "@/api/types"
import {
  deleteUserCheckpointLocal,
  getCachedUserCheckpointsSync,
  loadUserCheckpoints,
  saveUserCheckpoint,
  saveUserCheckpointsBatch,
} from "@/lib/offline-map-store"
import {
  USER_CHECKPOINT_MAX_PER_OWNER,
  deviceOwnerKey,
  newUserCheckpoint,
  userOwnerKey,
  type UserCheckpointInput,
} from "@/lib/user-checkpoints"

let snapshot: UserCheckpoint[] = getCachedUserCheckpointsSync()
let hydrated = false
let hydrationPromise: Promise<void> | null = null
const listeners = new Set<() => void>()

function refreshSnapshot(): void {
  snapshot = getCachedUserCheckpointsSync()
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      // ignore listener errors
    }
  }
}

export function notifyUserCheckpointsChanged(): void {
  refreshSnapshot()
}

export function subscribeUserCheckpoints(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getUserCheckpointsSnapshot(): UserCheckpoint[] {
  return snapshot
}

export function getUserCheckpointsHydrated(): boolean {
  return hydrated
}

export function ensureUserCheckpointsHydrated(): Promise<void> {
  if (hydrated) return Promise.resolve()
  if (!hydrationPromise) {
    hydrationPromise = loadUserCheckpoints()
      .then(() => {
        hydrated = true
        refreshSnapshot()
      })
      .catch(() => {
        hydrated = true
        refreshSnapshot()
      })
  }
  return hydrationPromise
}

export interface UpsertUserCheckpointResult {
  checkpoint?: UserCheckpoint
  error?: "quota" | "storage"
}

export async function upsertUserCheckpoint(
  me: UserProfile | null | undefined,
  input: UserCheckpointInput,
  existingId?: string
): Promise<UpsertUserCheckpointResult> {
  await ensureUserCheckpointsHydrated()
  const existing = existingId
    ? snapshot.find((uc) => uc.id === existingId)
    : undefined
  if (existingId && !existing) {
    return { error: "storage" }
  }
  const owner =
    existing?.owner_key ?? (me?.id ? userOwnerKey(me.id) : deviceOwnerKey())
  if (!existing) {
    const activeCount = snapshot.filter(
      (uc) =>
        uc.owner_key === owner &&
        !uc.deleted_at &&
        uc.sync_state !== "pending_delete"
    ).length
    if (activeCount >= USER_CHECKPOINT_MAX_PER_OWNER) {
      return { error: "quota" }
    }
  }
  const uc = newUserCheckpoint(input, owner, existing)
  const ok = await saveUserCheckpoint(uc)
  refreshSnapshot()
  if (!ok) {
    // Memory copy still works for this session; report storage warning.
    return { checkpoint: uc, error: "storage" }
  }
  return { checkpoint: uc }
}

export async function removeUserCheckpoint(id: string): Promise<boolean> {
  await ensureUserCheckpointsHydrated()
  const existing = snapshot.find((uc) => uc.id === id)
  if (!existing) return false
  // User-owned records always leave a tombstone: a sync request may already be in flight
  // creating the record server-side, so hard-deleting locally would let the response
  // resurrect it. The next sync acknowledges and purges even never-pushed tombstones.
  // Device-only records (guests) never sync and can be removed outright.
  const hasServerCopy =
    existing.owner_key.startsWith("user:") ||
    Boolean(existing.server_id) ||
    existing.sync_state === "synced"
  if (hasServerCopy) {
    const now = new Date().toISOString()
    const tombstone: UserCheckpoint = {
      ...existing,
      sync_state: "pending_delete",
      deleted_at: now,
      updated_at: now,
    }
    await saveUserCheckpoint(tombstone)
  } else {
    await deleteUserCheckpointLocal(id)
  }
  refreshSnapshot()
  return true
}

/**
 * Claims all device-scoped records for a newly signed-in user so they sync to the account.
 * Safe to call repeatedly; returns the number of records claimed.
 */
export async function claimDeviceUserCheckpoints(
  userId: string
): Promise<number> {
  if (!userId) return 0
  await ensureUserCheckpointsHydrated()
  const targetOwner = userOwnerKey(userId)
  const deviceOwned = snapshot.filter(
    (uc) => uc.owner_key.startsWith("device:") && uc.owner_key !== targetOwner
  )
  if (deviceOwned.length === 0) return 0
  const now = new Date().toISOString()
  const claimed: UserCheckpoint[] = deviceOwned.map((uc) => ({
    ...uc,
    owner_key: targetOwner,
    sync_state:
      uc.sync_state === "pending_delete" ? "pending_delete" : "pending_upsert",
    updated_at: uc.deleted_at ? uc.updated_at : now,
  }))
  await saveUserCheckpointsBatch(claimed)
  refreshSnapshot()
  return claimed.length
}

export async function patchUserCheckpoint(
  id: string,
  updater: (uc: UserCheckpoint) => UserCheckpoint
): Promise<UserCheckpoint | null> {
  await ensureUserCheckpointsHydrated()
  const existing = snapshot.find((uc) => uc.id === id)
  if (!existing) return null
  const next = updater(existing)
  await saveUserCheckpoint(next)
  refreshSnapshot()
  return next
}

export async function saveUserCheckpointRecords(
  records: UserCheckpoint[]
): Promise<void> {
  if (records.length === 0) return
  await saveUserCheckpointsBatch(records)
  refreshSnapshot()
}
