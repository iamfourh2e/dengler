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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  encodeSongWithTitle,
  extractSongTitle,
  stripSongTitleFragment,
  TRAILER_SONG_PRESETS,
  TrailerAudioPlayer,
} from "@/lib/reels-audio"

interface KhmerSongPickerProps {
  value: string
  onChange: (next: string) => void
  locale?: Locale
  disabled?: boolean
  onError?: (msg: string) => void
}

const MAX_AUDIO_BYTES = 50 * 1024 * 1024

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
  const playerRef = useRef<TrailerAudioPlayer | null>(null)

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

  const selectValue = showCustom
    ? "custom"
    : !value
      ? "auto"
      : isPreset
        ? value
        : "custom"

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadError(null)
    if (file.size > MAX_AUDIO_BYTES) {
      const msg =
        locale === "km"
          ? "ឯកសារ MP3 ធំជាង 50MB"
          : "Audio file exceeds 50 MB limit"
      setUploadError(msg)
      onError?.(msg)
      return
    }
    setUploading(true)
    setCustomMode(true)
    setShowRawUrl(false)
    try {
      const res = await api.uploadPublicMedia(file)
      const nextTitle = formatUploadedTitle(file.name)
      setPendingName("")
      onChange(encodeSongWithTitle(res.url, nextTitle))
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : locale === "km"
            ? "មិនអាចផ្ទុក MP3 បានទេ"
            : "Audio upload failed"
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
    onChange(encodeSongWithTitle(cleanCustomUrl, nextTitle))
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          <Music2 className="size-3.5 text-blue-500" />
          {locale === "km" ? "បទចម្រៀងខ្មែរ (Reels):" : "Khmer Song (Reels):"}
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
                if (!value || isPreset) {
                  onChange("")
                }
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
                      return locale === "km"
                        ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)"
                        : "Custom Khmer Song"
                    }
                    if (!value) {
                      return locale === "km"
                        ? "ស្វ័យប្រវត្តិ (រនាតឯក — មន្តស្នេហ៍អង្គរ)"
                        : "Auto (Angkor Roneat)"
                    }
                    const found = TRAILER_SONG_PRESETS.find(
                      (p) => p.id === value
                    )
                    if (found)
                      return locale === "km" ? found.labelKm : found.labelEn
                    return locale === "km"
                      ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)"
                      : "Custom Khmer Song"
                  })()}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                {locale === "km"
                  ? "ស្វ័យប្រវត្តិ (រនាតឯក — មន្តស្នេហ៍អង្គរ)"
                  : "Auto (Angkor Roneat)"}
              </SelectItem>
              {TRAILER_SONG_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {locale === "km" ? p.labelKm : p.labelEn}
                </SelectItem>
              ))}
              <SelectItem value="custom">
                {locale === "km"
                  ? "ជ្រើសបទផ្ទាល់ខ្លួន (Upload MP3 / URL)"
                  : "Custom Khmer Song (Upload MP3 / URL)"}
              </SelectItem>
            </SelectContent>
          </Select>

          <label
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 text-[11px] font-medium shadow-xs hover:bg-muted ${
              disabled || uploading ? "pointer-events-none opacity-50" : ""
            }`}
            title={locale === "km" ? "ផ្ទុកឯកសារ MP3" : "Upload MP3 file"}
          >
            <Upload className="size-3" />
            <span>
              {uploading
                ? locale === "km"
                  ? "កំពុងផ្ទុក..."
                  : "Uploading..."
                : "Upload MP3"}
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
            title={locale === "km" ? "ស្តាប់សាកល្បង" : "Preview song"}
          >
            {previewing ? (
              <>
                <Square className="size-3 fill-current" />
                <span>{locale === "km" ? "ឈប់" : "Stop"}</span>
              </>
            ) : (
              <>
                <Play className="size-3 fill-current" />
                <span>{locale === "km" ? "ស្តាប់" : "Listen"}</span>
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
                placeholder={
                  locale === "km"
                    ? "ឈ្មោះបទចម្រៀង MP3 (អាចកែបាន)..."
                    : "MP3 song name (editable)..."
                }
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
                title={locale === "km" ? "បង្ហាញ/កែតំណ URL" : "Show/edit URL"}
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
                aria-label={locale === "km" ? "សម្អាតបទចម្រៀង" : "Clear song"}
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
              placeholder={
                locale === "km"
                  ? "ដាក់តំណ MP3 បទខ្មែរ ឬចុច Upload MP3 ខាងលើ..."
                  : "Paste Khmer MP3 URL or click Upload MP3 above..."
              }
              className="h-8 text-base sm:text-xs"
            />
          )}

          {isUploadedStorageUrl && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3 shrink-0" />
              <span className="max-w-[240px] truncate">
                {effectiveTitle ||
                  (locale === "km"
                    ? "បានផ្ទុក MP3 រួចរាល់ (សូមបញ្ចូលឈ្មោះបទ)"
                    : "MP3 uploaded (enter song name above)")}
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
