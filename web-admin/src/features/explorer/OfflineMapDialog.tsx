import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  Check,
  Crosshair,
  Download,
  RefreshCw,
  Square,
  Trash2,
} from "lucide-react"
import type { MapViewInfo } from "@/components/CambodiaMap"
import { MAP_STYLES, type MapStyleId } from "@/lib/map-styles"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { t } from "@/lib/i18n"
import type { Locale } from "@/api/types"
import {
  DEFAULT_CAMBODIA_BOUNDS,
  OFFLINE_AREA_MAX_TILES,
  OFFLINE_AREA_MAX_ZOOM,
  OFFLINE_AREA_MAX_ZOOM_LEVELS,
  OFFLINE_AREA_MIN_ZOOM,
  boundsCenter,
  clampZoomRange,
  countTiles,
  estimateBytes,
  formatBytes,
  generateOfflineAreaId,
  getActiveServiceWorker,
  getDownloadableTileTemplate,
  loadOfflineAreas,
  type OfflineArea,
  type OfflineAreaBounds,
} from "@/lib/offline-areas"
import {
  cancelOfflineAreaDownload,
  deleteOfflineAreaAndTiles,
  ensureOfflineAreaListener,
  getOfflineAreaJobsSnapshot,
  startOfflineAreaDownload,
  subscribeOfflineAreaJobs,
  subscribeOfflineAreasChanged,
  type OfflineAreaJob,
} from "@/lib/offline-area-jobs"

export interface OfflineMapDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  locale: Locale
  activeStyle: MapStyleId
  getCurrentView: () => MapViewInfo | null
  onFocusArea: (center: { lng: number; lat: number }, zoom?: number) => void
  onAreasChanged?: () => void
}

function styleDisplayName(styleId: MapStyleId): string {
  return MAP_STYLES.find((s) => s.id === styleId)?.label ?? styleId
}

