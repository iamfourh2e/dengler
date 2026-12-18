import {
  OFFLINE_AREA_MAX_TILES,
  OFFLINE_TILE_BATCH_SIZE,
  OFFLINE_TILE_CONCURRENCY,
  clampZoomRange,
  deleteOfflineAreaRecord,
  enumerateAreaTileUrls,
  getActiveServiceWorker,
  getDownloadableTileTemplate,
  loadOfflineAreas,
  postBeginTilePrecache,
  postCancelTilePrecache,
  postDeleteTileCacheUrls,
  postTilePrecacheBatch,
  primaryTileUrl,
  saveOfflineArea,
  tilesForBounds,
  type OfflineArea,
  type TilePrecacheProgressBase,
} from "@/lib/offline-areas"

export interface OfflineAreaJob {
  areaId: string
  done: number
  total: number
  failed: number
  succeeded: number
  bytes: number
  finished: boolean
  cancelled: boolean
  paused: boolean
  error: "quota_exceeded" | null
}

export type StartOfflineAreaResult =
  | { ok: true; area: OfflineArea }
  | {
      ok: false
      error:
        | "too_many_tiles"
        | "service_worker_unavailable"
        | "no_tiles"
        | "busy"
    }

interface ActiveRun {
  cancelRequested: boolean
}

interface PendingBatch {
  resolve: (result: TileBatchResult | null) => void
}

interface TileBatchResult {
  areaId: string
  batchId: string
  succeeded: number
  failed: number
  bytes: number
  cancelled: boolean
  quotaExceeded: boolean
  error?: string
}

const BATCH_TIMEOUT_MS = 5 * 60_000
const DELETE_WAIT_MS = 10_000

let jobs: Record<string, OfflineAreaJob> = {}
const jobListeners = new Set<() => void>()
const areasListeners = new Set<() => void>()
const activeRuns = new Map<string, ActiveRun>()
const runPromises = new Map<string, Promise<void>>()
const pendingBatches = new Map<string, PendingBatch>()
const currentBatchByArea = new Map<string, string>()
let listenerAttached = false

function notifyJobListeners(): void {
  for (const listener of jobListeners) {
    try {
      listener()
    } catch {
      // ignore listener errors
    }
  }
}

function notifyAreaListeners(): void {
  for (const listener of areasListeners) {
    try {
      listener()
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeOfflineAreaJobs(listener: () => void): () => void {
  jobListeners.add(listener)
  return () => {
    jobListeners.delete(listener)
  }
}

export function getOfflineAreaJobsSnapshot(): Record<string, OfflineAreaJob> {
  return jobs
}

export function subscribeOfflineAreasChanged(listener: () => void): () => void {
  areasListeners.add(listener)
  return () => {
    areasListeners.delete(listener)
  }
}

function updateJob(
  areaId: string,
  patch: Partial<Omit<OfflineAreaJob, "areaId">>
): void {
  const existing = jobs[areaId]
  if (!existing) return
  jobs = {
    ...jobs,
    [areaId]: { ...existing, ...patch, areaId },
  }
  notifyJobListeners()
}

function isQuotaExceededMessage(data: {
  quotaExceeded?: boolean
  error?: string | null
}): boolean {
  return Boolean(data.quotaExceeded) || data.error === "quota_exceeded"
}

function batchKey(areaId: string, batchId: string): string {
  return `${areaId}:${batchId}`
}

/**
 * Attaches a single window-level listener for precache progress / batch
 * results. Keep this registered before starting or resuming a download.
 */
export function ensureOfflineAreaListener(): void {
  if (listenerAttached) return
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator))
    return
  listenerAttached = true
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as
      | {
          type?: string
          areaId?: string
          batchId?: string
          done?: number
          total?: number
          failed?: number
          succeeded?: number
          bytes?: number
          finished?: boolean
          cancelled?: boolean
          paused?: boolean
          quotaExceeded?: boolean
          error?: string | null
        }
      | null
      | undefined
    if (!data || !data.type) return

    if (data.type === "TILE_PRECACHE_BATCH_RESULT" && data.areaId) {
      const areaId = String(data.areaId)
      const batchId = String(data.batchId || "")
      const key = batchKey(areaId, batchId)
      const pending = pendingBatches.get(key)
      if (!pending) return
      pendingBatches.delete(key)
      pending.resolve({
        areaId,
        batchId,
        succeeded: Number(data.succeeded) || 0,
        failed: Number(data.failed) || 0,
        bytes: Number(data.bytes) || 0,
        cancelled: Boolean(data.cancelled),
        quotaExceeded: Boolean(data.quotaExceeded),
        error: typeof data.error === "string" ? data.error : undefined,
      })
      return
    }

    if (data.type !== "TILE_PRECACHE_PROGRESS" || !data.areaId) return
    const areaId = String(data.areaId)
    // Ignore late progress from a cancelled/timed-out batch (e.g. after a
    // reload + resume) so stale updates never overwrite the active run.
    const activeBatchId = currentBatchByArea.get(areaId)
    if (!activeBatchId) return
    if (data.batchId && String(data.batchId) !== activeBatchId) return
    const existing = jobs[areaId]
    if (existing?.finished && !data.finished) return
    const job: OfflineAreaJob = {
      areaId,
      done: Number(data.done) || 0,
      total: Number(data.total) || 0,
      failed: Number(data.failed) || 0,
      succeeded: Number(data.succeeded) || 0,
      bytes: Number(data.bytes) || 0,
      finished: Boolean(data.finished),
      cancelled: Boolean(data.cancelled),
      paused: Boolean(data.paused),
      error: isQuotaExceededMessage(data) ? "quota_exceeded" : null,
    }
    jobs = { ...jobs, [areaId]: job }
    notifyJobListeners()
  })
}

