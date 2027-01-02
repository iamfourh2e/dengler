import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { Play, Scissors, Square } from "lucide-react"
import type { Locale } from "@/api/types"
import { AudioEqualizerIcon } from "@/components/AudioEqualizerIcon"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import { formatClipTimeSec } from "@/lib/reels-audio"

const CLIP_DURATION_OPTIONS = [0, 15, 20, 30] as const
const MIN_CLIP_SEC = 3
const WAVE_BARS = [
  28, 46, 72, 58, 86, 40, 64, 92, 52, 74, 34, 68, 88, 48, 76, 60, 94, 42, 66,
  80, 50, 70, 38, 84, 62, 90, 44, 72, 56, 82, 36, 68, 76, 48, 88, 54, 70, 42,
  62, 50,
] as const

type DragMode = "start" | "end" | "move"

interface DragSession {
  mode: DragMode
  originX: number
  initialStart: number
  initialEnd: number
  rectLeft: number
  rectWidth: number
  latestStart: number
  latestEnd: number
}

interface AudioClipTrimmerProps {
  locale: Locale
  totalSec: number
  startSec: number
  durationSec: number
  isPlaying: boolean
  playbackTimeSec: number | null
  disabled?: boolean
  onClipChange: (nextStartSec: number, nextDurationSec: number) => void
  onTogglePreview: () => void
  onSeekPreview: (sec: number) => void
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

/** Interactive dual-handle (start/end dots) Reels audio hook cutter with live auditioning. */
export function AudioClipTrimmer({
  locale,
  totalSec,
  startSec,
  durationSec,
  isPlaying,
  playbackTimeSec,
  disabled = false,
  onClipChange,
  onTogglePreview,
  onSeekPreview,
}: AudioClipTrimmerProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragSession | null>(null)
  const [activeHandle, setActiveHandle] = useState<DragMode | null>(null)

  const effectiveTotal = Math.max(
    MIN_CLIP_SEC + 1,
    totalSec > 0 ? totalSec : 180
  )
  const isFull = durationSec <= 0
  const displayStart = isFull
    ? 0
    : clamp(startSec, 0, Math.max(0, effectiveTotal - MIN_CLIP_SEC))
  const displayEnd = isFull
    ? effectiveTotal
    : clamp(
        displayStart + durationSec,
        Math.min(effectiveTotal, displayStart + MIN_CLIP_SEC),
        effectiveTotal
      )
  const displayDur = Math.max(1, displayEnd - displayStart)

  const leftPct = (displayStart / effectiveTotal) * 100
  const rightPct = (displayEnd / effectiveTotal) * 100
  const widthPct = Math.max(2, rightPct - leftPct)
  const playheadPct =
    isPlaying && playbackTimeSec !== null
      ? clamp((playbackTimeSec / effectiveTotal) * 100, 0, 100)
      : null

  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const pointerSec = Math.round(
        clamp(
          ((e.clientX - drag.rectLeft) / Math.max(1, drag.rectWidth)) *
            effectiveTotal,
          0,
          effectiveTotal
        )
      )
      if (drag.mode === "start") {
        const nextStart = clamp(
          pointerSec,
          0,
          Math.max(0, drag.initialEnd - MIN_CLIP_SEC)
        )
        const nextDur = Math.max(MIN_CLIP_SEC, drag.initialEnd - nextStart)
        drag.latestStart = nextStart
        drag.latestEnd = nextStart + nextDur
        onClipChange(nextStart, nextDur)
      } else if (drag.mode === "end") {
        const nextEnd = clamp(
          pointerSec,
          Math.min(effectiveTotal, drag.initialStart + MIN_CLIP_SEC),
          effectiveTotal
        )
        const nextDur = Math.max(MIN_CLIP_SEC, nextEnd - drag.initialStart)
        drag.latestStart = drag.initialStart
        drag.latestEnd = drag.initialStart + nextDur
        onClipChange(drag.initialStart, nextDur)
      } else {
        const deltaSec =
          ((e.clientX - drag.originX) / Math.max(1, drag.rectWidth)) *
          effectiveTotal
        const winDur = Math.max(MIN_CLIP_SEC, drag.initialEnd - drag.initialStart)
        const nextStart = clamp(
          Math.round(drag.initialStart + deltaSec),
          0,
          Math.max(0, effectiveTotal - winDur)
        )
        drag.latestStart = nextStart
        drag.latestEnd = nextStart + winDur
        onClipChange(nextStart, winDur)
      }
    }

    const onWindowUp = () => {
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      setActiveHandle(null)
      if (isPlaying) {
        if (drag.mode === "end") {
          onSeekPreview(Math.max(drag.latestStart, drag.latestEnd - 3))
        } else {
          onSeekPreview(drag.latestStart)
        }
      }
    }

