import { useEffect, useMemo, useRef, useState } from "react"
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Flame,
  Link2,
  Music2,
  Pencil,
  Play,
  Scissors,
  Search,
  Square,
  Upload,
  X,
} from "lucide-react"
import { API_BASE, api } from "@/api/client"
import type { Locale } from "@/api/types"
import { AudioClipTrimmer } from "@/components/AudioClipTrimmer"
import { AudioEqualizerIcon } from "@/components/AudioEqualizerIcon"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { t } from "@/lib/i18n"
import {
  TRAILER_SONG_PRESETS,
  TrailerAudioPlayer,
  encodeSongMetadata,
  encodeSongWithTitle,
  extractSongClipRange,
  extractSongTitle,
  formatSongClipBadge,
  stripSongTitleFragment,
} from "@/lib/reels-audio"
import {
  formatUploadedAudioLabel,
  loadUploadedAudioHistory,
  mergeUploadedAudioTracks,
  rememberUploadedAudio,
  type UploadedAudioEntry,
} from "@/lib/uploaded-audio"

interface KhmerSongPickerProps {
  value: string
  onChange: (next: string) => void
  locale?: Locale
  disabled?: boolean
  onError?: (msg: string) => void
}

const MAX_AUDIO_BYTES = 50 * 1024 * 1024

type PickerTab = "popular" | "khmer" | "uploaded"

interface PickerTrackItem {
  id: string
  kind: "auto" | "preset" | "uploaded"
  value: string
  previewValue: string
  label: string
  subLabel?: string
  usageCount: number
  isClipShort?: boolean
}

function formatUploadedTitle(filename: string): string {
  return (
    filename.replace(/\.(mp3|m4a|wav|ogg|aac|flac)$/i, "").trim() || filename
  )
}

