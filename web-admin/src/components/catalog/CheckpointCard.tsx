import {
  Bookmark,
  Clock,
  Navigation,
  ShieldCheck,
  ThumbsUp,
  Users,
} from "lucide-react"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { API_BASE } from "@/api/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDistanceKm } from "@/lib/geo"
import { t } from "@/lib/i18n"
import {
  CATEGORIES,
  PROVINCES,
  formatEnumLabel,
  localize,
  type Checkpoint,
  type Locale,
} from "@/api/types"
import { SafetyBadge } from "./SafetyBadge"

export interface CheckpointCardProps {
  checkpoint: Checkpoint
  locale?: Locale
  distanceKm?: number
  isBookmarked?: boolean
  isSelected?: boolean
  onAction?: (
    action: "open_checkpoint" | "toggle_bookmark",
    payload: { id: string }
  ) => void
}

/** A2UI Catalog Component: CheckpointCard */
export function CheckpointCard({
  checkpoint,
  locale = "en",
  distanceKm,
  isBookmarked = false,
  isSelected = false,
  onAction,
}: CheckpointCardProps) {
  const verifiedDate = checkpoint.safety?.last_verified_at
    ? new Date(checkpoint.safety.last_verified_at).toLocaleDateString()
    : t(locale, "unverified")
  const isVerifiedTrust =
    checkpoint.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED"
  const isPersonal = Boolean(checkpoint.is_user_checkpoint)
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

  const rawPhoto = checkpoint.photos?.[0]?.url
  const thumbUrl = rawPhoto
    ? rawPhoto.startsWith("http") || rawPhoto.startsWith("data:")
      ? rawPhoto
      : `${API_BASE}${rawPhoto.startsWith("/") ? "" : "/"}${rawPhoto}`
    : null

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onAction?.("open_checkpoint", { id: checkpoint.id })}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onAction?.("open_checkpoint", { id: checkpoint.id })
        }
      }}
      className={`group cursor-pointer rounded-2xl border p-3.5 transition-all ${
        isSelected
          ? "border-primary/60 bg-primary/5 shadow-sm ring-1 ring-primary/20"
          : "border-border/70 bg-card/90 hover:border-primary/35 hover:bg-accent/30 hover:shadow-sm"
      }`}
    >
      <div className="flex items-start gap-3">
        {thumbUrl && (
          <img
            src={thumbUrl}
            alt={localize(checkpoint.name, locale)}
            loading="lazy"
            className="size-12 shrink-0 rounded-xl border border-border/60 object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate py-0.5 text-[15px] leading-snug font-semibold tracking-tight text-foreground">
                {localize(checkpoint.name, locale)}
              </h3>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <CategoryPinIcon category={checkpoint.category} size={16} />
                <span className="truncate">
                  {provinceLabel} · {categoryLabel}
                </span>
              </p>
            </div>
            {!isPersonal && (
              <Button
                type="button"
                size="icon-sm"
                variant={isBookmarked ? "default" : "ghost"}
                className="size-7.5 shrink-0 rounded-full"
                onClick={(e) => {
                  e.stopPropagation()
                  onAction?.("toggle_bookmark", { id: checkpoint.id })
                }}
                aria-label="Toggle bookmark"
              >
                <Bookmark
                  className={`size-3.5 ${isBookmarked ? "fill-current" : ""}`}
                />
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <SafetyBadge
          level={checkpoint.safety.status}
          isStale={checkpoint.safety.is_stale}
          locale={locale}
        />
        {isPersonal ? (
          <Badge
            variant="secondary"
            className="gap-1 border border-violet-500/30 bg-violet-500/10 text-[11px] font-medium text-violet-700 dark:text-violet-300"
          >
            <Users className="size-3" />
            {t(locale, "myCheckpointBadge")}
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
            {isVerifiedTrust ? (
              <ShieldCheck className="size-3 text-emerald-600" />
            ) : (
              <Users className="size-3 text-blue-600" />
            )}
            {isVerifiedTrust
              ? t(locale, "verified")
              : t(locale, "communityReported")}
          </Badge>
        )}
        {confirms > 0 && (
          <Badge variant="outline" className="gap-1 text-[11px] font-normal">
            <ThumbsUp className="size-3" />
            {confirms}
          </Badge>
        )}
        {!isPersonal && (
          <Badge
            variant="outline"
            className="gap-1 text-[11px] font-normal text-muted-foreground"
          >
            <Clock className="size-3" />
            {verifiedDate}
          </Badge>
        )}
        {typeof distanceKm === "number" && Number.isFinite(distanceKm) && (
          <Badge
            variant="outline"
            className="gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400"
          >
            <Navigation className="size-3" />
            {formatDistanceKm(distanceKm, locale)}
          </Badge>
        )}
      </div>

      {checkpoint.safety.summary?.en && (
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {localize(checkpoint.safety.summary, locale)}
        </p>
      )}
    </div>
  )
}
