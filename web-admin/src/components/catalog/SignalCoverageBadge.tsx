import { WifiOff } from "lucide-react"
import { t } from "@/lib/i18n"
import type { Locale, SignalCoverage, SignalStrength } from "@/api/types"

export interface SignalCoverageBadgeProps {
  coverage?: SignalCoverage
  locale?: Locale
}

function SignalBars({ strength }: { strength: SignalStrength }) {
  if (strength === "SIGNAL_STRENGTH_NONE") {
    return <WifiOff className="size-3 shrink-0 opacity-75" />
  }
  const isGood = strength === "SIGNAL_STRENGTH_GOOD"
  return (
    <svg viewBox="0 0 16 14" className="size-3 shrink-0" aria-hidden="true">
      <rect x="1" y="9" width="3" height="4" rx="1" fill="currentColor" />
      <rect x="6.5" y="5.5" width="3" height="7.5" rx="1" fill="currentColor" />
      <rect
        x="12"
        y="2"
        width="3"
        height="11"
        rx="1"
        fill="currentColor"
        opacity={isGood ? 1 : 0.25}
      />
    </svg>
  )
}

function StrengthCard({
  carrier,
  strength,
  locale,
}: {
  carrier: string
  strength?: SignalStrength
  locale: Locale
}) {
  const s = strength ?? "SIGNAL_STRENGTH_NONE"
  const styles =
    s === "SIGNAL_STRENGTH_GOOD"
      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : s === "SIGNAL_STRENGTH_WEAK"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : "border-border/80 bg-muted/60 text-muted-foreground"

  const label =
    s === "SIGNAL_STRENGTH_GOOD"
      ? t(locale, "signalGood")
      : s === "SIGNAL_STRENGTH_WEAK"
        ? t(locale, "signalWeak")
        : t(locale, "signalNone")

  return (
    <div
      className={`flex min-w-0 flex-col gap-0.5 rounded-xl border px-2 py-1.5 ${styles}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[10.5px] font-semibold tracking-tight">
          {carrier}
        </span>
        <SignalBars strength={s} />
      </div>
      <span className="truncate text-[11px] leading-tight font-medium">
        {label}
      </span>
    </div>
  )
}

/** A2UI Catalog Component: SignalCoverageBadge */
export function SignalCoverageBadge({
  coverage,
  locale = "en",
}: SignalCoverageBadgeProps) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      <StrengthCard
        carrier="Smart"
        strength={coverage?.smart}
        locale={locale}
      />
      <StrengthCard
        carrier="Cellcard"
        strength={coverage?.cellcard}
        locale={locale}
      />
      <StrengthCard
        carrier="Metfone"
        strength={coverage?.metfone}
        locale={locale}
      />
    </div>
  )
}