async function persistAreaPatch(
  areaId: string,
  patch: Partial<OfflineArea>
): Promise<void> {
  try {
    const areas = await loadOfflineAreas()
    const existing = areas.find((a) => a.id === areaId)
    if (!existing) return
    await saveOfflineArea({
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    })
    notifyAreaListeners()
  } catch {
    // Ignore persistence errors; progress remains in memory for this session.
  }
}

function postAndAwaitTileBatch(message: {
  areaId: string
  batchId: string
  urls: string[]
  concurrency: number
  base: TilePrecacheProgressBase
}): Promise<TileBatchResult | null> {
  return new Promise((resolve) => {
    const key = batchKey(message.areaId, message.batchId)
    let settled = false
    const finish = (result: TileBatchResult | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      pendingBatches.delete(key)
      if (currentBatchByArea.get(message.areaId) === message.batchId) {
        currentBatchByArea.delete(message.areaId)
      }
      resolve(result)
    }
    const timer = window.setTimeout(() => finish(null), BATCH_TIMEOUT_MS)
    currentBatchByArea.set(message.areaId, message.batchId)
    pendingBatches.set(key, { resolve: finish })
    void postTilePrecacheBatch(message)
      .then((posted) => {
        if (!posted) finish(null)
      })
      .catch(() => finish(null))
  })
}

