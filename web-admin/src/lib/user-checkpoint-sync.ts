import { api } from "@/api/client"
import type {
  RemoteUserCheckpoint,
  UserCheckpoint,
  UserCheckpointPhoto,
} from "@/api/types"
import {
  deleteUserCheckpointLocal,
  saveUserCheckpoint,
  saveUserCheckpointsBatch,
} from "@/lib/offline-map-store"
import {
  claimDeviceUserCheckpoints,
  ensureUserCheckpointsHydrated,
  getUserCheckpointsSnapshot,
  notifyUserCheckpointsChanged,
  saveUserCheckpointRecords,
} from "@/lib/user-checkpoint-runtime"
import { dataUrlToFile, userOwnerKey } from "@/lib/user-checkpoints"
import { loadSavedLocale, t } from "@/lib/i18n"

export interface UserCheckpointSyncResult {
  ok: boolean
  pushed: number
  deleted: number
  pulled: number
  error?: string
}

export interface UserCheckpointSyncStatus {
  syncing: boolean
  lastSyncedAt: string | null
  lastError: string | null
}

let syncStatus: UserCheckpointSyncStatus = {
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
}
const syncStatusListeners = new Set<() => void>()

function setSyncStatus(patch: Partial<UserCheckpointSyncStatus>): void {
  syncStatus = { ...syncStatus, ...patch }
  for (const listener of syncStatusListeners) {
    try {
      listener()
    } catch {
      // ignore
    }
  }
}

export function subscribeUserCheckpointSyncStatus(
  listener: () => void
): () => void {
  syncStatusListeners.add(listener)
  return () => {
    syncStatusListeners.delete(listener)
  }
}

export function getUserCheckpointSyncStatus(): UserCheckpointSyncStatus {
  return syncStatus
}

function buildRemotePayload(
  uc: UserCheckpoint
): Omit<
  RemoteUserCheckpoint,
  "id" | "created_at" | "updated_at" | "deleted_at"
> {
  const photos: RemoteUserCheckpoint["photos"] = []
  for (const p of uc.photos ?? []) {
    if (p.url) photos.push({ url: p.url })
  }
  return {
    client_id: uc.client_id,
    name: uc.name,
    ...(uc.notes ? { notes: uc.notes } : {}),
    province: uc.province,
    category: uc.category,
    location: uc.location,
    safety_level: uc.safety_level,
    ...(uc.safety_summary ? { safety_summary: uc.safety_summary } : {}),
    ...(uc.access_types?.length ? { access_types: uc.access_types } : {}),
    ...(uc.facilities?.length ? { facilities: uc.facilities } : {}),
    ...(uc.signal_coverage ? { signal_coverage: uc.signal_coverage } : {}),
    ...(uc.emergency_contacts?.length
      ? { emergency_contacts: uc.emergency_contacts }
      : {}),
    ...(photos.length ? { photos } : {}),
  }
}

async function uploadPendingPhotos(
  uc: UserCheckpoint
): Promise<{ checkpoint: UserCheckpoint; complete: boolean }> {
  if (!uc.photos?.some((p) => p.data_url && !p.url)) {
    return { checkpoint: uc, complete: true }
  }
  const nextPhotos: UserCheckpointPhoto[] = []
  let complete = true
  for (const p of uc.photos) {
    if (p.url || !p.data_url) {
      nextPhotos.push(p)
      continue
    }
    try {
      const file = await dataUrlToFile(p.data_url, p.id || uc.client_id)
      const uploaded = await api.uploadPublicMedia(file)
      if (uploaded?.url) {
        nextPhotos.push({ ...p, url: uploaded.url })
      } else {
        nextPhotos.push(p)
        complete = false
      }
    } catch {
      // Keep the local photo and leave the record pending for the next sync.
      nextPhotos.push(p)
      complete = false
    }
  }
  return { checkpoint: { ...uc, photos: nextPhotos }, complete }
}

