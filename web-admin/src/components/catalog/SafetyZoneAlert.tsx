import { AlertTriangle, MapPin } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { localize, type Locale, type SafetyZone } from "@/api/types"
import { SafetyBadge } from "./SafetyBadge"

export interface SafetyZoneAlertProps {
  zone: SafetyZone
  locale?: Locale
  onAction?: (action: "focus_zone", payload: { id: string }) => void
}

/** A2UI Catalog Component: SafetyZoneAlert */
export function SafetyZoneAlert({ zone, locale = "en", onAction }: SafetyZoneAlertProps) {
  const isExpired = zone.review_state === "REVIEW_STATE_EXPIRED_PENDING_REVIEW"

  return (
    <Alert
      variant={zone.level === "SAFETY_LEVEL_RESTRICTED" || isExpired ? "destructive" : "default"}
      className="rounded-3xl"
    >
      <AlertTriangle className="size-4" />
      <AlertTitle className="flex flex-wrap items-center justify-between gap-2">
        <span>{localize(zone.name, locale)}</span>
        <SafetyBadge level={zone.level} reviewState={zone.review_state} isStale={zone.is_stale} />
      </AlertTitle>
      <AlertDescription className="mt-1 space-y-2">
        <p className="text-xs">{localize(zone.reason, locale)}</p>
        {isExpired && (
          <p className="text-xs font-semibold">
            Advisory expired — do not assume this area is safe until re-verified by rangers.
          </p>
        )}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Radius: {(zone.radius_m / 1000).toFixed(1)} km</span>
          {onAction && (
            <Button size="sm" variant="outline" onClick={() => onAction("focus_zone", { id: zone.id })}>
              <MapPin className="mr-1 size-3" />
              Focus on map
            </Button>
          )}
        </div>
      </AlertDescription>
    </Alert>
  )
}
