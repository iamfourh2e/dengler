import { useEffect, useRef, useState } from "react"
import { CheckCircle2, Music2, Play, Square, Upload, X } from "lucide-react"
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
import { TRAILER_SONG_PRESETS, TrailerAudioPlayer } from "@/lib/reels-audio"

interface KhmerSongPickerProps {
  value: string
  onChange: (next: string) => void
  locale?: Locale
  disabled?: boolean
  onError?: (msg: string) => void
}

const MAX_AUDIO_BYTES = 50 * 1024 * 1024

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
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadedName, setUploadedName] = useState<string | null>(null)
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
      const msg = locale === "km" ? "ឯកសារ MP3 ធំជាង 50MB" : "Audio file exceeds 50 MB limit"
      setUploadError(msg)
      onError?.(msg)
      return
    }
    setUploading(true)
    setCustomMode(true)
    try {
      const res = await api.uploadPublicMedia(file)
      onChange(res.url)
      setUploadedName(file.name)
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
                setUploadedName(null)
                onChange("")
              } else if (v === "custom") {
                setCustomMode(true)
                if (!value || isPreset) {
                  onChange("")
                }
              } else {
                setCustomMode(false)
                setUploadedName(null)
                onChange(v)
              }
            }}
          >
            <SelectTrigger className="h-8 min-w-0 flex-1 text-xs">
              <SelectValue>
                {(() => {
                  if (showCustom) {
                    return locale === "km" ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)" : "Custom Khmer Song"
                  }
                  if (!value) {
                    return locale === "km"
                      ? "ស្វ័យប្រវត្តិ (រនាតឯក — មន្តស្នេហ៍អង្គរ)"
                      : "Auto (Angkor Roneat)"
                  }
                  const found = TRAILER_SONG_PRESETS.find((p) => p.id === value)
                  if (found) return locale === "km" ? found.labelKm : found.labelEn
                  return locale === "km" ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)" : "Custom Khmer Song"
                })()}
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
                : locale === "km"
                  ? "Upload MP3"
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
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Input
              disabled={disabled}
              value={value === "https://" ? "" : value}
              onChange={(e) => {
                setUploadError(null)
                setUploadedName(null)
                onChange(e.target.value)
              }}
              placeholder={
                locale === "km"
                  ? "ដាក់តំណ MP3 បទខ្មែរ ឬចុច Upload MP3 ខាងលើ..."
                  : "Paste Khmer MP3 URL or click Upload MP3 above..."
              }
              className="h-8 flex-1 text-base sm:text-xs"
            />
            {value && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={disabled}
                className="size-8 shrink-0 rounded-full"
                aria-label={locale === "km" ? "សម្អាតតំណភ្លេង" : "Clear song URL"}
                onClick={() => {
                  setUploadedName(null)
                  setUploadError(null)
                  onChange("")
                }}
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>
          {(value.startsWith("/media/") ||
            value.startsWith("https://firebasestorage.googleapis.com/") ||
            Boolean(uploadedName)) && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3 shrink-0" />
              <span className="truncate max-w-[240px]">
                {uploadedName || (locale === "km" ? "បានផ្ទុកឯកសារសំឡេងរួចរាល់" : "Uploaded audio")}
              </span>
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <p className="text-[11px] font-medium text-destructive">{uploadError}</p>
      )}
    </div>
  )
}
