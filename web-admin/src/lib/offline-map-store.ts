import type { MapBundle, Province, UserCheckpoint } from "@/api/types"

const IDB_NAME = "dengler_offline_v1"
const IDB_VERSION = 2
const STORE_BUNDLES = "map_bundles"
export const STORE_USER_CHECKPOINTS = "user_checkpoints"
export const STORE_OFFLINE_AREAS = "offline_areas"
const LS_FALLBACK_PREFIX = "dengler_map_bundle_v1_"
const LS_BOOKMARKS_DIRTY_KEY = "dengler_bookmarks_dirty_v1"
const LS_USER_CHECKPOINTS_KEY = "dengler_user_checkpoints_v1"
const USER_CHECKPOINT_MAX_RECORDS = 200

interface StoredBundleRecord {
  key: string
  bundle: MapBundle
  cached_at: string
}

const memoryCache = new Map<string, StoredBundleRecord>()

function bundleKey(province?: Province): string {
  return province ?? "ALL"
}

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
          db.createObjectStore(STORE_BUNDLES, { keyPath: "key" })
        }
        if (!db.objectStoreNames.contains(STORE_USER_CHECKPOINTS)) {
          const store = db.createObjectStore(STORE_USER_CHECKPOINTS, {
            keyPath: "id",
          })
          store.createIndex("owner_key", "owner_key", { unique: false })
          store.createIndex("updated_at", "updated_at", { unique: false })
        }
        if (!db.objectStoreNames.contains(STORE_OFFLINE_AREAS)) {
          db.createObjectStore(STORE_OFFLINE_AREAS, { keyPath: "id" })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function readLocalStorageFallback(key: string): StoredBundleRecord | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(`${LS_FALLBACK_PREFIX}${key}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredBundleRecord
    if (!parsed?.bundle || !Array.isArray(parsed.bundle.checkpoints))
      return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalStorageFallback(
  key: string,
  record: StoredBundleRecord
): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      `${LS_FALLBACK_PREFIX}${key}`,
      JSON.stringify(record)
    )
  } catch {
    // Ignore quota exceeded on large bundles; IndexedDB remains primary
  }
}

/** Fast synchronous read from memory or localStorage snapshot for instant initial render. */
export function getCachedMapBundleSync(
  province?: Province
): MapBundle | undefined {
  const key = bundleKey(province)
  const mem = memoryCache.get(key)
  if (mem) return mem.bundle
  const ls = readLocalStorageFallback(key)
  if (ls) {
    memoryCache.set(key, ls)
    return ls.bundle
  }
  return undefined
}

/** Reads the cached MapBundle from IndexedDB (or memory / localStorage fallback). */
export async function getCachedMapBundle(
  province?: Province
): Promise<MapBundle | null> {
  const key = bundleKey(province)
  const db = await openDB()
  if (db) {
    const rec = await new Promise<StoredBundleRecord | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_BUNDLES, "readonly")
        const store = tx.objectStore(STORE_BUNDLES)
        const getReq = store.get(key)
        getReq.onsuccess = () =>
          resolve((getReq.result as StoredBundleRecord | undefined) ?? null)
        getReq.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
    db.close()
    if (rec?.bundle) {
      memoryCache.set(key, rec)
      return rec.bundle
    }
  }
  return getCachedMapBundleSync(province) ?? null
}

/** Persists a real MapBundle (never demo data) to IndexedDB, memory, and localStorage fallback. */
export async function saveCachedMapBundle(
  province: Province | undefined,
  bundle: MapBundle
): Promise<void> {
  if (bundle.is_demo) return
  const key = bundleKey(province)
  const cleanBundle: MapBundle = {
    checkpoints: bundle.checkpoints ?? [],
    safety_zones: bundle.safety_zones ?? [],
    synced_at: bundle.synced_at ?? new Date().toISOString(),
    etag: bundle.etag,
    is_demo: false,
    is_offline_cache: false,
  }
  const record: StoredBundleRecord = {
    key,
    bundle: cleanBundle,
    cached_at: new Date().toISOString(),
  }
  memoryCache.set(key, record)
  writeLocalStorageFallback(key, record)
  if (typeof navigator !== "undefined" && navigator.storage?.persist) {
    void navigator.storage.persist().catch(() => {})
  }

  const db = await openDB()
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_BUNDLES, "readwrite")
        tx.objectStore(STORE_BUNDLES).put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      } catch {
        resolve()
      }
    })
    db.close()
  }
}

export function markBookmarksDirty(dirty: boolean): void {
  if (typeof window === "undefined") return
  try {
    if (dirty) {
      window.localStorage.setItem(LS_BOOKMARKS_DIRTY_KEY, "1")
    } else {
      window.localStorage.removeItem(LS_BOOKMARKS_DIRTY_KEY)
    }
  } catch {
    // ignore
  }
}

export function hasDirtyBookmarks(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(LS_BOOKMARKS_DIRTY_KEY) === "1"
  } catch {
    return false
  }
}

/* -------------------------------------------------------------------------- */
/* Generic IndexedDB helpers for the auxiliary stores                         */
/* -------------------------------------------------------------------------- */

const KNOWN_STORES = new Set<string>([
  STORE_BUNDLES,
  STORE_USER_CHECKPOINTS,
  STORE_OFFLINE_AREAS,
])

export async function idbGetAll<T>(storeName: string): Promise<T[]> {
  if (!KNOWN_STORES.has(storeName)) return []
  const db = await openDB()
  if (!db) return []
  try {
    const rows = await new Promise<T[]>((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly")
        const req = tx.objectStore(storeName).getAll()
        req.onsuccess = () => resolve((req.result as T[] | undefined) ?? [])
        req.onerror = () => resolve([])
      } catch {
        resolve([])
      }
    })
    return rows
  } finally {
    db.close()
  }
}

export async function idbPut<T>(storeName: string, value: T): Promise<boolean> {
  if (!KNOWN_STORES.has(storeName)) return false
  const db = await openDB()
  if (!db) return false
  try {
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite")
        tx.objectStore(storeName).put(value)
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => resolve(false)
        tx.onabort = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } finally {
    db.close()
  }
}

export async function idbDelete(
  storeName: string,
  key: IDBValidKey
): Promise<boolean> {
  if (!KNOWN_STORES.has(storeName)) return false
  const db = await openDB()
  if (!db) return false
  try {
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite")
        tx.objectStore(storeName).delete(key)
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => resolve(false)
        tx.onabort = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  } finally {
    db.close()
  }
}

/* -------------------------------------------------------------------------- */
/* Personal (user) checkpoints: IDB primary + localStorage metadata fallback  */
/* -------------------------------------------------------------------------- */

const userCheckpointsMemory = new Map<string, UserCheckpoint>()
let userCheckpointsHydrated = false

function stripPhotoBlobs(uc: UserCheckpoint): UserCheckpoint {
  if (!uc.photos?.length) return uc
  return {
    ...uc,
    photos: uc.photos.map((p) => ({
      id: p.id,
      ...(p.url ? { url: p.url } : {}),
    })),
  }
}

function readUserCheckpointsLS(): UserCheckpoint[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(LS_USER_CHECKPOINTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (row): row is UserCheckpoint =>
        Boolean(row) &&
        typeof row === "object" &&
        typeof (row as UserCheckpoint).id === "string" &&
        typeof (row as UserCheckpoint).owner_key === "string"
    )
  } catch {
    return []
  }
}

function writeUserCheckpointsLS(records: Iterable<UserCheckpoint>): boolean {
  if (typeof window === "undefined") return false
  try {
    const sorted = Array.from(records)
      .sort((a, b) =>
        a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0
      )
      .slice(0, USER_CHECKPOINT_MAX_RECORDS)
      .map(stripPhotoBlobs)
    window.localStorage.setItem(LS_USER_CHECKPOINTS_KEY, JSON.stringify(sorted))
    return true
  } catch {
    // Quota exceeded — keep IndexedDB / in-memory copies
    return false
  }
}

function sortUserCheckpoints(list: UserCheckpoint[]): UserCheckpoint[] {
  return list.sort((a, b) =>
    a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0
  )
}

/** Synchronous snapshot (memory after hydration, otherwise localStorage metadata). */
export function getCachedUserCheckpointsSync(
  ownerKey?: string
): UserCheckpoint[] {
  let list: UserCheckpoint[]
  if (userCheckpointsHydrated) {
    list = Array.from(userCheckpointsMemory.values())
  } else {
    list = readUserCheckpointsLS()
  }
  if (ownerKey) {
    list = list.filter((uc) => uc.owner_key === ownerKey)
  }
  return sortUserCheckpoints([...list])
}

/** Loads full records (including local photo data URLs) from IndexedDB. */
export async function loadUserCheckpoints(): Promise<UserCheckpoint[]> {
  const rows = await idbGetAll<UserCheckpoint>(STORE_USER_CHECKPOINTS)
  if (rows.length > 0) {
    // Merge any in-memory records saved before hydration (e.g. rapid first paint).
    const merged = new Map<string, UserCheckpoint>()
    for (const row of rows) {
      if (row && typeof row.id === "string") merged.set(row.id, row)
    }
    for (const [id, uc] of userCheckpointsMemory) {
      if (!merged.has(id)) merged.set(id, uc)
    }
    userCheckpointsMemory.clear()
    for (const [id, uc] of merged) userCheckpointsMemory.set(id, uc)
  } else if (userCheckpointsMemory.size === 0) {
    for (const uc of readUserCheckpointsLS()) {
      userCheckpointsMemory.set(uc.id, uc)
    }
  }
  userCheckpointsHydrated = true
  const list = sortUserCheckpoints(Array.from(userCheckpointsMemory.values()))
  // Backfill localStorage metadata snapshot in case it was empty/stale.
  writeUserCheckpointsLS(list)
  return list
}

/** Persists a user checkpoint to memory, localStorage metadata, and IndexedDB. */
export async function saveUserCheckpoint(uc: UserCheckpoint): Promise<boolean> {
  if (!userCheckpointsHydrated) {
    userCheckpointsHydrated = true
    for (const existing of readUserCheckpointsLS()) {
      if (!userCheckpointsMemory.has(existing.id)) {
        userCheckpointsMemory.set(existing.id, existing)
      }
    }
  }
  userCheckpointsMemory.set(uc.id, uc)
  const lsOk = writeUserCheckpointsLS(userCheckpointsMemory.values())
  const idbOk = await idbPut(STORE_USER_CHECKPOINTS, uc)
  return lsOk || idbOk
}

/** Persists several user checkpoints at once (bulk sync hydration). */
export async function saveUserCheckpointsBatch(
  records: UserCheckpoint[]
): Promise<void> {
  if (!userCheckpointsHydrated) {
    userCheckpointsHydrated = true
    for (const existing of readUserCheckpointsLS()) {
      if (!userCheckpointsMemory.has(existing.id)) {
        userCheckpointsMemory.set(existing.id, existing)
      }
    }
  }
  for (const uc of records) {
    userCheckpointsMemory.set(uc.id, uc)
    await idbPut(STORE_USER_CHECKPOINTS, uc)
  }
  writeUserCheckpointsLS(userCheckpointsMemory.values())
}

/** Hard-deletes a user checkpoint from memory, localStorage metadata, and IndexedDB. */
export async function deleteUserCheckpointLocal(id: string): Promise<void> {
  userCheckpointsMemory.delete(id)
  writeUserCheckpointsLS(userCheckpointsMemory.values())
  await idbDelete(STORE_USER_CHECKPOINTS, id)
}

/** Replaces the in-memory snapshot after a sync pull (keeps tombstones out of the UI). */
export function replaceUserCheckpointsMemory(records: UserCheckpoint[]): void {
  userCheckpointsHydrated = true
  userCheckpointsMemory.clear()
  for (const uc of records) {
    userCheckpointsMemory.set(uc.id, uc)
  }
  writeUserCheckpointsLS(userCheckpointsMemory.values())
}