export function OfflineMapDialog({
  open,
  onOpenChange,
  locale,
  activeStyle,
  getCurrentView,
  onFocusArea,
  onAreasChanged,
}: OfflineMapDialogProps) {
  const getCurrentViewRef = useRef(getCurrentView)
  useEffect(() => {
    getCurrentViewRef.current = getCurrentView
  }, [getCurrentView])

  const jobs = useSyncExternalStore(
    subscribeOfflineAreaJobs,
    getOfflineAreaJobsSnapshot,
    getOfflineAreaJobsSnapshot
  )

  const [bounds, setBounds] = useState<OfflineAreaBounds>(
    DEFAULT_CAMBODIA_BOUNDS
  )
  const [minZoom, setMinZoom] = useState(6)
  const [maxZoom, setMaxZoom] = useState(8)
  const [label, setLabel] = useState("")
  const [areas, setAreas] = useState<OfflineArea[]>([])
  const [swReady, setSwReady] = useState<boolean | null>(null)
  const [starting, setStarting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [activeAreaId, setActiveAreaId] = useState<string | null>(null)

  const reloadAreas = () => loadOfflineAreas().then(setAreas)

  /* eslint-disable react-hooks/set-state-in-effect -- the download form is intentionally reset from the current map view each time the dialog opens */
  useEffect(() => {
    if (!open) return
    ensureOfflineAreaListener()
    setFormError(null)
    setConfirmDeleteId(null)
    setActiveAreaId(null)
    setSwReady(null)
    const view = getCurrentViewRef.current()
    const nextBounds = view?.bounds ?? DEFAULT_CAMBODIA_BOUNDS
    setBounds(nextBounds)
    const viewZoom = Math.round(view?.zoom ?? 6)
    const zMin = Math.max(
      OFFLINE_AREA_MIN_ZOOM,
      Math.min(OFFLINE_AREA_MAX_ZOOM, Number.isFinite(viewZoom) ? viewZoom : 6)
    )
    const clamped = clampZoomRange(
      zMin,
      Math.min(OFFLINE_AREA_MAX_ZOOM, zMin + 2)
    )
    setMinZoom(clamped.minZoom)
    setMaxZoom(clamped.maxZoom)
    setLabel("")
    let cancelled = false
    void loadOfflineAreas().then((rows) => {
      if (!cancelled) setAreas(rows)
    })
    void getActiveServiceWorker().then((worker) => {
      if (!cancelled) setSwReady(Boolean(worker))
    })
    const unsubscribe = subscribeOfflineAreasChanged(() => {
      void loadOfflineAreas().then((rows) => {
        if (!cancelled) setAreas(rows)
      })
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [open])
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleUseCurrentView = () => {
    const view = getCurrentViewRef.current()
    if (!view) return
    setBounds(view.bounds)
    const viewZoom = Math.round(view.zoom)
    const zMin = Math.max(
      OFFLINE_AREA_MIN_ZOOM,
      Math.min(OFFLINE_AREA_MAX_ZOOM, Number.isFinite(viewZoom) ? viewZoom : 6)
    )
    const clamped = clampZoomRange(
      zMin,
      Math.min(OFFLINE_AREA_MAX_ZOOM, zMin + 2)
    )
    setMinZoom(clamped.minZoom)
    setMaxZoom(clamped.maxZoom)
    setFormError(null)
  }

  const tileCount = useMemo(
    () => countTiles(bounds, minZoom, maxZoom),
    [bounds, minZoom, maxZoom]
  )
  const estimatedBytes = useMemo(() => estimateBytes(tileCount), [tileCount])
  const overCap = tileCount > OFFLINE_AREA_MAX_TILES
  const downloadable = Boolean(getDownloadableTileTemplate(activeStyle))
  const activeJobs = useMemo(
    () => Object.values(jobs).filter((j) => !j.finished),
    [jobs]
  )
  const hasActiveJob = activeJobs.length > 0
  const featuredJob: OfflineAreaJob | null =
    (activeAreaId && jobs[activeAreaId]) || activeJobs[0] || null
  const featuredArea = featuredJob
    ? (areas.find((a) => a.id === featuredJob.areaId) ?? null)
    : null

  const handleMinZoomChange = (value: number) => {
    const nextMin = Math.max(
      OFFLINE_AREA_MIN_ZOOM,
      Math.min(OFFLINE_AREA_MAX_ZOOM, Math.round(value))
    )
    const nextMax = Math.max(
      nextMin,
      Math.min(maxZoom, nextMin + OFFLINE_AREA_MAX_ZOOM_LEVELS - 1)
    )
    setMinZoom(nextMin)
    setMaxZoom(nextMax)
  }

  const handleMaxZoomChange = (value: number) => {
    const nextMax = Math.max(
      OFFLINE_AREA_MIN_ZOOM,
      Math.min(OFFLINE_AREA_MAX_ZOOM, Math.round(value))
    )
    const nextMin = Math.max(
      OFFLINE_AREA_MIN_ZOOM,
      Math.min(minZoom, nextMax),
      nextMax - (OFFLINE_AREA_MAX_ZOOM_LEVELS - 1)
    )
    setMinZoom(Math.min(nextMin, nextMax))
    setMaxZoom(nextMax)
  }

  const errorForStartFailure = (error: string | undefined) => {
    if (error === "too_many_tiles") return t(locale, "offlineMapTooManyTiles")
    if (error === "no_tiles") return t(locale, "offlineMapTooManyTiles")
    return t(locale, "offlineMapUnavailable")
  }

  const handleDownloadNew = async () => {
    setFormError(null)
    if (overCap) {
      setFormError(t(locale, "offlineMapTooManyTiles"))
      return
    }
    const template = getDownloadableTileTemplate(activeStyle)
    if (!template) {
      setFormError(t(locale, "offlineMapUnavailable"))
      return
    }
    if (hasActiveJob) return
    setStarting(true)
    try {
      const center = boundsCenter(bounds)
      const area: OfflineArea = {
        id: generateOfflineAreaId(),
        label:
          label.trim() || `${center.lat.toFixed(3)}, ${center.lng.toFixed(3)}`,
        styleId: activeStyle,
        bounds,
        minZoom,
        maxZoom,
        tileCount,
        urlTemplate: template,
        created_at: new Date().toISOString(),
        downloaded_tiles: 0,
      }
      const res = await startOfflineAreaDownload(area)
      if (!res.ok) {
        setFormError(errorForStartFailure(res.error))
        return
      }
      setActiveAreaId(res.area.id)
      setLabel("")
      await reloadAreas()
      onAreasChanged?.()
    } finally {
      setStarting(false)
    }
  }

  const handleUpdateArea = async (area: OfflineArea) => {
    setFormError(null)
    if (hasActiveJob) return
    setStarting(true)
    try {
      const res = await startOfflineAreaDownload(area)
      if (!res.ok) {
        setFormError(errorForStartFailure(res.error))
        return
      }
      setActiveAreaId(area.id)
      await reloadAreas()
      onAreasChanged?.()
    } finally {
      setStarting(false)
    }
  }

  const handleDeleteArea = async (areaId: string) => {
    setFormError(null)
    await deleteOfflineAreaAndTiles(areaId)
    setConfirmDeleteId(null)
    if (activeAreaId === areaId) setActiveAreaId(null)
    await reloadAreas()
    onAreasChanged?.()
  }

  const center = boundsCenter(bounds)
  const progressPct =
    featuredJob && featuredJob.total > 0
      ? Math.min(100, Math.round((featuredJob.done / featuredJob.total) * 100))
      : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-0.75rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b border-border/70 px-4 py-3 pr-12 sm:px-6">
          <DialogTitle className="flex items-center gap-2 text-[15px] sm:text-base">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary/12 text-primary">
              <Download className="size-3.5" />
            </span>
            {t(locale, "offlineMapTitle")}
          </DialogTitle>
          <DialogDescription className="text-[11.5px] leading-relaxed sm:text-xs">
            {t(locale, "offlineMapDesc")}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-6">
          {formError && (
            <Alert variant="destructive" className="rounded-2xl py-2">
              <AlertDescription className="text-xs">
                {formError}
              </AlertDescription>
            </Alert>
          )}

          {swReady === false && (
            <Alert className="rounded-2xl border-amber-500/40 bg-amber-500/10 py-2 text-amber-900 dark:text-amber-200">
              <AlertDescription className="text-xs">
                {t(locale, "offlineMapUnavailable")}
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2 rounded-2xl border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {t(locale, "offlineMapCurrentView")}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-full px-2.5 text-[11px]"
                onClick={handleUseCurrentView}
              >
                <Crosshair className="mr-1 size-3" />
                {t(locale, "offlineMapUseCurrentView")}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t(locale, "offlineMapStyle")}:{" "}
              <span className="font-medium text-foreground">
                {styleDisplayName(activeStyle)}
              </span>
            </p>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium">
              {t(locale, "offlineMapAreaLabel")}
            </Label>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t(locale, "offlineMapAreaLabelPlaceholder")}
              className="text-base sm:text-sm"
              maxLength={80}
            />
          </div>

          <div className="space-y-2 rounded-2xl border p-3">
            <Label className="text-xs font-medium">
              {t(locale, "offlineMapZoomRange")}: {minZoom} – {maxZoom}
            </Label>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-[11px] text-muted-foreground">
                  {locale === "km" ? "ទាប" : "Min"} {minZoom}
                </span>
                <input
                  type="range"
                  min={OFFLINE_AREA_MIN_ZOOM}
                  max={OFFLINE_AREA_MAX_ZOOM}
                  step={1}
                  value={minZoom}
                  onChange={(e) => handleMinZoomChange(Number(e.target.value))}
                  className="h-4 w-full accent-primary"
                  aria-label={`${t(locale, "offlineMapZoomRange")} min`}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-[11px] text-muted-foreground">
                  {locale === "km" ? "ខ្ពស់" : "Max"} {maxZoom}
                </span>
                <input
                  type="range"
                  min={OFFLINE_AREA_MIN_ZOOM}
                  max={OFFLINE_AREA_MAX_ZOOM}
                  step={1}
                  value={maxZoom}
                  onChange={(e) => handleMaxZoomChange(Number(e.target.value))}
                  className="h-4 w-full accent-primary"
                  aria-label={`${t(locale, "offlineMapZoomRange")} max`}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border/50 pt-2">
              <div>
                <p className="text-[10px] tracking-wider text-muted-foreground uppercase">
                  {t(locale, "offlineMapTiles")}
                </p>
                <p
                  className={`text-sm font-semibold tabular-nums ${
                    overCap ? "text-destructive" : "text-foreground"
                  }`}
                >
                  {tileCount.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[10px] tracking-wider text-muted-foreground uppercase">
                  {t(locale, "offlineMapEstimate")}
                </p>
                <p className="text-sm font-semibold text-foreground tabular-nums">
                  {formatBytes(estimatedBytes, locale)}
                </p>
              </div>
            </div>
            {overCap ? (
              <p className="text-[11px] font-medium text-destructive">
                {t(locale, "offlineMapTooManyTiles")}
              </p>
            ) : (
              <p className="text-[10.5px] leading-snug text-muted-foreground">
                {t(locale, "offlineMapCapHint")}
              </p>
            )}
            {!downloadable && (
              <p className="text-[11px] font-medium text-destructive">
                {t(locale, "offlineMapUnavailable")}
              </p>
            )}
          </div>

          {featuredJob && (
            <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
                  {featuredJob.finished ? (
                    featuredJob.cancelled ? (
                      <Square className="size-3.5 text-muted-foreground" />
                    ) : (
                      <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    )
                  ) : (
                    <RefreshCw className="size-3.5 animate-spin text-primary" />
                  )}
                  <span className="truncate">
                    {featuredJob.finished
                      ? featuredJob.cancelled
                        ? t(locale, "offlineMapStopped")
                        : t(locale, "offlineMapDone")
                      : `${t(locale, "offlineMapDownloading")}...`}
                  </span>
                  {featuredArea && (
                    <span className="truncate font-normal text-muted-foreground">
                      · {featuredArea.label}
                    </span>
                  )}
                </div>
                {!featuredJob.finished && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 rounded-full px-2.5 text-[11px]"
                    onClick={() =>
                      void cancelOfflineAreaDownload(featuredJob.areaId)
                    }
                  >
                    <Square className="mr-1 size-3" />
                    {t(locale, "offlineMapStop")}
                  </Button>
                )}
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    featuredJob.finished && !featuredJob.cancelled
                      ? "bg-emerald-500"
                      : "bg-primary"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {featuredJob.done.toLocaleString()} /{" "}
                  {featuredJob.total.toLocaleString()}{" "}
                  {t(locale, "offlineMapTiles").toLowerCase()}
                </span>
                <span className="flex items-center gap-2 tabular-nums">
                  {featuredJob.bytes > 0 && (
                    <span>{formatBytes(featuredJob.bytes, locale)}</span>
                  )}
                  {featuredJob.failed > 0 && (
                    <span className="text-destructive">
                      {featuredJob.failed} {t(locale, "offlineMapFailedCount")}
                    </span>
                  )}
                </span>
              </div>
            </div>
          )}

          <p className="rounded-xl border border-border/60 bg-muted/30 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
            {t(locale, "offlineMapProviderHint")}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t(locale, "offlineMapSavedAreas")} ({areas.length})
              </h3>
            </div>
            {areas.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border/70 bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
                {t(locale, "offlineMapNoSavedAreas")}
              </p>
            ) : (
              <div className="space-y-2">
                {areas.map((area) => {
                  const areaJob = jobs[area.id]
                  const areaActive = Boolean(areaJob && !areaJob.finished)
                  const areaPct =
                    areaJob && areaJob.total > 0
                      ? Math.min(
                          100,
                          Math.round((areaJob.done / areaJob.total) * 100)
                        )
                      : 0
                  const confirming = confirmDeleteId === area.id
                  return (
                    <div
                      key={area.id}
                      className="space-y-2 rounded-2xl border border-border/70 bg-card/90 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">
                            {area.label}
                          </p>
                          <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
                            {styleDisplayName(area.styleId)} · {area.minZoom}–
                            {area.maxZoom} · {area.tileCount.toLocaleString()}{" "}
                            {t(locale, "offlineMapTiles").toLowerCase()} ·{" "}
                            {formatBytes(estimateBytes(area.tileCount), locale)}
                            {typeof area.downloaded_tiles === "number" &&
                            area.downloaded_tiles > 0
                              ? ` · ${area.downloaded_tiles.toLocaleString()} ${t(locale, "offlineMapAreaSavedAt").toLowerCase()}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      {areaActive && areaJob && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary transition-[width] duration-200"
                              style={{ width: `${areaPct}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {t(locale, "offlineMapDownloading")}{" "}
                            {areaJob.done.toLocaleString()} /{" "}
                            {areaJob.total.toLocaleString()}
                          </p>
                        </div>
                      )}
                      {confirming ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-destructive">
                            {t(locale, "offlineMapDeleteConfirm")}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 rounded-full px-2.5 text-[11px]"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              {t(locale, "cancel")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-7 rounded-full px-2.5 text-[11px]"
                              onClick={() => void handleDeleteArea(area.id)}
                            >
                              {t(locale, "delete")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-full px-2.5 text-[11px]"
                            onClick={() => {
                              onFocusArea(
                                boundsCenter(area.bounds),
                                Math.min(Math.max(area.minZoom, 11), 15)
                              )
                              onOpenChange(false)
                            }}
                          >
                            <Crosshair className="mr-1 size-3" />
                            {t(locale, "offlineMapCenter")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-full px-2.5 text-[11px]"
                            disabled={starting || hasActiveJob || areaActive}
                            onClick={() => void handleUpdateArea(area)}
                          >
                            <RefreshCw className="mr-1 size-3" />
                            {t(locale, "offlineMapUpdate")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 rounded-full px-2.5 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setConfirmDeleteId(area.id)}
                          >
                            <Trash2 className="mr-1 size-3" />
                            {t(locale, "offlineMapDelete")}
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/70 px-4 py-3 sm:px-6">
          <Button
            type="button"
            variant="outline"
            className="flex-1 rounded-full sm:flex-none"
            onClick={() => onOpenChange(false)}
          >
            {t(locale, "closeDetails")}
          </Button>
          <Button
            type="button"
            className="flex-[2] rounded-full sm:flex-none"
            disabled={
              starting ||
              overCap ||
              !downloadable ||
              swReady === false ||
              hasActiveJob ||
              tileCount === 0
            }
            onClick={() => void handleDownloadNew()}
          >
            <Download className="mr-1.5 size-3.5" />
            {starting
              ? t(locale, "pleaseWait")
              : t(locale, "offlineMapDownload")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