function fromRemote(
  remote: RemoteUserCheckpoint,
  userId: string,
  local: UserCheckpoint | undefined
): UserCheckpoint {
  const localPhotos = local?.photos ?? []
  const photos: UserCheckpointPhoto[] = (remote.photos ?? [])
    .filter((p) => Boolean(p?.url))
    .map((p, idx) => {
      const matchedByIdx = localPhotos[idx]
      const matchedByUrl = localPhotos.find((lp) => lp.url && lp.url === p.url)
      const matched =
        matchedByUrl ??
        (matchedByIdx && (!matchedByIdx.url || matchedByIdx.url === p.url)
          ? matchedByIdx
          : undefined)
      return {
        id:
          matched?.id ??
          `ph_${idx}_${Math.abs(hashString(p.url)).toString(36)}`,
        ...(matched?.data_url ? { data_url: matched.data_url } : {}),
        url: p.url,
      }
    })
  const now = new Date().toISOString()
  return {
    id: remote.client_id,
    server_id: remote.id,
    client_id: remote.client_id,
    owner_key: userOwnerKey(userId),
    name: remote.name,
    notes: remote.notes,
    province: remote.province,
    category: remote.category,
    location: remote.location,
    safety_level: remote.safety_level ?? "SAFETY_LEVEL_CAUTION",
    safety_summary: remote.safety_summary,
    access_types: remote.access_types?.length ? remote.access_types : undefined,
    facilities: remote.facilities?.length ? remote.facilities : undefined,
    signal_coverage: remote.signal_coverage,
    emergency_contacts: remote.emergency_contacts?.length
      ? remote.emergency_contacts
      : undefined,
    photos: photos.length ? photos : undefined,
    created_at: remote.created_at ?? local?.created_at ?? now,
    updated_at: remote.updated_at ?? now,
    sync_state: "synced",
    deleted_at: null,
    submitted_submission_id: local?.submitted_submission_id,
  }
}

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0
  }
  return hash
}

let inFlight: Promise<UserCheckpointSyncResult> | null = null
let desiredUserId: string | null = null

/**
 * Pushes pending local personal-checkpoint mutations and pulls canonical server records.
 * Owner is always the signed-in user; guests without an account stay device-local.
 */
export function syncUserCheckpoints(
  me: { id: string } | null | undefined
): Promise<UserCheckpointSyncResult> {
  if (!me?.id) {
    return Promise.resolve({ ok: true, pushed: 0, deleted: 0, pulled: 0 })
  }
  desiredUserId = me.id
  if (inFlight) return inFlight
  return startSyncLoop()
}

function startSyncLoop(): Promise<UserCheckpointSyncResult> {
  let run: Promise<UserCheckpointSyncResult> | null = null
  const loop = (async (): Promise<UserCheckpointSyncResult> => {
    let result: UserCheckpointSyncResult = {
      ok: true,
      pushed: 0,
      deleted: 0,
      pulled: 0,
    }
    while (desiredUserId) {
      const userId = desiredUserId
      desiredUserId = null
      try {
        result = await runSync(userId)
      } catch (err) {
        result = {
          ok: false,
          pushed: 0,
          deleted: 0,
          pulled: 0,
          error:
            err instanceof Error
              ? err.message
              : t(loadSavedLocale(), "syncFailed"),
        }
      }
    }
    if (run && inFlight === run) inFlight = null
    // A sync requested while the loop was finishing must still be honored.
    if (desiredUserId) return startSyncLoop()
    return result
  })()
  run = loop.finally(() => {
    if (run && inFlight === run) inFlight = null
  })
  inFlight = run
  return run
}

