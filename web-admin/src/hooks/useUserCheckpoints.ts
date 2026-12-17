import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import type { Checkpoint, UserProfile } from "@/api/types"
import {
  claimDeviceUserCheckpoints,
  ensureUserCheckpointsHydrated,
  getUserCheckpointsSnapshot,
  removeUserCheckpoint,
  subscribeUserCheckpoints,
  upsertUserCheckpoint,
  type UpsertUserCheckpointResult,
} from "@/lib/user-checkpoint-runtime"
import {
  getUserCheckpointSyncStatus,
  subscribeUserCheckpointSyncStatus,
  syncUserCheckpoints,
  type UserCheckpointSyncResult,
} from "@/lib/user-checkpoint-sync"
import {
  deviceOwnerKey,
  pendingUserCheckpointCount,
  toMapCheckpoint,
  userOwnerKey,
  type UserCheckpointInput,
} from "@/lib/user-checkpoints"

export interface UseUserCheckpointsResult {
  /** All in-memory records across owners (used for sync/debugging). */
  records: ReturnType<typeof getUserCheckpointsSnapshot>
  /** Records owned by this device or the currently signed-in user. */
  ownedCheckpoints: ReturnType<typeof getUserCheckpointsSnapshot>
  /** Visible (non-deleted) personal checkpoints for the active owners. */
  userCheckpoints: ReturnType<typeof getUserCheckpointsSnapshot>
  /** Map/UI adapter records (`id` prefixed with `user:`). */
  mapCheckpoints: Checkpoint[]
  pendingCount: number
  ownerKey: string
  upsert: (
    input: UserCheckpointInput,
    existingId?: string
  ) => Promise<UpsertUserCheckpointResult>
  remove: (id: string) => Promise<boolean>
  syncNow: () => Promise<UserCheckpointSyncResult>
  syncing: boolean
  lastSyncedAt: string | null
  lastSyncError: string | null
}

export function useUserCheckpoints(
  me?: UserProfile | null,
  isOnline = true
): UseUserCheckpointsResult {
  const records = useSyncExternalStore(
    subscribeUserCheckpoints,
    getUserCheckpointsSnapshot,
    getUserCheckpointsSnapshot
  )
  const syncStatus = useSyncExternalStore(
    subscribeUserCheckpointSyncStatus,
    getUserCheckpointSyncStatus,
    getUserCheckpointSyncStatus
  )

  useEffect(() => {
    void ensureUserCheckpointsHydrated()
  }, [])

  const deviceKey = useMemo(() => deviceOwnerKey(), [])
  const userId = me?.id ?? null
  const userKey = userId ? userOwnerKey(userId) : null

  // Claim device-local records to the signed-in account so they follow the user.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void ensureUserCheckpointsHydrated().then(() => {
      if (!cancelled) return claimDeviceUserCheckpoints(userId)
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  // Sync on app load / sign-in / reconnect (claims device records first).
  useEffect(() => {
    if (!userId || !isOnline) return
    let cancelled = false
    const run = async () => {
      await ensureUserCheckpointsHydrated()
      await claimDeviceUserCheckpoints(userId)
      if (!cancelled) await syncUserCheckpoints({ id: userId })
    }
    void run()
    const onOnline = () => {
      void run()
    }
    window.addEventListener("online", onOnline)
    return () => {
      cancelled = true
      window.removeEventListener("online", onOnline)
    }
  }, [userId, isOnline])

  const ownedKeys = useMemo(
    () => new Set(userKey ? [deviceKey, userKey] : [deviceKey]),
    [deviceKey, userKey]
  )

  const ownedCheckpoints = useMemo(
    () => records.filter((uc) => ownedKeys.has(uc.owner_key)),
    [records, ownedKeys]
  )

  const userCheckpoints = useMemo(
    () =>
      ownedCheckpoints.filter(
        (uc) => !uc.deleted_at && uc.sync_state !== "pending_delete"
      ),
    [ownedCheckpoints]
  )

  const mapCheckpoints = useMemo(
    () => userCheckpoints.map(toMapCheckpoint),
    [userCheckpoints]
  )

  const pendingCount = useMemo(
    () => pendingUserCheckpointCount(ownedCheckpoints),
    [ownedCheckpoints]
  )

  const upsert = useCallback(
    async (input: UserCheckpointInput, existingId?: string) => {
      const res = await upsertUserCheckpoint(me ?? null, input, existingId)
      if (res.checkpoint && userId && isOnline) {
        void syncUserCheckpoints({ id: userId })
      }
      return res
    },
    [me, userId, isOnline]
  )

  const remove = useCallback(
    async (id: string) => {
      const ok = await removeUserCheckpoint(id)
      if (ok && userId && isOnline) {
        void syncUserCheckpoints({ id: userId })
      }
      return ok
    },
    [userId, isOnline]
  )

  const syncNow = useCallback(async (): Promise<UserCheckpointSyncResult> => {
    if (!userId) {
      return {
        ok: false,
        pushed: 0,
        deleted: 0,
        pulled: 0,
        error: "not_authenticated",
      }
    }
    if (!isOnline) {
      return { ok: false, pushed: 0, deleted: 0, pulled: 0, error: "offline" }
    }
    await ensureUserCheckpointsHydrated()
    return syncUserCheckpoints({ id: userId })
  }, [userId, isOnline])

  return {
    records,
    ownedCheckpoints,
    userCheckpoints,
    mapCheckpoints,
    pendingCount,
    ownerKey: userKey ?? deviceKey,
    upsert,
    remove,
    syncNow,
    syncing: syncStatus.syncing,
    lastSyncedAt: syncStatus.lastSyncedAt,
    lastSyncError: syncStatus.lastError,
  }
}
