import { API_BASE } from "@/api/client"
import type { Locale } from "@/api/types"
import { extractKeywordsFromNotes, formatKeywordsMetadata } from "./place-search"
import {
  encodeSongMetadata,
  encodeSongWithTitle,
  extractSongClipRange,
  extractSongTitle,
  formatClipTimeSec,
  formatSongClipBadge,
  stripSongTitleFragment,
} from "./uploaded-audio"

export {
  encodeSongMetadata,
  encodeSongWithTitle,
  extractSongClipRange,
  extractSongTitle,
  formatClipTimeSec,
  formatSongClipBadge,
  stripSongTitleFragment,
}

export type TrailerSongPresetId =
  | "khmer_roneat"
  | "khmer_romvong"
  | "khmer_saravan"
  | "khmer_kantrum"
  | "khmer_tro"
  | "khmer_khloy"
  | "khmer_acoustic"
  | "nature_waterfall"

export interface TrailerSongPreset {
  id: TrailerSongPresetId
  labelEn: string
  labelKm: string
  notesHz: number[]
  bassHz: number
  tempoMs: number
  wave: OscillatorType
  chhingBell?: boolean
}

export const TRAILER_SONG_PRESETS: TrailerSongPreset[] = [
  {
    id: "khmer_roneat",
    labelEn: "Angkor Roneat (Pinpeat)",
    labelKm: "រនាតឯក — មន្តស្នេហ៍អង្គរ",
    notesHz: [
      293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 493.88, 440.0, 369.99,
      440.0, 329.63, 293.66,
    ],
    bassHz: 146.83,
    tempoMs: 320,
    wave: "triangle",
    chhingBell: true,
  },
  {
    id: "khmer_romvong",
    labelEn: "Festive Khmer Romvong",
    labelKm: "រាំវង់ — សប្បាយស្រុកយើង",
    notesHz: [
      329.63, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 440.0, 392.0,
      329.63, 293.66,
    ],
    bassHz: 164.81,
    tempoMs: 280,
    wave: "triangle",
    chhingBell: true,
  },
  {
    id: "khmer_saravan",
    labelEn: "Lively Khmer Saravan",
    labelKm: "សារ៉ាវ៉ាន់ — លោតកម្សាន្ត",
    notesHz: [392.0, 440.0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0],
    bassHz: 196.0,
    tempoMs: 240,
    wave: "triangle",
    chhingBell: true,
  },
  {
    id: "khmer_kantrum",
    labelEn: "Joyful Kantrum Beat",
    labelKm: "កន្ទ្រឹម — តំបន់ភ្នំ និងស្រុកស្រែ",
    notesHz: [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23],
    bassHz: 146.83,
    tempoMs: 230,
    wave: "triangle",
    chhingBell: true,
  },
  {
    id: "khmer_tro",
    labelEn: "Mekong Sunset Tro",
    labelKm: "ទ្រខ្មែរ — ថ្ងៃលិចមាត់ទន្លេ",
    notesHz: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    bassHz: 130.81,
    tempoMs: 500,
    wave: "sine",
  },
  {
    id: "khmer_khloy",
    labelEn: "Countryside Khloy Flute",
    labelKm: "ខ្លុយខ្មែរ — វាលស្រែខៀវខ្ចី",
    notesHz: [392.0, 440.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0],
    bassHz: 196.0,
    tempoMs: 460,
    wave: "sine",
  },
  {
    id: "khmer_acoustic",
    labelEn: "Khmer Travel Acoustic",
    labelKm: "ភ្លេងអាគូស្ទិកខ្មែរ — ដំណើរកម្សាន្ត",
    notesHz: [261.63, 329.63, 392.0, 493.88, 523.25, 440.0, 392.0, 329.63],
    bassHz: 130.81,
    tempoMs: 420,
    wave: "triangle",
  },
  {
    id: "nature_waterfall",
    labelEn: "Waterfall & Forest Breeze",
    labelKm: "សំឡេងទឹកជ្រោះ និងព្រៃភ្នំ",
    notesHz: [174.61, 261.63, 329.63, 440.0, 523.25, 440.0, 329.63, 261.63],
    bassHz: 87.31,
    tempoMs: 640,
    wave: "sine",
  },
]

