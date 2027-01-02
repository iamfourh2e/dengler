export interface UploadedAudioEntry {
  url: string
  title: string
  content_type?: string
  source_name?: string
  created_at?: string
  usage_count?: number
}

const FRAGMENT_PREFIXES = ["#name=", "#start=", "#dur="] as const
const UPLOADED_AUDIO_HISTORY_KEY = "dengler_uploaded_mp3_history"
const MAX_UPLOADED_AUDIO_HISTORY = 50

function findSongFragmentIndex(songValue: string): number {
  let minIdx = -1
  for (const prefix of FRAGMENT_PREFIXES) {
    const idx = songValue.indexOf(prefix)
    if (idx >= 0 && (minIdx < 0 || idx < minIdx)) {
      minIdx = idx
    }
  }
  return minIdx
}

export function stripSongTitleFragment(songValue: string): string {
  const idx = findSongFragmentIndex(songValue)
  return idx >= 0 ? songValue.slice(0, idx) : songValue
}

function parseSongFragmentParams(songValue: string): URLSearchParams | null {
  const idx = findSongFragmentIndex(songValue)
  if (idx < 0) return null
  return new URLSearchParams(songValue.slice(idx + 1))
}

export function extractSongClipRange(songValue: string | undefined): {
  startSec: number
  durationSec: number
} {
  const val = (songValue ?? "").trim()
  if (!val) return { startSec: 0, durationSec: 0 }
  const params = parseSongFragmentParams(val)
  if (!params) return { startSec: 0, durationSec: 0 }
  const rawStart = Number(params.get("start") ?? 0)
  const rawDur = Number(params.get("dur") ?? 0)
  return {
    startSec: Number.isFinite(rawStart) && rawStart > 0 ? Math.floor(rawStart) : 0,
    durationSec: Number.isFinite(rawDur) && rawDur > 0 ? Math.floor(rawDur) : 0,
  }
}

export function encodeSongMetadata(
  rawUrlOrEncoded: string,
  opts: { title?: string; startSec?: number; durationSec?: number }
): string {
  const base = stripSongTitleFragment(rawUrlOrEncoded.trim())
  if (!base) return ""
  const cleanTitle = (opts.title ?? "").trim()
  const start = Math.max(0, Math.floor(opts.startSec ?? 0))
  const dur = Math.max(0, Math.floor(opts.durationSec ?? 0))

  const parts: string[] = []
  if (cleanTitle) {
    parts.push(`name=${encodeURIComponent(cleanTitle)}`)
  }
  if (start > 0) {
    parts.push(`start=${start}`)
  }
  if (dur > 0) {
    parts.push(`dur=${dur}`)
  }
  return parts.length > 0 ? `${base}#${parts.join("&")}` : base
}

export function encodeSongWithTitle(url: string, title: string): string {
  const existingClip = extractSongClipRange(url)
  return encodeSongMetadata(url, {
    title,
    startSec: existingClip.startSec,
    durationSec: existingClip.durationSec,
  })
}

export function extractSongTitle(songValue: string | undefined): string {
  const val = (songValue ?? "").trim()
  if (!val) return ""
  const params = parseSongFragmentParams(val)
  const rawName = params?.get("name")?.trim()
  if (rawName) return rawName

  const cleanUrl = stripSongTitleFragment(val)
  try {
    const u = cleanUrl.startsWith("/")
      ? new URL(cleanUrl, "https://dengler.local")
      : new URL(cleanUrl)
    const seg = decodeURIComponent(
      u.pathname.split("/").filter(Boolean).pop() ?? ""
    )
    const leaf = seg.split("/").filter(Boolean).pop() ?? ""
    if (leaf && !/^sub-[0-9a-f-]+\.[a-z0-9]+$/i.test(leaf)) {
      return leaf
    }
  } catch {
    // ignore non-URL
  }
  return ""
}