async function runSync(userId: string): Promise<UserCheckpointSyncResult> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, pushed: 0, deleted: 0, pulled: 0, error: "offline" }
  }
  setSyncStatus({ syncing: true, lastError: null })
  try {
    await ensureUserCheckpointsHydrated()
    await claimDeviceUserCheckpoints(userId)

    const userKey = userOwnerKey(userId)
    const scope = getUserCheckpointsSnapshot().filter(
      (uc) => uc.owner_key === userKey
    )

    const changedPayloads: Array<
      Omit<
        RemoteUserCheckpoint,
        "id" | "created_at" | "updated_at" | "deleted_at"
      >
    > = []
    const deletedClientIds: string[] = []
    const pushedUpdatedAt = new Map<string, string>()
    const uploadedUpdates: UserCheckpoint[] = []
    let skippedUpserts = 0
    let pushed = 0

    for (const uc of scope) {
      if (
        uc.sync_state === "pending_delete" ||
        (uc.deleted_at && uc.sync_state !== "synced")
      ) {
        deletedClientIds.push(uc.client_id)
        continue
      }
      const needsUpsert =
        uc.sync_state === "pending_upsert" || uc.sync_state === "local"
      if (!needsUpsert || uc.deleted_at) continue
      const upload = await uploadPendingPhotos(uc)
      if (upload.checkpoint !== uc) {
        // Persist URLs that did upload successfully even if a later photo failed,
        // so retries do not upload the same media again.
        uploadedUpdates.push({
          ...upload.checkpoint,
          sync_state: "pending_upsert",
        })
      }
      if (!upload.complete) {
        skippedUpserts++
        continue
      }
      pushedUpdatedAt.set(uc.client_id, uc.updated_at)
      changedPayloads.push(buildRemotePayload(upload.checkpoint))
      pushed++
    }

    if (uploadedUpdates.length > 0) {
      await saveUserCheckpointRecords(uploadedUpdates)
    }

    const response = await api.syncMyCheckpoints({
      changed: changedPayloads,
      deletedClientIds,
    })
    const deletedCount = deletedClientIds.length

    // Re-read current state to avoid clobbering edits made while the request was in flight.
    const currentAll = getUserCheckpointsSnapshot()
    const currentById = new Map(currentAll.map((uc) => [uc.client_id, uc]))
    const pushedDeleteSet = new Set(deletedClientIds)
    const remoteActive = new Map<string, RemoteUserCheckpoint>()
    for (const remote of response.checkpoints) {
      if (remote?.client_id) remoteActive.set(remote.client_id, remote)
    }
    const remoteDeleted = new Set(response.deleted_client_ids)

    const toSave: UserCheckpoint[] = []
    const toDelete: string[] = []
    const handled = new Set<string>()

    for (const remote of response.checkpoints) {
      if (!remote?.client_id) continue
      handled.add(remote.client_id)
      const local = currentById.get(remote.client_id)
      const pushedAt = pushedUpdatedAt.get(remote.client_id)
      if (local) {
        // Preserve a concurrent local edit or a deletion not pushed in this round.
        if (
          local.sync_state === "pending_upsert" &&
          pushedAt !== local.updated_at
        ) {
          if (remote.id && local.server_id !== remote.id) {
            toSave.push({ ...local, server_id: remote.id })
          }
          continue
        }
        if (
          local.sync_state === "pending_delete" &&
          !pushedDeleteSet.has(local.client_id)
        ) {
          continue
        }
      }
      if (remote.deleted_at) {
        toDelete.push(remote.client_id)
        continue
      }
      toSave.push(fromRemote(remote, userId, local))
    }

    for (const clientId of remoteDeleted) {
      if (handled.has(clientId)) continue
      handled.add(clientId)
      const local = currentById.get(clientId)
      if (!local) continue
      if (local.owner_key !== userKey) continue
      // A concurrent local edit that was not part of this push survives; next sync re-creates it.
      if (
        local.sync_state === "pending_upsert" &&
        !pushedUpdatedAt.has(clientId) &&
        !pushedDeleteSet.has(clientId)
      ) {
        continue
      }
      toDelete.push(clientId)
    }

    // Pushed deletes that the server acknowledged without listing remain deleted locally.
    for (const clientId of pushedDeleteSet) {
      if (handled.has(clientId)) continue
      if (!remoteActive.has(clientId)) {
        toDelete.push(clientId)
      }
    }

    // Apply local deletions (dedupe).
    for (const id of new Set(toDelete)) {
      await deleteUserCheckpointLocal(id)
    }
    if (toSave.length > 0) {
      await saveUserCheckpointsBatch(toSave)
    }
    notifyUserCheckpointsChanged()

    setSyncStatus({
      syncing: false,
      lastSyncedAt: response.synced_at || new Date().toISOString(),
      lastError: skippedUpserts > 0 ? "photo_upload_failed" : null,
    })
    return {
      ok: skippedUpserts === 0,
      pushed,
      deleted: deletedCount,
      pulled: toSave.length,
      ...(skippedUpserts > 0 ? { error: "photo_upload_failed" } : {}),
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : t(loadSavedLocale(), "syncFailed")
    setSyncStatus({ syncing: false, lastError: message })
    return { ok: false, pushed: 0, deleted: 0, pulled: 0, error: message }
  }
}

/** Used by "Submit for public review" to persist the returned submission id locally. */
export async function setUserCheckpointSubmittedId(
  id: string,
  submissionId: string
): Promise<UserCheckpoint | null> {
  await ensureUserCheckpointsHydrated()
  const existing = getUserCheckpointsSnapshot().find((uc) => uc.id === id)
  if (!existing) return null
  const next: UserCheckpoint = {
    ...existing,
    submitted_submission_id: submissionId,
  }
  await saveUserCheckpoint(next)
  notifyUserCheckpointsChanged()
  return next
}
