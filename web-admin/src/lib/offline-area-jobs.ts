import {
  OFFLINE_AREA_MAX_TILES,
  OFFLINE_TILE_CONCURRENCY,
  clampZoomRange,
  areaTileUrls,
  deleteOfflineAreaRecord,
  enumerateAreaTileUrls,
  getActiveServiceWorker,
  getDownloadableTileTemplate,
  loadOfflineAreas,
  postCancelTilePrecache,
  postDeleteTileCacheUrls,
  postTilePrecache,
  saveOfflineArea,
  type OfflineArea,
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
}

export type StartOfflineAreaResult =
  | { ok: true; area: OfflineArea }
  | {
      ok: false
      error: "too_many_tiles" | "service_worker_unavailable" | "no_tiles"
    }

let jobs: Record<string, OfflineAreaJob> = {}
const jobListeners = new Set<() => void>()
const areasListeners = new Set<() => void>()
const finalizedJobs = new Set<string>()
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

async function persistFinishedJob(job: OfflineAreaJob): Promise<void> {
  const key = `${job.areaId}:${job.finished}:${job.succeeded}:${job.cancelled}`
  if (finalizedJobs.has(key)) return
  finalizedJobs.add(key)
  try {
    const areas = await loadOfflineAreas()
    const existing = areas.find((a) => a.id === job.areaId)
    if (!existing) return
    await saveOfflineArea({
      ...existing,
      downloaded_tiles: job.succeeded,
      updated_at: new Date().toISOString(),
    })
    notifyAreaListeners()
  } catch {
    // Ignore persistence errors for finished jobs
  }
}

/**
 * Attaches a single window-level listener for precache progress messages.
 * Progress messages are sent to the window that started the download, so keep
 * this listener registered before posting PRECACHE_TILES.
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
          done?: number
          total?: number
          failed?: number
          succeeded?: number
          bytes?: number
          finished?: boolean
          cancelled?: boolean
        }
      | null
      | undefined
    if (!data || data.type !== "TILE_PRECACHE_PROGRESS" || !data.areaId) return
    const areaId = String(data.areaId)
    const job: OfflineAreaJob = {
      areaId,
      done: Number(data.done) || 0,
      total: Number(data.total) || 0,
      failed: Number(data.failed) || 0,
      succeeded: Number(data.succeeded) || 0,
      bytes: Number(data.bytes) || 0,
      finished: Boolean(data.finished),
      cancelled: Boolean(data.cancelled),
    }
    jobs = { ...jobs, [areaId]: job }
    notifyJobListeners()
    if (job.finished) {
      void persistFinishedJob(job)
    }
  })
}

export async function startOfflineAreaDownload(
  input: OfflineArea
): Promise<StartOfflineAreaResult> {
  ensureOfflineAreaListener()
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

  const now = new Date().toISOString()
  const area: OfflineArea = {
    ...input,
    minZoom: zoom.minZoom,
    maxZoom: zoom.maxZoom,
    tileCount: urls.length,
    urlTemplate,
    created_at: input.created_at || now,
    updated_at: now,
    downloaded_tiles: 0,
  }
  await saveOfflineArea(area)
  jobs = {
    ...jobs,
    [area.id]: {
      areaId: area.id,
      done: 0,
      total: urls.length,
      failed: 0,
      succeeded: 0,
      bytes: 0,
      finished: false,
      cancelled: false,
    },
  }
  notifyJobListeners()
  notifyAreaListeners()
  const posted = await postTilePrecache({
    areaId: area.id,
    urls,
    concurrency: OFFLINE_TILE_CONCURRENCY,
  })
  if (!posted) {
    const nextJobs = { ...jobs }
    delete nextJobs[area.id]
    jobs = nextJobs
    notifyJobListeners()
    return { ok: false, error: "service_worker_unavailable" }
  }
  return { ok: true, area }
}

export async function cancelOfflineAreaDownload(areaId: string): Promise<void> {
  ensureOfflineAreaListener()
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
  const areas = await loadOfflineAreas()
  const target = areas.find((a) => a.id === areaId)
  if (!target) return false
  const running = jobs[areaId]
  if (running && !running.finished) {
    await postCancelTilePrecache(areaId)
  }
  const otherUrls = new Set<string>()
  for (const other of areas) {
    if (other.id === areaId) continue
    try {
      for (const url of areaTileUrls(other)) otherUrls.add(url)
    } catch {
      // Ignore malformed stored areas
    }
  }
  let targetUrls: string[]
  try {
    targetUrls = areaTileUrls(target)
  } catch {
    targetUrls = []
  }
  const toDelete = targetUrls.filter((url) => !otherUrls.has(url))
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
