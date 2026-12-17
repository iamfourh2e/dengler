import { Music2 } from "lucide-react"

interface AudioEqualizerIconProps {
  playing: boolean
  className?: string
}

/** Shows static Music2 icon when idle and 3 smooth equalizer bars when playing (never spins upside-down). */
export function AudioEqualizerIcon({
  playing,
  className = "size-3.5",
}: AudioEqualizerIconProps) {
  if (!playing) {
    return <Music2 className={className} />
  }
  return (
    <span
      className={`inline-flex items-end justify-center gap-[2px] ${className}`}
      aria-hidden="true"
    >
      <span className="dengler-eq-bar-1 h-full w-[2.5px] origin-bottom rounded-full bg-current" />
      <span className="dengler-eq-bar-2 h-full w-[2.5px] origin-bottom rounded-full bg-current" />
      <span className="dengler-eq-bar-3 h-full w-[2.5px] origin-bottom rounded-full bg-current" />
    </span>
  )
}