export function getTrailerSongLabel(
  songValue: string | undefined,
  locale: Locale
): string {
  const val = (songValue ?? "").trim()
  if (!val) {
    return locale === "km" ? "រនាតឯក — មន្តស្នេហ៍អង្គរ" : "Angkor Roneat"
  }
  const preset = TRAILER_SONG_PRESETS.find((p) => p.id === val)
  if (preset) {
    return locale === "km" ? preset.labelKm : preset.labelEn
  }
  const customTitle = extractSongTitle(val)
  if (customTitle) {
    return customTitle
  }
  if (
    val.startsWith("http://") ||
    val.startsWith("https://") ||
    val.startsWith("/media/")
  ) {
    return locale === "km" ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)" : "Custom Khmer Song"
  }
  return val
}

export function appendTrailerSongToNotes(notes: string, song: string): string {
  const cleanedLines = notes
    .split(/\r?\n/)
    .filter((line) => !/^Song\s*:/i.test(line.trim()))
  const trimmedSong = song.trim()
  if (trimmedSong && trimmedSong !== "https://") {
    cleanedLines.push(`Song: ${trimmedSong}`)
  }
  return cleanedLines.join("\n").trim()
}

export function extractTrailerSongFromNotes(notes: string | undefined): {
  song: string
  notesWithoutSong: string
} {
  if (!notes) return { song: "", notesWithoutSong: "" }
  let song = ""
  const kept: string[] = []
  for (const line of notes.split(/\r?\n/)) {
    const m = line.trim().match(/^Song\s*:\s*(.+)$/i)
    if (m) {
      song = m[1].trim()
    } else {
      kept.push(line)
    }
  }
  return { song, notesWithoutSong: kept.join("\n").trim() }
}

export interface ParsedSocialAndSongNotes {
  cleanNotes: string
  facebook: string
  youtube: string
  tiktok: string
  song: string
  keywords?: string
}

export function parseNotesMetadata(raw?: string): ParsedSocialAndSongNotes {
  if (!raw) {
    return {
      cleanNotes: "",
      facebook: "",
      youtube: "",
      tiktok: "",
      song: "",
      keywords: "",
    }
  }
  const { song, notesWithoutSong } = extractTrailerSongFromNotes(raw)
  const { keywords, notesWithoutKeywords } =
    extractKeywordsFromNotes(notesWithoutSong)
  let facebook = ""
  let youtube = ""
  let tiktok = ""
  const kept: string[] = []
  for (const line of notesWithoutKeywords.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (/^Facebook:\s*https?:\/\//i.test(trimmed)) {
      facebook = trimmed.replace(/^Facebook:\s*/i, "").trim()
    } else if (/^YouTube:\s*https?:\/\//i.test(trimmed)) {
      youtube = trimmed.replace(/^YouTube:\s*/i, "").trim()
    } else if (/^TikTok:\s*https?:\/\//i.test(trimmed)) {
      tiktok = trimmed.replace(/^TikTok:\s*/i, "").trim()
    } else {
      kept.push(line)
    }
  }
  return {
    cleanNotes: kept.join("\n").trim(),
    facebook,
    youtube,
    tiktok,
    song,
    keywords,
  }
}

export function composeNotesMetadata(input: ParsedSocialAndSongNotes): string {
  const norm = (u: string) => {
    const s = u.trim()
    if (!s || s === "https://") return ""
    return /^https?:\/\//i.test(s) ? s : `https://${s}`
  }
  const lines: string[] = []
  if (input.cleanNotes.trim()) lines.push(input.cleanNotes.trim())
  const fb = norm(input.facebook)
  const yt = norm(input.youtube)
  const tt = norm(input.tiktok)
  if (fb) lines.push(`Facebook: ${fb}`)
  if (yt) lines.push(`YouTube: ${yt}`)
  if (tt) lines.push(`TikTok: ${tt}`)
  const kw = formatKeywordsMetadata(input.keywords)
  if (kw) lines.push(`Keywords: ${kw}`)
  const song = input.song.trim()
  if (song && song !== "https://") lines.push(`Song: ${song}`)
  return lines.join("\n")
}

/** Multi-layer Web Audio + HTMLAudio Khmer trailer soundtrack player for Reels & Previews. */
export class TrailerAudioPlayer {
  private ctx: AudioContext | null = null
  private timer: number | null = null
  private htmlAudio: HTMLAudioElement | null = null
  private cleanAudioListeners: (() => void) | null = null
  private progressTimer: number | null = null
  private step = 0
  private activeKey = ""
  private activeMediaKey = ""
  private clipStartSec = 0
  private clipDurationSec = 0
  private paused = false
  private onProgressCb: ((currentTimeSec: number) => void) | null = null

  setProgressListener(cb: ((currentTimeSec: number) => void) | null): void {
    this.onProgressCb = cb
  }

