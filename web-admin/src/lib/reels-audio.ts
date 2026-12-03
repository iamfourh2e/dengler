import { API_BASE } from "@/api/client"
import type { Locale } from "@/api/types"

export type TrailerSongPresetId =
  | "khmer_roneat"
  | "khmer_tro"
  | "khmer_romvong"
  | "khmer_acoustic"
  | "nature_waterfall"

export interface TrailerSongPreset {
  id: TrailerSongPresetId
  labelEn: string
  labelKm: string
  notesHz: number[]
  tempoMs: number
  wave: OscillatorType
}

export const TRAILER_SONG_PRESETS: TrailerSongPreset[] = [
  {
    id: "khmer_roneat",
    labelEn: "Khmer Roneat (Pinpeat)",
    labelKm: "រនាតឯក — ភ្លេងពិណពាទ្យខ្មែរ",
    // Bright Cambodian pentatonic melody (D - E - F# - A - B - D5)
    notesHz: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 493.88, 440.0],
    tempoMs: 360,
    wave: "triangle",
  },
  {
    id: "khmer_tro",
    labelEn: "Khmer Tro Chill",
    labelKm: "ទ្រខ្មែរ — ដំណើរកម្សាន្ត",
    // Warm expressive Khmer pentatonic (C - D - E - G - A - G - E)
    notesHz: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    tempoMs: 520,
    wave: "sine",
  },
  {
    id: "khmer_romvong",
    labelEn: "Khmer Romvong Beat",
    labelKm: "រាំវង់ — សប្បាយរីករាយ",
    // Upbeat festive Romvong-inspired pentatonic cadence
    notesHz: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 392.0],
    tempoMs: 310,
    wave: "triangle",
  },
  {
    id: "khmer_acoustic",
    labelEn: "Khmer Acoustic",
    labelKm: "ភ្លេងអាគូស្ទិកខ្មែរ",
    notesHz: [261.63, 329.63, 392.0, 493.88, 523.25, 440.0, 392.0, 329.63],
    tempoMs: 460,
    wave: "sine",
  },
  {
    id: "nature_waterfall",
    labelEn: "Nature & Mist",
    labelKm: "សំឡេងទឹកជ្រោះ និងធម្មជាតិ",
    notesHz: [174.61, 261.63, 329.63, 440.0, 523.25, 440.0, 329.63, 261.63],
    tempoMs: 650,
    wave: "sine",
  },
]

export function getTrailerSongLabel(songValue: string | undefined, locale: Locale): string {
  const val = (songValue ?? "").trim()
  if (!val) {
    return locale === "km" ? "រនាតឯក — ភ្លេងខ្មែរ" : "Khmer Roneat"
  }
  const preset = TRAILER_SONG_PRESETS.find((p) => p.id === val)
  if (preset) {
    return locale === "km" ? preset.labelKm : preset.labelEn
  }
  if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("/media/")) {
    return locale === "km" ? "បទចម្រៀងខ្មែរ (ផ្ទាល់ខ្លួន)" : "Custom Khmer Song"
  }
  return val
}

export function appendTrailerSongToNotes(notes: string, song: string): string {
  const cleanedLines = notes
    .split(/\r?\n/)
    .filter((line) => !/^Song\s*:/i.test(line.trim()))
  const trimmedSong = song.trim()
  if (trimmedSong) {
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

/** Lightweight Web Audio + HTMLAudio trailer soundtrack player for Reels. */
export class TrailerAudioPlayer {
  private ctx: AudioContext | null = null
  private timer: number | null = null
  private htmlAudio: HTMLAudioElement | null = null
  private step = 0
  private activeKey = ""

  play(songValue: string | undefined, muted: boolean): void {
    if (muted) {
      this.stop()
      return
    }
    const target = (songValue ?? "").trim() || "khmer_roneat"
    if (this.activeKey === target && (this.timer !== null || this.htmlAudio !== null)) {
      return
    }
    this.stop()
    this.activeKey = target

    const isExternalOrMedia =
      target.startsWith("http://") ||
      target.startsWith("https://") ||
      target.startsWith("/media/")

    if (isExternalOrMedia) {
      const resolvedUrl = target.startsWith("/media/") ? `${API_BASE}${target}` : target
      const audio = new Audio(resolvedUrl)
      audio.loop = true
      audio.volume = 0.5
      this.htmlAudio = audio
      void audio.play().catch(() => {
        // Fallback to Khmer Roneat synth if external URL is blocked by CORS/codec
        if (this.htmlAudio === audio) {
          this.htmlAudio = null
          this.startSynth("khmer_roneat")
        }
      })
      return
    }

    this.startSynth(target)
  }

  private startSynth(presetId: string): void {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return

    const preset =
      TRAILER_SONG_PRESETS.find((p) => p.id === presetId) ?? TRAILER_SONG_PRESETS[0]
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {})
    }

    const playNote = () => {
      if (!this.ctx || this.ctx.state !== "running") return
      const now = this.ctx.currentTime
      const freq = preset.notesHz[this.step % preset.notesHz.length]
      this.step++

      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = preset.wave
      osc.frequency.setValueAtTime(freq, now)

      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.065, now + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + preset.tempoMs / 1000 + 0.32)

      osc.connect(gain)
      gain.connect(this.ctx.destination)
      osc.start(now)
      osc.stop(now + preset.tempoMs / 1000 + 0.36)
    }

    playNote()
    this.timer = window.setInterval(playNote, preset.tempoMs)
  }

  stop(): void {
    this.activeKey = ""
    if (this.timer !== null) {
      window.clearInterval(this.timer)
      this.timer = null
    }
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
