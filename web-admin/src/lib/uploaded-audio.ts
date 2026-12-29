export interface UploadedAudioEntry {
  url: string
  title: string
  content_type?: string
  source_name?: string
  created_at?: string
}

const SONG_NAME_HASH_PREFIX = "#name="
const UPLOADED_AUDIO_HISTORY_KEY = "dengler_uploaded_mp3_history"
const MAX_UPLOADED_AUDIO_HISTORY = 50

export function stripSongTitleFragment(songValue: string): string {
  const idx = songValue.indexOf(SONG_NAME_HASH_PREFIX)
  return idx >= 0 ? songValue.slice(0, idx) : songValue
}

export function encodeSongWithTitle(url: string, title: string): string {
  const base = stripSongTitleFragment(url.trim())
  const cleanTitle = title.trim()
  if (!base || !cleanTitle) return base
  return `${base}${SONG_NAME_HASH_PREFIX}${encodeURIComponent(cleanTitle)}`
}

export function extractSongTitle(songValue: string | undefined): string {
  const val = (songValue ?? "").trim()
  if (!val) return ""
  const hashIdx = val.indexOf(SONG_NAME_HASH_PREFIX)
  if (hashIdx >= 0) {
    const rawTitle = val.slice(hashIdx + SONG_NAME_HASH_PREFIX.length)
    try {
      const decoded = decodeURIComponent(rawTitle).trim()
      if (decoded) return decoded
    } catch {
      if (rawTitle.trim()) return rawTitle.trim()
    }
  }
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
  const title = (
    explicitTitle ?? extractSongTitle(rawUrlOrEncoded)
  ).trim()
  const existing = loadUploadedAudioHistory()
  const prev = existing.find((item) => item.url === cleanUrl)
  const nextEntry: UploadedAudioEntry = {
    url: cleanUrl,
    title: title || prev?.title || "",
    content_type: prev?.content_type,
    source_name: prev?.source_name,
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
      })
      return
    }
    const prevMs = parseTimestamp(prev.created_at)
    const nextMs = parseTimestamp(entry.created_at)
    const useNextTitle =
      Boolean(nextTitle) && (!prev.title || nextMs >= prevMs)
    byUrl.set(cleanUrl, {
      url: cleanUrl,
      title: useNextTitle ? nextTitle : prev.title,
      content_type: prev.content_type || entry.content_type,
      source_name: prev.source_name || entry.source_name,
      created_at: nextMs > prevMs ? entry.created_at : prev.created_at,
    })
  }

  for (const item of remote) upsert(item)
  for (const item of local) upsert(item)

  return Array.from(byUrl.values()).sort((a, b) => {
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