    window.addEventListener("pointermove", onWindowMove)
    window.addEventListener("pointerup", onWindowUp)
    window.addEventListener("pointercancel", onWindowUp)
    return () => {
      window.removeEventListener("pointermove", onWindowMove)
      window.removeEventListener("pointerup", onWindowUp)
      window.removeEventListener("pointercancel", onWindowUp)
    }
  }, [effectiveTotal, isPlaying, onClipChange, onSeekPreview])

  const beginDrag = (mode: DragMode, e: ReactPointerEvent) => {
    if (disabled || !trackRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const rect = trackRef.current.getBoundingClientRect()
    dragRef.current = {
      mode,
      originX: e.clientX,
      initialStart: displayStart,
      initialEnd: displayEnd,
      rectLeft: rect.left,
      rectWidth: rect.width,
      latestStart: displayStart,
      latestEnd: displayEnd,
    }
    setActiveHandle(mode)
  }

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || !trackRef.current) return
    const rect = trackRef.current.getBoundingClientRect()
    const clickedSec = Math.round(
      clamp(
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * effectiveTotal,
        0,
        effectiveTotal
      )
    )
    if (isFull) {
      if (isPlaying) {
        onSeekPreview(clickedSec)
      }
      return
    }
    const maxStart = Math.max(0, effectiveTotal - displayDur)
    const nextStart = clamp(
      Math.round(clickedSec - displayDur / 2),
      0,
      maxStart
    )
    onClipChange(nextStart, displayDur)
    if (isPlaying) {
      onSeekPreview(nextStart)
    }
  }

  const handleKeyAdjust = (
    edge: "start" | "end",
    e: KeyboardEvent<HTMLButtonElement>
  ) => {
    if (disabled) return
    const step = e.shiftKey ? 5 : 1
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    e.preventDefault()
    const delta = e.key === "ArrowLeft" ? -step : step
    if (edge === "start") {
      const nextStart = clamp(
        displayStart + delta,
        0,
        Math.max(0, displayEnd - MIN_CLIP_SEC)
      )
      onClipChange(nextStart, Math.max(MIN_CLIP_SEC, displayEnd - nextStart))
    } else {
      const nextEnd = clamp(
        displayEnd + delta,
        Math.min(effectiveTotal, displayStart + MIN_CLIP_SEC),
        effectiveTotal
      )
      onClipChange(displayStart, Math.max(MIN_CLIP_SEC, nextEnd - displayStart))
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border/50 bg-muted/35 p-2.5">
      {/* Header + Preset Duration Pills */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <Scissors className="size-3 text-blue-500" />
          {t(locale, "musicClipSectionTitle")}
        </span>
        <div className="flex items-center gap-1">
          {CLIP_DURATION_OPTIONS.map((sec) => {
            const active = durationSec === sec
            return (
              <button
                key={sec}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (sec === 0) {
                    onClipChange(0, 0)
                    if (isPlaying) onSeekPreview(0)
                    return
                  }
                  const clampedStart = Math.min(
                    displayStart,
                    Math.max(0, effectiveTotal - sec)
                  )
                  onClipChange(clampedStart, sec)
                  if (isPlaying) onSeekPreview(clampedStart)
                }}
                className={`cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition ${
                  active
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "border border-border/70 bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {sec === 0 ? t(locale, "musicClipFull") : `${sec}s`}
              </button>
            )
          })}
        </div>
      </div>

      {/* Interactive Dual-Dot Waveform Timeline */}
      <div className="px-2 pt-3 pb-0.5">
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          className="relative h-10 w-full cursor-pointer select-none touch-none rounded-md border border-border/60 bg-background/85 px-1"
        >
          {/* Waveform Bars */}
          <div className="pointer-events-none flex h-full w-full items-center justify-between gap-[2px]">
            {WAVE_BARS.map((heightPct, idx) => {
              const barPct = ((idx + 0.5) / WAVE_BARS.length) * 100
              const inRange = barPct >= leftPct && barPct <= rightPct
              const passed =
                playheadPct !== null && inRange && barPct <= playheadPct
              return (
                <span
                  key={idx}
                  style={{ height: `${heightPct}%` }}
                  className={`w-1 flex-1 rounded-full transition-colors ${
                    passed
                      ? "bg-blue-600 dark:bg-blue-400"
                      : inRange
                        ? "bg-blue-500/55 dark:bg-blue-400/50"
                        : "bg-muted-foreground/20"
                  }`}
                />
              )
            })}
          </div>

          {/* Highlighted Cut Window (draggable horizontally when clipped) */}
          <div
            onPointerDown={(e) => {
              if (!isFull) {
                beginDrag("move", e)
              }
            }}
            style={{
              left: `${leftPct}%`,
              width: `${widthPct}%`,
            }}
            className={`absolute inset-y-0 rounded-sm border-y-2 transition-colors ${
              isFull
                ? "border-blue-500/45 bg-blue-500/5"
                : activeHandle === "move"
                  ? "cursor-grabbing border-blue-600 bg-blue-500/18"
                  : "cursor-grab border-blue-600 bg-blue-500/12"
            }`}
          />

          {/* Live Playhead Indicator */}
          {playheadPct !== null && (
            <div
              style={{ left: `${playheadPct}%` }}
              className="pointer-events-none absolute inset-y-0 z-10 -translate-x-1/2"
            >
              <div className="h-full w-0.5 bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.8)]" />
              <span className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rounded-full bg-amber-500 ring-1 ring-white" />
            </div>
          )}

          {/* Start Handle Dot (ដើម) */}
          <button
            type="button"
            role="slider"
            disabled={disabled}
            aria-label={t(locale, "musicClipStart")}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, displayEnd - MIN_CLIP_SEC)}
            aria-valuenow={displayStart}
            onPointerDown={(e) => beginDrag("start", e)}
            onKeyDown={(e) => handleKeyAdjust("start", e)}
            style={{ left: `${leftPct}%` }}
            className="group absolute inset-y-0 z-20 flex w-6 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center focus:outline-none"
          >
            <span className="pointer-events-none absolute -top-4 rounded bg-blue-600 px-1 py-0 text-[9px] font-semibold text-white shadow-xs">
              {formatClipTimeSec(displayStart)}
            </span>
            <span className="h-full w-[2px] bg-blue-600" />
            <span
              className={`absolute size-4 rounded-full border-2 border-blue-600 bg-white shadow-md transition-transform group-focus-visible:ring-2 group-focus-visible:ring-blue-400 ${
                activeHandle === "start" ? "scale-125" : "group-hover:scale-110"
              }`}
            >
              <span className="absolute inset-1 rounded-full bg-blue-600" />
            </span>
          </button>

          {/* End Handle Dot (ចុង) */}
          <button
            type="button"
            role="slider"
            disabled={disabled}
            aria-label={t(locale, "musicClipEnd")}
            aria-valuemin={Math.min(effectiveTotal, displayStart + MIN_CLIP_SEC)}
            aria-valuemax={effectiveTotal}
            aria-valuenow={displayEnd}
            onPointerDown={(e) => beginDrag("end", e)}
            onKeyDown={(e) => handleKeyAdjust("end", e)}
            style={{ left: `${rightPct}%` }}
            className="group absolute inset-y-0 z-20 flex w-6 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center focus:outline-none"
          >
            <span className="pointer-events-none absolute -top-4 rounded bg-emerald-600 px-1 py-0 text-[9px] font-semibold text-white shadow-xs">
              {formatClipTimeSec(displayEnd)}
            </span>
            <span className="h-full w-[2px] bg-emerald-600" />
            <span
              className={`absolute size-4 rounded-full border-2 border-emerald-600 bg-white shadow-md transition-transform group-focus-visible:ring-2 group-focus-visible:ring-emerald-400 ${
                activeHandle === "end" ? "scale-125" : "group-hover:scale-110"
              }`}
            >
              <span className="absolute inset-1 rounded-full bg-emerald-600" />
            </span>
          </button>
        </div>
      </div>

      {/* Start/End Readout + Audition Listen Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!isPlaying) {
                onTogglePreview()
                return
              }
              onSeekPreview(displayStart)
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-blue-500/12 px-2 py-0.5 font-medium text-blue-700 dark:text-blue-300"
            title={t(locale, "musicClipStart")}
          >
            <span className="size-1.5 rounded-full bg-blue-600" />
            <span>{t(locale, "musicClipStart")}</span>
            <span className="font-mono font-semibold">
              {formatClipTimeSec(displayStart)}
            </span>
          </button>

          <span className="text-muted-foreground">→</span>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!isPlaying) {
                onTogglePreview()
                return
              }
              onSeekPreview(Math.max(displayStart, displayEnd - 3))
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300"
            title={t(locale, "musicClipEnd")}
          >
            <span className="size-1.5 rounded-full bg-emerald-600" />
            <span>{t(locale, "musicClipEnd")}</span>
            <span className="font-mono font-semibold">
              {formatClipTimeSec(displayEnd)}
            </span>
          </button>

          <span className="font-mono text-[10.5px] text-muted-foreground">
            ({isFull ? t(locale, "musicClipFull") : `${displayDur}s`})
            {totalSec > 0 ? ` / ${formatClipTimeSec(totalSec)}` : ""}
          </span>

          {isPlaying && playbackTimeSec !== null && (
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
              <AudioEqualizerIcon playing className="size-3" />
              {formatClipTimeSec(playbackTimeSec)}
            </span>
          )}
        </div>

        <Button
          type="button"
          size="xs"
          variant={isPlaying ? "default" : "secondary"}
          disabled={disabled}
          onClick={onTogglePreview}
          className="h-7 shrink-0 gap-1 rounded-full px-2.5 text-[11px] font-semibold"
        >
          {isPlaying ? (
            <>
              <Square className="size-3 fill-current" />
              <span>{t(locale, "stop")}</span>
            </>
          ) : (
            <>
              <Play className="size-3 fill-current" />
              <span>{t(locale, "musicClipPreview")}</span>
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