async function runOfflineAreaJob(params: {
  areaId: string
  urls: string[]
  startCursor: number
  initialSucceeded: number
  initialFailed: number
}): Promise<void> {
  const { areaId, urls, initialSucceeded, initialFailed } = params
  let cursor = params.startCursor
  let succeeded = initialSucceeded
  let failed = initialFailed
  let bytes = 0
  let cancelled = false
  let paused = false
  let error: OfflineAreaJob["error"] = null

  try {
    while (cursor < urls.length) {
      const run = activeRuns.get(areaId)
      if (!run || run.cancelRequested) {
        cancelled = true
        paused = true
        break
      }

      const batch = urls.slice(cursor, cursor + OFFLINE_TILE_BATCH_SIZE)
      const batchId = `${Date.now().toString(36)}-${cursor}-${Math.random()
        .toString(36)
        .slice(2, 8)}`
      const base: TilePrecacheProgressBase = {
        done: cursor,
        total: urls.length,
        succeeded,
        failed,
        bytes,
      }
      const result = await postAndAwaitTileBatch({
        areaId,
        batchId,
        urls: batch,
        concurrency: OFFLINE_TILE_CONCURRENCY,
        base,
      })

      if (!result) {
        // The Service Worker did not answer (timeout / terminated). Keep the
        // already cached tiles and let the user resume from the saved cursor.
        paused = true
        void postCancelTilePrecache(areaId)
        break
      }

      const processed = result.succeeded + result.failed
      succeeded += result.succeeded
      failed += result.failed
      bytes += result.bytes
      cursor += processed

      if (result.cancelled || activeRuns.get(areaId)?.cancelRequested) {
        cancelled = true
        paused = true
        break
      }
      if (result.quotaExceeded) {
        paused = true
        error = "quota_exceeded"
        break
      }
      if (processed === 0) {
        paused = true
        break
      }
      if (result.error && processed < batch.length) {
        paused = true
        break
      }

      if (cursor < urls.length) {
        await persistAreaPatch(areaId, {
          downloaded_tiles: succeeded,
          download_cursor: cursor,
          download_state: "downloading",
        })
      }
      updateJob(areaId, {
        done: cursor,
        total: urls.length,
        succeeded,
        failed,
        bytes,
        finished: false,
        cancelled: false,
        paused: false,
        error: null,
      })
    }

    const completed = cursor >= urls.length && !paused && !cancelled
    if (completed) {
      await persistAreaPatch(areaId, {
        downloaded_tiles: succeeded,
        download_cursor: urls.length,
        download_state: "complete",
      })
      updateJob(areaId, {
        done: urls.length,
        total: urls.length,
        succeeded,
        failed,
        bytes,
        finished: true,
        cancelled: false,
        paused: false,
        error: null,
      })
    } else {
      await persistAreaPatch(areaId, {
        downloaded_tiles: succeeded,
        download_cursor: cursor,
        download_state: "paused",
      })
      updateJob(areaId, {
        done: cursor,
        total: urls.length,
        succeeded,
        failed,
        bytes,
        finished: true,
        cancelled,
        paused: true,
        error,
      })
    }
  } catch {
    await persistAreaPatch(areaId, {
      downloaded_tiles: succeeded,
      download_cursor: cursor,
      download_state: "paused",
    })
    updateJob(areaId, {
      done: cursor,
      total: urls.length,
      succeeded,
      failed,
      bytes,
      finished: true,
      cancelled: false,
      paused: true,
      error: null,
    })
  } finally {
    activeRuns.delete(areaId)
    runPromises.delete(areaId)
  }
}