  seekTo(timeSec: number): void {
    if (!this.htmlAudio) return
    const clamped = Math.max(0, timeSec)
    try {
      this.htmlAudio.currentTime = clamped
      this.onProgressCb?.(clamped)
    } catch {
      // ignore seek error before metadata ready
    }
  }

  private getEffectiveStartSec(audio: HTMLAudioElement): number {
    let start = this.clipStartSec
    if (start <= 0) return 0
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      if (start >= audio.duration - 1) {
        start = 0
      }
    }
    return start
  }

  private startProgressTicker(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer)
      this.progressTimer = null
    }
    this.progressTimer = window.setInterval(() => {
      if (this.htmlAudio && !this.htmlAudio.paused) {
        this.onProgressCb?.(this.htmlAudio.currentTime)
      }
    }, 80)
  }

  private stopProgressTicker(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer)
      this.progressTimer = null
    }
  }

  play(songValue: string | undefined, muted: boolean, contextKey?: string): void {
    if (muted) {
      this.pause()
      return
    }
    const target = (songValue ?? "").trim()
    const cleanTarget = stripSongTitleFragment(target)
    const { startSec, durationSec } = extractSongClipRange(target)
    const resolvedTarget =
      !cleanTarget || cleanTarget === "https://" ? "khmer_roneat" : cleanTarget
    const clipSig = durationSec > 0 ? `@${startSec}+${durationSec}` : ""
    const mediaKey = contextKey
      ? `${resolvedTarget}::${contextKey}`
      : resolvedTarget
    const trackKey = `${mediaKey}${clipSig}`

    // Fast in-place clip range update on the same active HTMLAudio element (no rebuffering flicker).
    if (this.activeMediaKey === mediaKey && this.htmlAudio) {
      const prevStart = this.clipStartSec
      const prevDur = this.clipDurationSec
      this.activeKey = trackKey
      this.clipStartSec = startSec
      this.clipDurationSec = durationSec

      const audio = this.htmlAudio
      const effectiveStart = this.getEffectiveStartSec(audio)
      if (durationSec > 0) {
        if (
          startSec !== prevStart ||
          prevDur === 0 ||
          audio.currentTime < effectiveStart - 0.2 ||
          audio.currentTime >= effectiveStart + durationSec
        ) {
          this.seekTo(effectiveStart)
        }
      } else if (prevDur > 0 && prevStart !== startSec) {
        this.seekTo(0)
      }

      if (this.paused || audio.paused) {
        this.paused = false
        this.startProgressTicker()
        void audio.play().catch(() => {
          if (this.htmlAudio === audio && !this.paused) {
            this.stopProgressTicker()
            this.htmlAudio = null
            this.startSynth(resolvedTarget, false)
          }
        })
      }
      return
    }

    if (this.activeKey === trackKey) {
      if (this.timer !== null) {
        return
      }
      if (this.paused) {
        this.paused = false
        this.startSynth(resolvedTarget, true)
        return
      }
    }

    this.stop()
    this.activeKey = trackKey
    this.activeMediaKey = mediaKey
    this.clipStartSec = startSec
    this.clipDurationSec = durationSec
    this.paused = false

    const isExternalOrMedia =
      resolvedTarget.startsWith("http://") ||
      resolvedTarget.startsWith("https://") ||
      resolvedTarget.startsWith("/media/")

    if (isExternalOrMedia) {
      const resolvedUrl = resolvedTarget.startsWith("/media/")
        ? `${API_BASE}${resolvedTarget}`
        : resolvedTarget
      const audio = new Audio(resolvedUrl)
      audio.loop = true
      audio.volume = 0.55

      const seekToClipStart = () => {
        const effectiveStart = this.getEffectiveStartSec(audio)
        if (effectiveStart > 0) {
          try {
            audio.currentTime = effectiveStart
          } catch {
            // ignore seek error before metadata ready
          }
        }
      }

      const onLoadedMetadata = () => {
        seekToClipStart()
      }
      const onTimeUpdate = () => {
        const effectiveStart = this.getEffectiveStartSec(audio)
        const dur = this.clipDurationSec
        if (dur > 0 && audio.currentTime >= effectiveStart + dur) {
          try {
            audio.currentTime = effectiveStart
          } catch {
            // ignore seek error
          }
        }
        this.onProgressCb?.(audio.currentTime)
      }
      const onEnded = () => {
        seekToClipStart()
        if (!this.paused) {
          void audio.play().catch(() => {})
        }
      }

      audio.addEventListener("loadedmetadata", onLoadedMetadata)
      audio.addEventListener("timeupdate", onTimeUpdate)
      audio.addEventListener("ended", onEnded)
      this.cleanAudioListeners = () => {
        audio.removeEventListener("loadedmetadata", onLoadedMetadata)
        audio.removeEventListener("timeupdate", onTimeUpdate)
        audio.removeEventListener("ended", onEnded)
      }

      this.htmlAudio = audio
      this.startProgressTicker()
      void audio.play().catch(() => {
        if (this.htmlAudio === audio && !this.paused) {
          this.stopProgressTicker()
          this.cleanAudioListeners?.()
          this.cleanAudioListeners = null
          this.htmlAudio = null
          this.startSynth("khmer_roneat", false)
        }
      })
      return
    }

    this.startSynth(resolvedTarget, false)
  }

  pause(): void {
    if (!this.activeKey) return
    this.paused = true
    this.stopProgressTicker()
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
    if (this.htmlAudio) {
      this.htmlAudio.pause()
    }
  }

  private startSynth(presetId: string, resumeStep = false): void {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return

    const preset =
      TRAILER_SONG_PRESETS.find((p) => p.id === presetId) ??
      TRAILER_SONG_PRESETS[0]
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {})
    }

    if (!resumeStep) {
      this.step = 0
    }
    const playStep = () => {
      if (!this.ctx || this.ctx.state !== "running") return
      const now = this.ctx.currentTime
      const idx = this.step
      const freq = preset.notesHz[idx % preset.notesHz.length]
      this.step++

      // 1. Lead Khmer melody voice
      const lead = this.ctx.createOscillator()
      const leadGain = this.ctx.createGain()
      lead.type = preset.wave
      lead.frequency.setValueAtTime(freq, now)
      leadGain.gain.setValueAtTime(0.0001, now)
      leadGain.gain.exponentialRampToValueAtTime(0.075, now + 0.035)
      leadGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + preset.tempoMs / 1000 + 0.34
      )
      lead.connect(leadGain)
      leadGain.connect(this.ctx.destination)
      lead.start(now)
      lead.stop(now + preset.tempoMs / 1000 + 0.38)

      // 2. Soft octave/fifth shimmer on every 2nd beat
      if (idx % 2 === 0) {
        const harm = this.ctx.createOscillator()
        const harmGain = this.ctx.createGain()
        harm.type = "sine"
        harm.frequency.setValueAtTime(freq * 1.5, now + 0.04)
        harmGain.gain.setValueAtTime(0.0001, now + 0.04)
        harmGain.gain.exponentialRampToValueAtTime(0.025, now + 0.09)
        harmGain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + preset.tempoMs / 1000 + 0.42
        )
        harm.connect(harmGain)
        harmGain.connect(this.ctx.destination)
        harm.start(now + 0.04)
        harm.stop(now + preset.tempoMs / 1000 + 0.45)
      }

      // 3. Warm bass root pulse on every 4th beat
      if (idx % 4 === 0) {
        const bass = this.ctx.createOscillator()
        const bassGain = this.ctx.createGain()
        bass.type = "sine"
        bass.frequency.setValueAtTime(preset.bassHz, now)
        bassGain.gain.setValueAtTime(0.0001, now)
        bassGain.gain.exponentialRampToValueAtTime(0.055, now + 0.06)
        bassGain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + (preset.tempoMs * 3.5) / 1000
        )
        bass.connect(bassGain)
        bassGain.connect(this.ctx.destination)
        bass.start(now)
        bass.stop(now + (preset.tempoMs * 3.6) / 1000)
      }

      // 4. Subtle Khmer Chhing metallic bell accent on festive presets
      if (preset.chhingBell && idx % 4 === 2) {
        const bell = this.ctx.createOscillator()
        const bellGain = this.ctx.createGain()
        bell.type = "sine"
        bell.frequency.setValueAtTime(1760, now)
        bellGain.gain.setValueAtTime(0.0001, now)
        bellGain.gain.exponentialRampToValueAtTime(0.016, now + 0.01)
        bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16)
        bell.connect(bellGain)
        bellGain.connect(this.ctx.destination)
        bell.start(now)
        bell.stop(now + 0.18)
      }
    }

    playStep()
    this.timer = window.setInterval(playStep, preset.tempoMs)
  }

  stop(): void {
    this.activeKey = ""
    this.activeMediaKey = ""
    this.clipStartSec = 0
    this.clipDurationSec = 0
    this.paused = false
    this.step = 0
    this.stopProgressTicker()
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
    this.cleanAudioListeners?.()
    this.cleanAudioListeners = null
    if (this.htmlAudio) {
      this.htmlAudio.pause()
      this.htmlAudio.src = ""
      this.htmlAudio = null
    }
  }

  dispose(): void {
    this.stop()
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
