import { useEffect, useRef, useState } from "react"
import { Music2, Play, Square, Upload } from "lucide-react"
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

export function KhmerSongPicker({
  value,
  onChange,
  locale = "en",
  disabled = false,
  onError,
}: KhmerSongPickerProps) {
  const [uploading, setUploading] = useState(false)
  const [previewing, setPreviewing] = useState(false)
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

  const selectValue = !value
    ? "auto"
    : TRAILER_SONG_PRESETS.some((p) => p.id === value)
      ? value
      : "custom"

  const isCustom = value.startsWith("http") || value.startsWith("/media/")

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          <Music2 className="size-3.5 text-blue-500" />
          {locale === "km" ? "បទចម្រៀងខ្មែរ (Reels):" : "Khmer Song (Reels):"}
        </span>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Select
            disabled={disabled}
            value={selectValue}
            onValueChange={(v) => {
              if (!v || v === "auto") {
                onChange("")
              } else if (v === "custom") {
                if (!value || TRAILER_SONG_PRESETS.some((p) => p.id === value)) {
                  onChange("https://")
                }
              } else {
                onChange(v)
              }
            }}
          >
            <SelectTrigger className="h-8 min-w-0 flex-1 text-xs">
              <SelectValue>
                {(() => {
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

      {isCustom && (
        <div className="flex items-center gap-2">
          <Input
            disabled={disabled}
            value={value === "https://" ? "" : value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              locale === "km"
                ? "ដាក់តំណ MP3 បទខ្មែរ ឬ Upload ខាងស្តាំ..."
                : "Paste Khmer MP3 URL or upload..."
            }
            className="h-8 flex-1 text-xs"
          />
          <label
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-medium shadow-xs hover:bg-muted ${
              disabled || uploading ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <Upload className="size-3" />
            <span>{uploading ? "..." : locale === "km" ? "Upload MP3" : "Upload"}</span>
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg"
              disabled={disabled || uploading}
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setUploading(true)
                try {
                  const res = await api.uploadPublicMedia(file)
                  onChange(res.url)
                } catch (err) {
                  onError?.(err instanceof Error ? err.message : "Audio upload failed")
                } finally {
                  setUploading(false)
                  e.target.value = ""
                }
              }}
            />
          </label>
        </div>
      )}
    </div>
  )
}
