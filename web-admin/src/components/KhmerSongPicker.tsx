import { useEffect, useRef, useState } from "react"
import {
  CheckCircle2,
  Link2,
  Music2,
  Pencil,
  Play,
  Square,
  Upload,
  X,
} from "lucide-react"
import { api } from "@/api/client"
import type { Locale } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { t } from "@/lib/i18n"
import {
  encodeSongWithTitle,
  extractSongTitle,
  stripSongTitleFragment,
  TRAILER_SONG_PRESETS,
  TrailerAudioPlayer,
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
const UPLOADED_OPTION_PREFIX = "uploaded:"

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
  const [uploading, setUploading] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [customMode, setCustomMode] = useState(false)
  const [showRawUrl, setShowRawUrl] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [pendingName, setPendingName] = useState("")
  const [uploadedTracks, setUploadedTracks] = useState<UploadedAudioEntry[]>(
    () => loadUploadedAudioHistory()
  )
  const playerRef = useRef<TrailerAudioPlayer | null>(null)

  useEffect(() => {
    let cancelled = false
    void api.listUploadedAudio().then((remote) => {
      if (cancelled) return
      setUploadedTracks((prev) =>
        mergeUploadedAudioTracks(remote, mergeUploadedAudioTracks(prev, loadUploadedAudioHistory()))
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

  // Update live preview track if user switches song while previewing
  useEffect(() => {
    if (!previewing) return
    if (!playerRef.current) {
      playerRef.current = new TrailerAudioPlayer()
    }
    playerRef.current.play(value || "khmer_roneat", false)
  }, [previewing, value])

  const togglePreview = () => {
    if (!playerRef.current) {
      playerRef.current = new TrailerAudioPlayer()
    }
    if (previewing) {
      playerRef.current.stop()
      setPreviewing(false)
    } else {
      playerRef.current.play(value || "khmer_roneat", false)
      setPreviewing(true)
    }
  }

  const isPreset = TRAILER_SONG_PRESETS.some((p) => p.id === value)
  const isCustomValue = Boolean(value) && !isPreset
  const showCustom = customMode || isCustomValue
  const cleanCustomUrl = stripSongTitleFragment(value)
  const isUploadedStorageUrl =
    cleanCustomUrl.startsWith("/media/") ||
    cleanCustomUrl.startsWith("https://firebasestorage.googleapis.com/")
  const songTitle = extractSongTitle(value)
  const effectiveTitle = cleanCustomUrl ? songTitle : pendingName
  const matchedUploadedIdx = cleanCustomUrl
    ? uploadedTracks.findIndex((tr) => tr.url === cleanCustomUrl)
    : -1
  const matchedUploaded =
    matchedUploadedIdx >= 0 ? uploadedTracks[matchedUploadedIdx] : null

  const selectValue =
    !value && !customMode
      ? "auto"
      : isPreset
        ? value
        : matchedUploaded
          ? `${UPLOADED_OPTION_PREFIX}${matchedUploaded.url}`
          : "custom"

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
    onChange(encodeSongWithTitle(cleanCustomUrl, nextTitle))
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          <Music2 className="size-3.5 text-blue-500" />
          {t(locale, "khmerSongLabel")}
        </span>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <Select
            disabled={disabled}
            value={selectValue}
            onValueChange={(v) => {
              setUploadError(null)
              if (!v || v === "auto") {
                setCustomMode(false)
                setShowRawUrl(false)
                setPendingName("")
                onChange("")
              } else if (v === "custom") {
                setCustomMode(true)
                if (!value || isPreset || matchedUploaded) {
                  setPendingName("")
                  onChange("")
                }
              } else if (v.startsWith(UPLOADED_OPTION_PREFIX)) {
                const pickedUrl = v.slice(UPLOADED_OPTION_PREFIX.length)
                const picked = uploadedTracks.find((tr) => tr.url === pickedUrl)
                setCustomMode(true)
                setShowRawUrl(false)
                setPendingName("")
                onChange(
                  picked?.title
                    ? encodeSongWithTitle(picked.url, picked.title)
                    : pickedUrl
                )
              } else {
                setCustomMode(false)
                setShowRawUrl(false)
                setPendingName("")
                onChange(v)
              }
            }}
          >
            <SelectTrigger className="h-8 min-w-36 flex-1 text-xs">
              <SelectValue>
                <span className="truncate">
                  {(() => {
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
                    const found = TRAILER_SONG_PRESETS.find(
                      (p) => p.id === value
                    )
                    if (found)
                      return locale === "km" ? found.labelKm : found.labelEn
                    return t(locale, "khmerSongCustom")
                  })()}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t(locale, "khmerSongAuto")}</SelectItem>
              {TRAILER_SONG_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {locale === "km" ? p.labelKm : p.labelEn}
                </SelectItem>
              ))}
              {uploadedTracks.length > 0 && (
                <>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectLabel className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                      {t(locale, "previouslyUploadedMp3s")}
                    </SelectLabel>
                    {uploadedTracks.map((track, idx) => (
                      <SelectItem
                        key={track.url}
                        value={`${UPLOADED_OPTION_PREFIX}${track.url}`}
                      >
                        <Music2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate">
                          {formatUploadedAudioLabel(
                            track,
                            t(locale, "uploadedMp3Untitled"),
                            idx
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </>
              )}
              <SelectSeparator />
              <SelectItem value="custom">
                {t(locale, "khmerSongCustomOption")}
              </SelectItem>
            </SelectContent>
          </Select>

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
            variant={previewing ? "default" : "outline"}
            disabled={disabled}
            onClick={togglePreview}
            className="h-8 shrink-0 gap-1 rounded-full px-2.5 text-[11px]"
            title={t(locale, "previewSong")}
          >
            {previewing ? (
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

      {showCustom && (
        <div className="space-y-1.5 rounded-xl border border-border/60 bg-background/60 p-2">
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
                  setPendingName("")
                  setShowRawUrl(false)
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
                  nameToKeep && nextUrl.trim()
                    ? encodeSongWithTitle(nextUrl, nameToKeep)
                    : nextUrl
                )
              }}
              placeholder={t(locale, "mp3UrlPlaceholder")}
              className="h-8 text-base sm:text-xs"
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

          {!cleanCustomUrl && uploadedTracks.length > 0 && (
            <div className="space-y-1 pt-0.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                {t(locale, "uploadedMp3QuickPick")}
              </p>
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                {uploadedTracks.map((track, idx) => (
                  <button
                    key={track.url}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setUploadError(null)
                      setShowRawUrl(false)
                      setPendingName("")
                      onChange(
                        track.title
                          ? encodeSongWithTitle(track.url, track.title)
                          : track.url
                      )
                    }}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground shadow-2xs transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/10"
                  >
                    <Music2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="max-w-44 truncate">
                      {formatUploadedAudioLabel(
                        track,
                        t(locale, "uploadedMp3Untitled"),
                        idx
                      )}
                    </span>
                  </button>
                ))}
              </div>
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
