import { Signal, SignalLow, WifiOff } from "lucide-react"
import { t } from "@/lib/i18n"
import type { Locale, SignalCoverage, SignalStrength } from "@/api/types"

export interface SignalCoverageBadgeProps {
  coverage?: SignalCoverage
  locale?: Locale
}

function StrengthPill({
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
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
      : s === "SIGNAL_STRENGTH_WEAK"
        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/25"
        : "bg-muted text-muted-foreground border-border"

  const Icon = s === "SIGNAL_STRENGTH_GOOD" ? Signal : s === "SIGNAL_STRENGTH_WEAK" ? SignalLow : WifiOff
  const label =
    s === "SIGNAL_STRENGTH_GOOD"
      ? t(locale, "signalGood")
      : s === "SIGNAL_STRENGTH_WEAK"
        ? t(locale, "signalWeak")
        : t(locale, "signalNone")

  return (
    <div className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 text-xs font-medium ${styles}`}>
      <span>{carrier}</span>
      <span className="inline-flex items-center gap-1">
        <Icon className="size-3.5" />
        {label}
      </span>
    </div>
  )
}

/** A2UI Catalog Component: SignalCoverageBadge */
export function SignalCoverageBadge({ coverage, locale = "en" }: SignalCoverageBadgeProps) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <StrengthPill carrier="Smart" strength={coverage?.smart} locale={locale} />
      <StrengthPill carrier="Cellcard" strength={coverage?.cellcard} locale={locale} />
      <StrengthPill carrier="Metfone" strength={coverage?.metfone} locale={locale} />
    </div>
  )
}
