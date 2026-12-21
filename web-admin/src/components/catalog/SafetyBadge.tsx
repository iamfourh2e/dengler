import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { t } from "@/lib/i18n"
import type { Locale, ReviewState, SafetyLevel } from "@/api/types"

export function SafetyBadge({
  level,
  reviewState,
  isStale,
  locale = "en",
}: {
  level: SafetyLevel
  reviewState?: ReviewState
  isStale?: boolean
  locale?: Locale
}) {
  if (reviewState === "REVIEW_STATE_EXPIRED_PENDING_REVIEW") {
    return (
      <Badge
        variant="destructive"
        className="gap-1 border border-dashed border-red-400 bg-red-500/15 text-red-700 dark:text-red-300"
      >
        <AlertTriangle className="size-3" />
        {t(locale, "expiredPending")}
      </Badge>
    )
  }

  switch (level) {
    case "SAFETY_LEVEL_SAFE":
      return (
        <Badge className="gap-1 border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-3" />
          {t(locale, "safe")}
          {isStale ? ` (${t(locale, "unverified")})` : ""}
        </Badge>
      )
    case "SAFETY_LEVEL_CAUTION":
      return (
        <Badge className="gap-1 border border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="size-3" />
          {t(locale, "caution")}
        </Badge>
      )
    case "SAFETY_LEVEL_RESTRICTED":
      return (
        <Badge className="gap-1 border border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300">
          <ShieldAlert className="size-3" />
          {t(locale, "restricted")}
        </Badge>
      )
    default:
      return <Badge variant="secondary">{t(locale, "enumUnknown")}</Badge>
  }
}