export function formatClipTimeSec(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${mins}:${String(secs).padStart(2, "0")}`
}

export function formatSongClipBadge(songValue: string | undefined): string {
  const { startSec, durationSec } = extractSongClipRange(songValue)
  if (durationSec <= 0) return ""
  return `${formatClipTimeSec(startSec)}–${formatClipTimeSec(startSec + durationSec)} (${durationSec}s)`
}

export function isSelectableCustomAudioUrl(rawUrl: string): boolean {
  const clean = stripSongTitleFragment(rawUrl).trim()
  if (!clean || clean === "https://" || clean === "http://") return false
  return (
    clean.startsWith("/media/") ||
    clean.startsWith("https://") ||
    clean.startsWith("http://")
  )
}

export function loadUploadedAudioHistory(): UploadedAudioEntry[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(UPLOADED_AUDIO_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is UploadedAudioEntry =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as UploadedAudioEntry).url === "string" &&
        isSelectableCustomAudioUrl((item as UploadedAudioEntry).url)
    )
  } catch {
    return []
  }
}

export function rememberUploadedAudio(
  rawUrlOrEncoded: string,
  explicitTitle?: string,
  createdAt?: string
): UploadedAudioEntry[] {
  const cleanUrl = stripSongTitleFragment(rawUrlOrEncoded).trim()
  if (!isSelectableCustomAudioUrl(cleanUrl)) {
    return loadUploadedAudioHistory()
  }
  const title = (explicitTitle ?? extractSongTitle(rawUrlOrEncoded)).trim()
  const existing = loadUploadedAudioHistory()
  const prev = existing.find((item) => item.url === cleanUrl)
  const nextEntry: UploadedAudioEntry = {
    url: cleanUrl,
    title: title || prev?.title || "",
    content_type: prev?.content_type,
    source_name: prev?.source_name,
    usage_count: prev?.usage_count,
    created_at: createdAt || new Date().toISOString(),
  }
  const nextList = [
    nextEntry,
    ...existing.filter((item) => item.url !== cleanUrl),
  ].slice(0, MAX_UPLOADED_AUDIO_HISTORY)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        UPLOADED_AUDIO_HISTORY_KEY,
        JSON.stringify(nextList)
      )
    } catch {
      // ignore quota / storage errors
    }
  }
  return nextList
}

function parseTimestamp(iso: string | undefined): number {
  if (!iso) return 0
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

export function mergeUploadedAudioTracks(
  remote: UploadedAudioEntry[],
  local: UploadedAudioEntry[]
): UploadedAudioEntry[] {
  const byUrl = new Map<string, UploadedAudioEntry>()

  const upsert = (entry: UploadedAudioEntry) => {
    const cleanUrl = stripSongTitleFragment(entry.url).trim()
    if (!isSelectableCustomAudioUrl(cleanUrl)) return
    const nextTitle = (entry.title || extractSongTitle(entry.url)).trim()
    const prev = byUrl.get(cleanUrl)
    if (!prev) {
      byUrl.set(cleanUrl, {
        url: cleanUrl,
        title: nextTitle,
        content_type: entry.content_type,
        source_name: entry.source_name,
        created_at: entry.created_at,
        usage_count: entry.usage_count ?? 0,
      })
      return
    }
    const prevMs = parseTimestamp(prev.created_at)
    const nextMs = parseTimestamp(entry.created_at)
    const useNextTitle = Boolean(nextTitle) && (!prev.title || nextMs >= prevMs)
    byUrl.set(cleanUrl, {
      url: cleanUrl,
      title: useNextTitle ? nextTitle : prev.title,
      content_type: prev.content_type || entry.content_type,
      source_name: prev.source_name || entry.source_name,
      created_at: nextMs > prevMs ? entry.created_at : prev.created_at,
      usage_count: Math.max(prev.usage_count ?? 0, entry.usage_count ?? 0),
    })
  }

  for (const item of remote) upsert(item)
  for (const item of local) upsert(item)

  return Array.from(byUrl.values()).sort((a, b) => {
    const usageDiff = (b.usage_count ?? 0) - (a.usage_count ?? 0)
    if (usageDiff !== 0) return usageDiff
    const diff = parseTimestamp(b.created_at) - parseTimestamp(a.created_at)
    if (diff !== 0) return diff
    return a.url.localeCompare(b.url)
  })
}

export function formatUploadedAudioLabel(
  track: UploadedAudioEntry,
  untitledLabel: string,
  index = 0
): string {
  const title = track.title.trim()
  if (title) return title

  const derived = extractSongTitle(track.url)
  if (derived) return derived

  if (track.source_name?.trim()) {
    return `${untitledLabel} (${track.source_name.trim()})`
  }

  const ms = parseTimestamp(track.created_at)
  if (ms > 0) {
    const d = new Date(ms)
    const monthDay = `${d.getMonth() + 1}/${d.getDate()}`
    const hh = String(d.getHours()).padStart(2, "0")
    const mm = String(d.getMinutes()).padStart(2, "0")
    return `${untitledLabel} (${monthDay} ${hh}:${mm})`
  }

  return `${untitledLabel} #${index + 1}`
}
