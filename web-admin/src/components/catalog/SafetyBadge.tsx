import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { ReviewState, SafetyLevel } from "@/api/types"

export function SafetyBadge({
  level,
  reviewState,
  isStale,
}: {
  level: SafetyLevel
  reviewState?: ReviewState
  isStale?: boolean
}) {
  if (reviewState === "REVIEW_STATE_EXPIRED_PENDING_REVIEW") {
    return (
      <Badge
        variant="destructive"
        className="gap-1 border border-dashed border-red-400 bg-red-500/15 text-red-700 dark:text-red-300"
      >
        <AlertTriangle className="size-3" />
        Expired — Pending Review
      </Badge>
    )
  }

  switch (level) {
    case "SAFETY_LEVEL_SAFE":
      return (
        <Badge className="gap-1 border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-3" />
          Safe{isStale ? " (Unverified)" : ""}
        </Badge>
      )
    case "SAFETY_LEVEL_CAUTION":
      return (
        <Badge className="gap-1 border border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300">
          <AlertTriangle className="size-3" />
          Caution{isStale ? " (Stale)" : ""}
        </Badge>
      )
    case "SAFETY_LEVEL_RESTRICTED":
      return (
        <Badge className="gap-1 border border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300">
          <ShieldAlert className="size-3" />
          Restricted
        </Badge>
      )
    default:
      return <Badge variant="secondary">Unknown</Badge>
  }
}