export function KhmerSongPicker({
  value,
  onChange,
  locale = "en",
  disabled = false,
  onError,
}: KhmerSongPickerProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<PickerTab>("popular")
  const [searchQuery, setSearchQuery] = useState("")
  const [uploading, setUploading] = useState(false)
  const [previewKey, setPreviewKey] = useState<string | null>(null)
  const [customMode, setCustomMode] = useState(false)
  const [showRawUrl, setShowRawUrl] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [pendingName, setPendingName] = useState("")
  const [audioMeta, setAudioMeta] = useState<{ url: string; sec: number }>({
    url: "",
    sec: 0,
  })
  const [playbackTimeSec, setPlaybackTimeSec] = useState<number | null>(null)
  const [presetUsage, setPresetUsage] = useState<Record<string, number>>({})
  const [uploadedTracks, setUploadedTracks] = useState<UploadedAudioEntry[]>(
    () => loadUploadedAudioHistory()
  )
  const playerRef = useRef<TrailerAudioPlayer | null>(null)

  const ensurePlayer = () => {
    if (!playerRef.current) {
      const p = new TrailerAudioPlayer()
      p.setProgressListener((sec) => setPlaybackTimeSec(sec))
      playerRef.current = p
    }
    return playerRef.current
  }

  const refreshLibrary = () => {
    void api.getAudioLibrary().then((lib) => {
      setPresetUsage(lib.preset_usage)
      setUploadedTracks((prev) =>
        mergeUploadedAudioTracks(
          lib.tracks,
          mergeUploadedAudioTracks(prev, loadUploadedAudioHistory())
        )
      )
    })
  }

  useEffect(() => {
    let cancelled = false
    void api.getAudioLibrary().then((lib) => {
      if (cancelled) return
      setPresetUsage(lib.preset_usage)
      setUploadedTracks((prev) =>
        mergeUploadedAudioTracks(
          lib.tracks,
          mergeUploadedAudioTracks(prev, loadUploadedAudioHistory())
        )
      )
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      playerRef.current?.dispose()
      playerRef.current = null
    }
  }, [])

  const isPreset = TRAILER_SONG_PRESETS.some((p) => p.id === value)
  const isCustomValue = Boolean(value) && !isPreset
  const showCustom = customMode || isCustomValue
  const cleanCustomUrl = stripSongTitleFragment(value)
  const isUploadedStorageUrl =
    cleanCustomUrl.startsWith("/media/") ||
    cleanCustomUrl.startsWith("https://firebasestorage.googleapis.com/")
  const songTitle = extractSongTitle(value)
  const effectiveTitle = cleanCustomUrl ? songTitle : pendingName
  const { startSec, durationSec } = extractSongClipRange(value)
  const clipBadge = formatSongClipBadge(value)
  const audioTotalSec = audioMeta.url === cleanCustomUrl ? audioMeta.sec : 0

  // Probe total audio duration for the selected MP3 so the start/end handles know its bounds.
  useEffect(() => {
    if (!cleanCustomUrl || cleanCustomUrl === "https://") {
      return
    }
    let cancelled = false
    const src = cleanCustomUrl.startsWith("/media/")
      ? `${API_BASE}${cleanCustomUrl}`
      : cleanCustomUrl
    const probe = new Audio()
    probe.preload = "metadata"
    const onMeta = () => {
      if (cancelled) return
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioMeta({ url: cleanCustomUrl, sec: Math.floor(probe.duration) })
      }
    }
    probe.addEventListener("loadedmetadata", onMeta)
    probe.src = src
    return () => {
      cancelled = true
      probe.removeEventListener("loadedmetadata", onMeta)
      probe.src = ""
    }
  }, [cleanCustomUrl])

  const stopPreview = () => {
    playerRef.current?.stop()
    setPreviewKey(null)
    setPlaybackTimeSec(null)
  }

  const togglePreviewFor = (key: string, songTarget: string) => {
    const player = ensurePlayer()
    if (previewKey === key) {
      stopPreview()
      return
    }
    setPlaybackTimeSec(null)
    player.play(songTarget || "khmer_roneat", false)
    setPreviewKey(key)
  }

  const handleSeekPreview = (sec: number) => {
    const player = ensurePlayer()
    if (previewKey !== "current") {
      player.play(value || "khmer_roneat", false)
      setPreviewKey("current")
    }
    player.seekTo(sec)
  }

  // Keep active preview synced if user edits clip start/duration or selects another track.
  useEffect(() => {
    if (previewKey !== "current") return
    const player = ensurePlayer()
    player.play(value || "khmer_roneat", false)
  }, [previewKey, value])

  const matchedUploadedIdx = cleanCustomUrl
    ? uploadedTracks.findIndex((tr) => tr.url === cleanCustomUrl)
    : -1
  const matchedUploaded =
    matchedUploadedIdx >= 0 ? uploadedTracks[matchedUploadedIdx] : null

  const currentDisplayLabel = (() => {
    if (showCustom) {
      if (effectiveTitle) return effectiveTitle
      if (matchedUploaded) {
        return formatUploadedAudioLabel(
          matchedUploaded,
          t(locale, "uploadedMp3Untitled"),
          matchedUploadedIdx
        )
      }
      return t(locale, "khmerSongCustom")
    }
    if (!value) {
      return t(locale, "khmerSongAuto")
    }
    const found = TRAILER_SONG_PRESETS.find((p) => p.id === value)
    if (found) return locale === "km" ? found.labelKm : found.labelEn
    return t(locale, "khmerSongCustom")
  })()

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadError(null)
    if (file.size > MAX_AUDIO_BYTES) {
      const msg = t(locale, "audioFileTooLarge")
      setUploadError(msg)
      onError?.(msg)
      return
    }
    setUploading(true)
    setCustomMode(true)
    setShowRawUrl(false)
    try {
      const fallbackTitle = formatUploadedTitle(file.name)
      const res = await api.uploadPublicMedia(file, fallbackTitle)
      const nextTitle = (res.title || fallbackTitle).trim()
      const savedHistory = rememberUploadedAudio(res.url, nextTitle)
      setUploadedTracks((prev) => mergeUploadedAudioTracks(prev, savedHistory))
      setPendingName("")
      onChange(encodeSongWithTitle(res.url, nextTitle))
      refreshLibrary()
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t(locale, "audioUploadFailed")
      setUploadError(msg)
      onError?.(msg)
    } finally {
      setUploading(false)
    }
  }

  const handleSongNameChange = (nextTitle: string) => {
    if (!cleanCustomUrl) {
      setPendingName(nextTitle)
      return
    }
    const savedHistory = rememberUploadedAudio(cleanCustomUrl, nextTitle)
    setUploadedTracks((prev) => mergeUploadedAudioTracks(prev, savedHistory))
    onChange(
      encodeSongMetadata(cleanCustomUrl, {
        title: nextTitle,
        startSec,
        durationSec,
      })
    )
  }

  const effectiveAudioTotalSec = audioTotalSec > 0 ? audioTotalSec : 180

  const handleClipChange = (nextStartSec: number, nextDurationSec: number) => {
    if (!cleanCustomUrl) return
    const clampedDur = Math.max(0, Math.floor(nextDurationSec))
    const maxStart =
      clampedDur > 0
        ? Math.max(0, effectiveAudioTotalSec - clampedDur)
        : 0
    const clampedStart =
      clampedDur === 0
        ? 0
        : Math.max(0, Math.min(Math.floor(nextStartSec), maxStart))
    onChange(
      encodeSongMetadata(cleanCustomUrl, {
        title: effectiveTitle,
        startSec: clampedStart,
        durationSec: clampedDur,
      })
    )
  }

  const presetItems = useMemo<PickerTrackItem[]>(() => {
    return TRAILER_SONG_PRESETS.map((p) => ({
      id: p.id,
      kind: "preset",
      value: p.id,
      previewValue: p.id,
      label: locale === "km" ? p.labelKm : p.labelEn,
      subLabel: locale === "km" ? p.labelEn : p.labelKm,
      usageCount: presetUsage[p.id] ?? 0,
      isClipShort: true,
    }))
  }, [locale, presetUsage])

  const uploadedItems = useMemo<PickerTrackItem[]>(() => {
    return uploadedTracks.map((tr, idx) => {
      const encoded = tr.title
        ? encodeSongWithTitle(tr.url, tr.title)
        : tr.url
      return {
        id: `uploaded:${tr.url}`,
        kind: "uploaded",
        value: encoded,
        previewValue: encoded,
        label: formatUploadedAudioLabel(
          tr,
          t(locale, "uploadedMp3Untitled"),
          idx
        ),
        subLabel: tr.source_name || undefined,
        usageCount: tr.usage_count ?? 0,
      }
    })
  }, [locale, uploadedTracks])

  const popularItems = useMemo<PickerTrackItem[]>(() => {
    const combined = [...uploadedItems, ...presetItems]
    return combined.sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount
      // Prioritize real uploaded MP3s when usage counts tie at > 0 or newest
      if (a.kind !== b.kind) return a.kind === "uploaded" ? -1 : 1
      return 0
    })
  }, [presetItems, uploadedItems])

  const visibleTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base =
      activeTab === "popular"
        ? popularItems
        : activeTab === "khmer"
          ? presetItems
          : uploadedItems
    if (!q) return base
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subLabel && item.subLabel.toLowerCase().includes(q))
    )
  }, [activeTab, popularItems, presetItems, searchQuery, uploadedItems])

  const isTrackSelected = (track: PickerTrackItem) => {
    if (track.kind === "auto") return !value && !customMode
    if (track.kind === "preset") return value === track.value
    return Boolean(cleanCustomUrl) && stripSongTitleFragment(track.value) === cleanCustomUrl
  }

  const selectTrack = (track: PickerTrackItem) => {
    setUploadError(null)
    if (track.kind === "auto") {
      setCustomMode(false)
      setShowRawUrl(false)
      setPendingName("")
      onChange("")
    } else if (track.kind === "preset") {
      setCustomMode(false)
      setShowRawUrl(false)
      setPendingName("")
      onChange(track.value)
    } else {
      setCustomMode(true)
      setShowRawUrl(false)
      setPendingName("")
      onChange(track.value)
    }
    setPickerOpen(false)
    if (previewKey && previewKey !== "current") {
      stopPreview()
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          <Music2 className="size-3.5 text-blue-500" />
          {t(locale, "khmerSongLabel")}
        </span>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setPickerOpen(true)
              refreshLibrary()
            }}
            className="flex h-8 min-w-44 flex-1 cursor-pointer items-center justify-between gap-2 rounded-full border border-border/80 bg-input/50 px-3 text-left text-xs font-medium transition hover:bg-muted/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate">{currentDisplayLabel}</span>
              {clipBadge && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-300">
                  <Scissors className="size-2.5" />
                  {durationSec}s
                </span>
              )}
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </button>

          <label
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 text-[11px] font-medium shadow-xs hover:bg-muted ${
              disabled || uploading ? "pointer-events-none opacity-50" : ""
            }`}
            title={t(locale, "uploadMp3File")}
          >
            <Upload className="size-3" />
            <span>
              {uploading ? t(locale, "uploading") : t(locale, "uploadMp3")}
            </span>
            <input
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg"
              disabled={disabled || uploading}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                void handleFileUpload(file)
                e.target.value = ""
              }}
            />
          </label>

          <Button
            type="button"
            size="sm"
            variant={previewKey === "current" ? "default" : "outline"}
            disabled={disabled}
            onClick={() =>
              togglePreviewFor("current", value || "khmer_roneat")
            }
            className="h-8 shrink-0 gap-1 rounded-full px-2.5 text-[11px]"
            title={t(locale, "previewSong")}
          >
            {previewKey === "current" ? (
              <>
                <Square className="size-3 fill-current" />
                <span>{t(locale, "stop")}</span>
              </>
            ) : (
              <>
                <Play className="size-3 fill-current" />
                <span>{t(locale, "listen")}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Music Picker Sheet / Dialog */}
      <Dialog
        open={pickerOpen}
        onOpenChange={(nextOpen) => {
          setPickerOpen(nextOpen)
          if (!nextOpen && previewKey && previewKey !== "current") {
            stopPreview()
          }
        }}
      >
        <DialogContent className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:max-w-lg sm:p-5">
          <DialogHeader className="pr-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Music2 className="size-4 text-blue-500" />
              {t(locale, "musicPickerTitle")}
            </DialogTitle>
          </DialogHeader>

          {/* Search + Upload shortcut */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(locale, "musicSearchPlaceholder")}
                className="h-9 rounded-full pl-8 text-base sm:text-xs"
              />
            </div>
            <label
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-blue-600 px-3 text-xs font-semibold text-white shadow-xs hover:bg-blue-500 ${
                uploading ? "pointer-events-none opacity-60" : ""
              }`}
            >
              <Upload className="size-3.5" />
              <span>
                {uploading ? t(locale, "uploading") : t(locale, "uploadMp3")}
              </span>
              <input
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.ogg"
                disabled={uploading}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  void handleFileUpload(file)
                  e.target.value = ""
                }}
              />
            </label>
          </div>

          {/* Category Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
            {(
              [
                {
                  id: "popular",
                  label: t(locale, "musicTabPopular"),
                  icon: Flame,
                },
                {
                  id: "khmer",
                  label: t(locale, "musicTabKhmer"),
                  icon: Music2,
                },
                {
                  id: "uploaded",
                  label: `${t(locale, "musicTabUploaded")} (${uploadedTracks.length})`,
                  icon: Upload,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex cursor-pointer items-center justify-center gap-1 rounded-full px-2 py-1.5 text-xs font-semibold transition ${
                  activeTab === id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon
                  className={`size-3 shrink-0 ${id === "popular" && activeTab === "popular" ? "text-orange-500" : ""}`}
                />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {/* Track List */}
          <div className="-mx-1 flex-1 space-y-1.5 overflow-y-auto px-1">
            {activeTab !== "uploaded" && !searchQuery.trim() && (
              <button
                type="button"
                onClick={() =>
                  selectTrack({
                    id: "auto",
                    kind: "auto",
                    value: "",
                    previewValue: "khmer_roneat",
                    label: t(locale, "khmerSongAuto"),
                    usageCount: 0,
                  })
                }
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition ${
                  !value && !customMode
                    ? "border-blue-500/50 bg-blue-500/10"
                    : "border-border/60 bg-background hover:bg-muted/60"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">
                    {t(locale, "khmerSongAuto")}
                  </p>
                </div>
                {!value && !customMode && (
                  <Check className="size-4 shrink-0 text-blue-600" />
                )}
              </button>
            )}

            {visibleTracks.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-muted-foreground">
                <Music2 className="size-7 opacity-40" />
                <p>{t(locale, "musicNoResults")}</p>
              </div>
            ) : (
              visibleTracks.map((track) => {
                const selected = isTrackSelected(track)
                const isPreviewing = previewKey === track.id
                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-2 rounded-2xl border px-2.5 py-2 transition ${
                      selected
                        ? "border-blue-500/50 bg-blue-500/10"
                        : "border-border/60 bg-background hover:bg-muted/50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        togglePreviewFor(track.id, track.previewValue)
                      }
                      aria-label={
                        isPreviewing ? t(locale, "stop") : t(locale, "listen")
                      }
                      className={`flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
                        isPreviewing
                          ? "bg-blue-600 text-white shadow-xs"
                          : "bg-muted text-foreground hover:bg-muted/80"
                      }`}
                    >
                      {isPreviewing ? (
                        <Square className="size-3.5 fill-current" />
                      ) : (
                        <Play className="size-3.5 translate-x-0.5 fill-current" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectTrack(track)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        {isPreviewing && (
                          <AudioEqualizerIcon
                            playing
                            className="size-3.5 shrink-0 text-blue-500"
                          />
                        )}
                        <p className="truncate text-xs font-semibold text-foreground">
                          {track.label}
                        </p>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                        {track.usageCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 font-medium text-orange-600 dark:text-orange-400">
                            <Flame className="size-2.5" />
                            {t(locale, "musicUsesCount", {
                              n: track.usageCount,
                            })}
                          </span>
                        )}
                        {track.kind === "uploaded" && (
                          <span className="rounded-full bg-emerald-500/12 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                            MP3
                          </span>
                        )}
                        {track.subLabel && (
                          <span className="truncate">{track.subLabel}</span>
                        )}
                      </div>
                    </button>

                    <Button
                      type="button"
                      size="xs"
                      variant={selected ? "default" : "outline"}
                      className="h-7 shrink-0 rounded-full px-2.5 text-[11px]"
                      onClick={() => selectTrack(track)}
                    >
                      {selected ? (
                        <>
                          <Check className="mr-1 size-3" />
                          {t(locale, "musicSelected")}
                        </>
                      ) : (
                        t(locale, "choose")
                      )}
                    </Button>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer: Paste custom MP3 URL option */}
          <div className="flex items-center justify-between border-t border-border/60 pt-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 rounded-full px-3 text-xs text-muted-foreground"
              onClick={() => {
                setCustomMode(true)
                setShowRawUrl(true)
                if (!value || isPreset || matchedUploaded) {
                  setPendingName("")
                  onChange("")
                }
                setPickerOpen(false)
              }}
            >
              <Link2 className="mr-1.5 size-3.5" />
              {t(locale, "musicPasteCustomUrl")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full px-4 text-xs"
              onClick={() => setPickerOpen(false)}
            >
              {t(locale, "close")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {showCustom && (
        <div className="space-y-2 rounded-xl border border-border/60 bg-background/60 p-2.5">
          {/* Editable MP3 / Song Name */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Pencil className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-muted-foreground" />
              <Input
                disabled={disabled}
                value={effectiveTitle}
                onChange={(e) => handleSongNameChange(e.target.value)}
                placeholder={t(locale, "mp3SongNamePlaceholder")}
                className="h-8 pl-7 text-base sm:text-xs"
              />
            </div>

            {isUploadedStorageUrl && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => setShowRawUrl((v) => !v)}
                className="h-8 shrink-0 rounded-full px-2 text-[11px] text-muted-foreground"
                title={t(locale, "showEditUrl")}
              >
                <Link2 className="size-3.5" />
              </Button>
            )}

            {value && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={disabled}
                className="size-8 shrink-0 rounded-full"
                aria-label={t(locale, "clearSong")}
                onClick={() => {
                  stopPreview()
                  setPendingName("")
                  setShowRawUrl(false)
                  setCustomMode(false)
                  setUploadError(null)
                  onChange("")
                }}
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>

          {/* MP3 URL field (always visible for external URLs; toggleable for uploaded files) */}
          {(!isUploadedStorageUrl || showRawUrl) && (
            <Input
              disabled={disabled}
              value={cleanCustomUrl === "https://" ? "" : cleanCustomUrl}
              onChange={(e) => {
                setUploadError(null)
                const nextUrl = e.target.value
                const nameToKeep = effectiveTitle.trim()
                onChange(
                  nextUrl.trim()
                    ? encodeSongMetadata(nextUrl, {
                        title: nameToKeep,
                        startSec,
                        durationSec,
                      })
                    : ""
                )
              }}
              placeholder={t(locale, "mp3UrlPlaceholder")}
              className="h-8 text-base sm:text-xs"
            />
          )}

          {/* Short Clip Trim (Dual Start/End Dots + Live Auditioning) */}
          {cleanCustomUrl && cleanCustomUrl !== "https://" && (
            <AudioClipTrimmer
              locale={locale}
              totalSec={audioTotalSec}
              startSec={startSec}
              durationSec={durationSec}
              isPlaying={previewKey === "current"}
              playbackTimeSec={playbackTimeSec}
              disabled={disabled}
              onClipChange={handleClipChange}
              onTogglePreview={() =>
                togglePreviewFor("current", value || "khmer_roneat")
              }
              onSeekPreview={handleSeekPreview}
            />
          )}

          {isUploadedStorageUrl && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3 shrink-0" />
              <span className="max-w-60 truncate">
                {effectiveTitle ||
                  (matchedUploaded
                    ? formatUploadedAudioLabel(
                        matchedUploaded,
                        t(locale, "uploadedMp3Untitled"),
                        matchedUploadedIdx
                      )
                    : t(locale, "mp3UploadedEnterName"))}
              </span>
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <p className="text-[11px] font-medium text-destructive">
          {uploadError}
        </p>
      )}
    </div>
  )
}