export async function startOfflineAreaDownload(
  input: OfflineArea
): Promise<StartOfflineAreaResult> {
  ensureOfflineAreaListener()
  if (Object.values(jobs).some((job) => !job.finished)) {
    return { ok: false, error: "busy" }
  }
  const zoom = clampZoomRange(input.minZoom, input.maxZoom)
  const urlTemplate =
    getDownloadableTileTemplate(input.styleId) ?? input.urlTemplate
  if (!urlTemplate) return { ok: false, error: "no_tiles" }
  const urls = enumerateAreaTileUrls(
    input.bounds,
    zoom.minZoom,
    zoom.maxZoom,
    urlTemplate
  )
  if (urls.length === 0) return { ok: false, error: "no_tiles" }
  if (urls.length > OFFLINE_AREA_MAX_TILES)
    return { ok: false, error: "too_many_tiles" }
  const worker = await getActiveServiceWorker()
  if (!worker) return { ok: false, error: "service_worker_unavailable" }

  const storedCursor =
    typeof input.download_cursor === "number" &&
    Number.isFinite(input.download_cursor)
      ? Math.max(
          0,
          Math.min(urls.length, Math.floor(input.download_cursor))
        )
      : 0
  const resumableState =
    input.download_state === "paused" ||
    input.download_state === "downloading"
  const canResume =
    resumableState &&
    input.tileCount === urls.length &&
    storedCursor > 0 &&
    storedCursor < urls.length
  const startCursor = canResume ? storedCursor : 0
  const startedSucceeded = canResume
    ? Math.min(
        startCursor,
        Math.max(0, Math.floor(input.downloaded_tiles ?? 0))
      )
    : 0
  const startedFailed = Math.max(0, startCursor - startedSucceeded)

  const now = new Date().toISOString()
  const area: OfflineArea = {
    ...input,
    minZoom: zoom.minZoom,
    maxZoom: zoom.maxZoom,
    tileCount: urls.length,
    urlTemplate,
    created_at: input.created_at || now,
    updated_at: now,
    downloaded_tiles: startedSucceeded,
    download_cursor: startCursor,
    download_state: "downloading",
  }
  await saveOfflineArea(area)
  jobs = {
    ...jobs,
    [area.id]: {
      areaId: area.id,
      done: startCursor,
      total: urls.length,
      failed: startedFailed,
      succeeded: startedSucceeded,
      bytes: 0,
      finished: false,
      cancelled: false,
      paused: false,
      error: null,
    },
  }
  notifyJobListeners()
  notifyAreaListeners()

  const begun = await postBeginTilePrecache(area.id)
  if (!begun) {
    const nextJobs = { ...jobs }
    delete nextJobs[area.id]
    jobs = nextJobs
    notifyJobListeners()
    await persistAreaPatch(area.id, {
      download_cursor: storedCursor,
      download_state: "paused",
    })
    return { ok: false, error: "service_worker_unavailable" }
  }

  activeRuns.set(area.id, { cancelRequested: false })
  const runPromise = runOfflineAreaJob({
    areaId: area.id,
    urls,
    startCursor,
    initialSucceeded: startedSucceeded,
    initialFailed: startedFailed,
  })
  runPromises.set(area.id, runPromise)
  void runPromise
  return { ok: true, area }
}

export async function cancelOfflineAreaDownload(areaId: string): Promise<void> {
  ensureOfflineAreaListener()
  const run = activeRuns.get(areaId)
  if (run) run.cancelRequested = true
  await postCancelTilePrecache(areaId)
}

/**
 * Deletes a saved area and removes its tile URLs from the tile cache unless
 * another saved area still needs them.
 */
export async function deleteOfflineAreaAndTiles(
  areaId: string
): Promise<boolean> {
  ensureOfflineAreaListener()
  const run = activeRuns.get(areaId)
  if (run) {
    run.cancelRequested = true
    await postCancelTilePrecache(areaId)
    const runningPromise = runPromises.get(areaId)
    if (runningPromise) {
      await Promise.race([
        runningPromise,
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, DELETE_WAIT_MS)
        }),
      ])
    }
  }
  const areas = await loadOfflineAreas()
  const target = areas.find((a) => a.id === areaId)
  if (!target) return false
  const otherUrls = new Set<string>()
  for (const other of areas) {
    if (other.id === areaId) continue
    try {
      for (const tile of tilesForBounds(
        other.bounds,
        other.minZoom,
        other.maxZoom
      )) {
        otherUrls.add(primaryTileUrl(other.urlTemplate, tile.z, tile.x, tile.y))
      }
    } catch {
      // Ignore malformed stored areas
    }
  }
  const toDelete: string[] = []
  try {
    for (const tile of tilesForBounds(
      target.bounds,
      target.minZoom,
      target.maxZoom
    )) {
      const url = primaryTileUrl(
        target.urlTemplate,
        tile.z,
        tile.x,
        tile.y
      )
      if (!otherUrls.has(url)) toDelete.push(url)
    }
  } catch {
    // Ignore malformed target area
  }
  await deleteOfflineAreaRecord(areaId)
  if (jobs[areaId]) {
    const nextJobs = { ...jobs }
    delete nextJobs[areaId]
    jobs = nextJobs
    notifyJobListeners()
  }
  notifyAreaListeners()
  await postDeleteTileCacheUrls(toDelete)
  return true
}
