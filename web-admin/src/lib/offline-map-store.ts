import type { MapBundle, Province } from "@/api/types"

const IDB_NAME = "dengler_offline_v1"
const IDB_VERSION = 1
const STORE_BUNDLES = "map_bundles"
const LS_FALLBACK_PREFIX = "dengler_map_bundle_v1_"
const LS_BOOKMARKS_DIRTY_KEY = "dengler_bookmarks_dirty_v1"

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
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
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
    if (!parsed?.bundle || !Array.isArray(parsed.bundle.checkpoints)) return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalStorageFallback(key: string, record: StoredBundleRecord): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(`${LS_FALLBACK_PREFIX}${key}`, JSON.stringify(record))
  } catch {
    // Ignore quota exceeded on large bundles; IndexedDB remains primary
  }
}

/** Fast synchronous read from memory or localStorage snapshot for instant initial render. */
export function getCachedMapBundleSync(province?: Province): MapBundle | undefined {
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
export async function getCachedMapBundle(province?: Province): Promise<MapBundle | null> {
  const key = bundleKey(province)
  const db = await openDB()
  if (db) {
    const rec = await new Promise<StoredBundleRecord | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_BUNDLES, "readonly")
        const store = tx.objectStore(STORE_BUNDLES)
        const getReq = store.get(key)
        getReq.onsuccess = () => resolve((getReq.result as StoredBundleRecord | undefined) ?? null)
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
export async function saveCachedMapBundle(province: Province | undefined, bundle: MapBundle): Promise<void> {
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
