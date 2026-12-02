import { Bookmark, Clock, MapPin, ShieldCheck, ThumbsUp, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { t } from "@/lib/i18n"
import { CATEGORIES, PROVINCES, formatEnumLabel, localize, type Checkpoint, type Locale } from "@/api/types"
import { SafetyBadge } from "./SafetyBadge"

export interface CheckpointCardProps {
  checkpoint: Checkpoint
  locale?: Locale
  isBookmarked?: boolean
  onAction?: (action: "open_checkpoint" | "toggle_bookmark", payload: { id: string }) => void
}

/** A2UI Catalog Component: CheckpointCard */
export function CheckpointCard({
  checkpoint,
  locale = "en",
  isBookmarked = false,
  onAction,
}: CheckpointCardProps) {
  const verifiedDate = checkpoint.safety?.last_verified_at
    ? new Date(checkpoint.safety.last_verified_at).toLocaleDateString()
    : t(locale, "unverified")
  const isVerifiedTrust = checkpoint.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED"
  const confirms = checkpoint.safety.confirm_count ?? 0
  const provinceObj = PROVINCES.find((p) => p.value === checkpoint.province)
  const provinceLabel = provinceObj
    ? locale === "km"
      ? provinceObj.km
      : provinceObj.label
    : formatEnumLabel(checkpoint.province)
  const categoryObj = CATEGORIES.find((c) => c.value === checkpoint.category)
  const categoryLabel = categoryObj
    ? locale === "km"
      ? categoryObj.km
      : categoryObj.label
    : formatEnumLabel(checkpoint.category)

  return (
    <Card
      className="cursor-pointer transition hover:shadow-md"
      onClick={() => onAction?.("open_checkpoint", { id: checkpoint.id })}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="truncate text-base">{localize(checkpoint.name, locale)}</CardTitle>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="size-3" />
              {provinceLabel} · {categoryLabel}
            </p>
          </div>
          <Button
            size="icon"
            variant={isBookmarked ? "default" : "ghost"}
            className="size-8 shrink-0"
            onClick={(e) => {
              e.stopPropagation()
              onAction?.("toggle_bookmark", { id: checkpoint.id })
            }}
            aria-label="Toggle bookmark"
          >
            <Bookmark className={`size-4 ${isBookmarked ? "fill-current" : ""}`} />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <SafetyBadge level={checkpoint.safety.status} isStale={checkpoint.safety.is_stale} locale={locale} />
          <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
            {isVerifiedTrust ? <ShieldCheck className="size-3 text-emerald-600" /> : <Users className="size-3 text-blue-600" />}
            {isVerifiedTrust ? t(locale, "verified") : t(locale, "communityReported")}
          </Badge>
          {confirms > 0 && (
            <Badge variant="outline" className="gap-1 text-[11px] font-normal">
              <ThumbsUp className="size-3" />
              {confirms}
            </Badge>
          )}
          <Badge variant="outline" className="gap-1 text-[11px] font-normal">
            <Clock className="size-3" />
            {verifiedDate}
          </Badge>
        </div>
        {checkpoint.safety.summary?.en && (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {localize(checkpoint.safety.summary, locale)}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
