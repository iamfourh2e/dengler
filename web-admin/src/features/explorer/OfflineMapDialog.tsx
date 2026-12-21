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
  Map as MapIcon,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from "lucide-react"
import { CambodiaMap, type MapViewInfo } from "@/components/CambodiaMap"
import type { MapStyleId } from "@/lib/map-styles"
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
import { t, type TranslationKey } from "@/lib/i18n"
import type { GeoPoint, Locale } from "@/api/types"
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
  OFFLINE_AREA_LABEL_MAX_LENGTH,
  fallbackOfflineAreaName,
  suggestOfflineAreaName,
} from "@/lib/offline-area-naming"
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

const LARGE_DOWNLOAD_TILE_THRESHOLD = 10_000
const LARGE_DOWNLOAD_BYTES_THRESHOLD = 200 * 1024 * 1024
const NAME_DEBOUNCE_MS = 350

interface StorageInfo {
  supported: boolean
  usage?: number
  quota?: number
  free?: number
}

interface PickerFitTarget {
  bounds: OfflineAreaBounds
  padding?: number
  maxZoom?: number
  duration?: number
  nonce: number
}

interface PickerRecenterTarget {
  lng: number
  lat: number
  nonce: number
}

type StartTarget = { kind: "new" } | { kind: "area"; area: OfflineArea }

const STYLE_LABEL_KEYS: Record<MapStyleId, TranslationKey> = {
  osm: "mapStyleStreet",
  google_satellite: "mapStyleSatellite",
  google_hybrid: "mapStyleHybrid",
  google_terrain: "mapStyleTerrain",
  opentopo: "mapStyleTopo",
  google_dark: "mapStyleDark",
}

function styleDisplayName(styleId: MapStyleId, locale: Locale): string {
  return t(locale, STYLE_LABEL_KEYS[styleId])
}

async function readStorageInfo(): Promise<StorageInfo> {
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate()
      const usage =
        typeof est.usage === "number" && Number.isFinite(est.usage)
          ? est.usage
          : undefined
      const quota =
        typeof est.quota === "number" && Number.isFinite(est.quota)
          ? est.quota
          : undefined
      const free =
        usage !== undefined && quota !== undefined
          ? Math.max(0, quota - usage)
          : undefined
      return { supported: true, usage, quota, free }
    }
  } catch {
    // Storage estimation is best-effort; fall back to no precheck.
  }
  return { supported: false }
}

function requestPersistentStorage(): void {
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {})
    }
  } catch {
    // ignore persistence prompt failures
  }
}

function isAreaUnfinished(area: OfflineArea): boolean {
  if (
    area.download_state !== "paused" &&
    area.download_state !== "downloading"
  ) {
    return false
  }
  const cursor =
    typeof area.download_cursor === "number"
      ? area.download_cursor
      : (area.downloaded_tiles ?? 0)
  return cursor < area.tileCount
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
  const [autoName, setAutoName] = useState("")
  const [labelTouched, setLabelTouched] = useState(false)
  const [label, setLabel] = useState("")
  const [areas, setAreas] = useState<OfflineArea[]>([])
  const [swReady, setSwReady] = useState<boolean | null>(null)
  const [starting, setStarting] = useState(false)
  const [preparingStart, setPreparingStart] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [activeAreaId, setActiveAreaId] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerFitTarget, setPickerFitTarget] =
    useState<PickerFitTarget | null>(null)
  const [pickerRecenterTarget, setPickerRecenterTarget] =
    useState<PickerRecenterTarget | null>(null)
  const [namingRefresh, setNamingRefresh] = useState(0)
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<StartTarget | null>(null)

  const pickerInteractedRef = useRef(false)
  const pickerFitNonceRef = useRef(0)
  const namingAbortRef = useRef<AbortController | null>(null)
  const namingRequestRef = useRef(0)

  const reloadAreas = async () => {
    setAreas(await loadOfflineAreas())
  }

  /* eslint-disable react-hooks/set-state-in-effect -- the download form is intentionally reset from the current map view each time the dialog opens */
  useEffect(() => {
    if (!open) return
    ensureOfflineAreaListener()
    setFormError(null)
    setConfirmDeleteId(null)
    setActiveAreaId(null)
    setSwReady(null)
    setLabelTouched(false)
    setLabel("")
    setPickerOpen(false)
    setPickerFitTarget(null)
    setPickerRecenterTarget(null)
    pickerInteractedRef.current = false
    setPendingConfirm(null)
    setStorageInfo(null)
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
    let cancelled = false
    void loadOfflineAreas().then((rows) => {
      if (!cancelled) setAreas(rows)
    })
    void getActiveServiceWorker().then((worker) => {
      if (!cancelled) setSwReady(Boolean(worker))
    })
    void readStorageInfo().then((info) => {
      if (!cancelled) setStorageInfo(info)
    })
    const unsubscribe = subscribeOfflineAreasChanged(() => {
      void loadOfflineAreas().then((rows) => {
        if (!cancelled) setAreas(rows)
      })
    })
    return () => {
      cancelled = true
      unsubscribe()
      namingAbortRef.current?.abort()
    }
  }, [open])
  /* eslint-enable react-hooks/set-state-in-effect */

  const center = useMemo(() => boundsCenter(bounds), [bounds])
  const centerKeyLat = center.lat.toFixed(4)
  const centerKeyLng = center.lng.toFixed(4)

  // Suggest an area name from the map center: instant local fallback, then a
  // debounced locality-level reverse geocode. Manual edits are kept separately
  // in `label`/`labelTouched` and are never overwritten.
  /* eslint-disable react-hooks/set-state-in-effect -- debounced name suggestion mirrors the selected map center */
  useEffect(() => {
    if (!open) return
    namingAbortRef.current?.abort()
    const requestId = ++namingRequestRef.current
    const controller = new AbortController()
    namingAbortRef.current = controller
    const point = { lat: Number(centerKeyLat), lng: Number(centerKeyLng) }
    setAutoName(fallbackOfflineAreaName(point, locale))
    const timer = window.setTimeout(() => {
      void suggestOfflineAreaName(point, locale, controller.signal)
        .then((suggested) => {
          if (requestId !== namingRequestRef.current) return
          if (controller.signal.aborted) return
          setAutoName(suggested)
        })
        .catch(() => {
          // Local fallback already shown
        })
    }, NAME_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, centerKeyLat, centerKeyLng, locale, namingRefresh])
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
    setPendingConfirm(null)
    pickerInteractedRef.current = false
    if (pickerOpen) {
      pickerFitNonceRef.current += 1
      setPickerFitTarget({
        bounds: view.bounds,
        nonce: pickerFitNonceRef.current,
        duration: 300,
      })
      setPickerRecenterTarget(null)
    }
    setNamingRefresh((n) => n + 1)
  }

  const handleTogglePicker = () => {
    const next = !pickerOpen
    if (next) {
      pickerInteractedRef.current = false
      pickerFitNonceRef.current += 1
      setPickerFitTarget({
        bounds,
        nonce: pickerFitNonceRef.current,
        duration: 0,
      })
      setPickerRecenterTarget(null)
    } else {
      pickerInteractedRef.current = false
      setPickerRecenterTarget(null)
    }
    setPickerOpen(next)
  }

  const handlePickerInteraction = () => {
    pickerInteractedRef.current = true
  }

  const handlePickerViewChange = (view: MapViewInfo) => {
    if (!pickerInteractedRef.current) return
    pickerInteractedRef.current = false
    setBounds(view.bounds)
    setFormError(null)
    setPendingConfirm(null)
  }

  const handlePickerTap = (pt: GeoPoint) => {
    const spanLng = Math.abs(bounds.east - bounds.west)
    const spanLat = Math.abs(bounds.north - bounds.south)
    const halfLng = Math.min(180, Math.max(0.0005, spanLng / 2))
    const halfLat = Math.min(85, Math.max(0.0005, spanLat / 2))
    const nextLng = Math.max(-180 + halfLng, Math.min(180 - halfLng, pt.lng))
    const nextLat = Math.max(-85 + halfLat, Math.min(85 - halfLat, pt.lat))
    const nextBounds: OfflineAreaBounds = {
      west: nextLng - halfLng,
      east: nextLng + halfLng,
      south: nextLat - halfLat,
      north: nextLat + halfLat,
    }
    pickerInteractedRef.current = false
    setBounds(nextBounds)
    setPickerRecenterTarget({
      lng: nextLng,
      lat: nextLat,
      nonce: Date.now(),
    })
    setFormError(null)
    setPendingConfirm(null)
  }

  const tileCount = useMemo(
    () => countTiles(bounds, minZoom, maxZoom),
    [bounds, minZoom, maxZoom]
  )
  const estimatedBytes = useMemo(() => estimateBytes(tileCount), [tileCount])
  const overCap = tileCount > OFFLINE_AREA_MAX_TILES
  const downloadable = Boolean(getDownloadableTileTemplate(activeStyle))
  const isLargeSelection =
    tileCount > LARGE_DOWNLOAD_TILE_THRESHOLD ||
    estimatedBytes > LARGE_DOWNLOAD_BYTES_THRESHOLD
  const isLowStorage =
    storageInfo?.free !== undefined &&
    estimatedBytes > 0 &&
    estimatedBytes > storageInfo.free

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
  const featuredJobPaused = Boolean(featuredJob?.finished && featuredJob.paused)
  const featuredJobComplete = Boolean(
    featuredJob?.finished && !featuredJob.paused && !featuredJob.cancelled
  )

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
    setPendingConfirm(null)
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
    setPendingConfirm(null)
  }

  const errorForStartFailure = (error: string | undefined) => {
    if (error === "too_many_tiles") return t(locale, "offlineMapTooManyTiles")
    if (error === "no_tiles") return t(locale, "offlineMapTooManyTiles")
    if (error === "busy") return t(locale, "pleaseWait")
    return t(locale, "offlineMapUnavailable")
  }

  const resolveFinalLabel = (): string => {
    const base =
      (labelTouched ? label.trim() : autoName.trim()) ||
      autoName.trim() ||
      fallbackOfflineAreaName(center, locale)
    return base
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, OFFLINE_AREA_LABEL_MAX_LENGTH)
  }

  const startNewArea = async () => {
    setFormError(null)
    const template = getDownloadableTileTemplate(activeStyle)
    if (!template) {
      setFormError(t(locale, "offlineMapUnavailable"))
      return
    }
    if (hasActiveJob || overCap) return
    setStarting(true)
    try {
      requestPersistentStorage()
      const area: OfflineArea = {
        id: generateOfflineAreaId(),
        label: resolveFinalLabel(),
        styleId: activeStyle,
        bounds,
        minZoom,
        maxZoom,
        tileCount,
        urlTemplate: template,
        created_at: new Date().toISOString(),
        downloaded_tiles: 0,
        download_cursor: 0,
        download_state: "idle",
      }
      const res = await startOfflineAreaDownload(area)
      if (!res.ok) {
        setFormError(errorForStartFailure(res.error))
        return
      }
      setActiveAreaId(res.area.id)
      setLabelTouched(false)
      setLabel("")
      await reloadAreas()
      onAreasChanged?.()
    } finally {
      setStarting(false)
    }
  }

  const startExistingArea = async (area: OfflineArea) => {
    setFormError(null)
    if (hasActiveJob) return
    setStarting(true)
    try {
      requestPersistentStorage()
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

  const requestStart = async (target: StartTarget) => {
    setFormError(null)
    setPendingConfirm(null)
    if (hasActiveJob) return
    if (target.kind === "new") {
      if (overCap) {
        setFormError(t(locale, "offlineMapTooManyTiles"))
        return
      }
      if (!downloadable) {
        setFormError(t(locale, "offlineMapUnavailable"))
        return
      }
      if (swReady === false) {
        setFormError(t(locale, "offlineMapUnavailable"))
        return
      }
      if (tileCount === 0) return
    }
    setPreparingStart(true)
    try {
      const isResume = target.kind === "area" && isAreaUnfinished(target.area)
      const neededTiles =
        target.kind === "new"
          ? tileCount
          : isResume
            ? Math.max(
                0,
                target.area.tileCount - (target.area.download_cursor ?? 0)
              )
            : target.area.tileCount
      const neededBytes = estimateBytes(neededTiles)
      const info = await readStorageInfo()
      setStorageInfo(info)
      if (info.free !== undefined && neededBytes > info.free) {
        setFormError(t(locale, "offlineMapStorageInsufficient"))
        return
      }
      const totalTiles =
        target.kind === "new" ? tileCount : target.area.tileCount
      const large =
        totalTiles > LARGE_DOWNLOAD_TILE_THRESHOLD ||
        estimateBytes(totalTiles) > LARGE_DOWNLOAD_BYTES_THRESHOLD
      if (large && !isResume) {
        setPendingConfirm(target)
        return
      }
      if (target.kind === "new") {
        await startNewArea()
      } else {
        await startExistingArea(target.area)
      }
    } finally {
      setPreparingStart(false)
    }
  }

  const handleDownloadNew = () => {
    void requestStart({ kind: "new" })
  }

  const handleUpdateArea = (area: OfflineArea) => {
    void requestStart({ kind: "area", area })
  }

  const confirmPendingStart = () => {
    const target = pendingConfirm
    if (!target) return
    setPendingConfirm(null)
    if (target.kind === "new") {
      void startNewArea()
    } else {
      void startExistingArea(target.area)
    }
  }

  const handleDeleteArea = async (areaId: string) => {
    setFormError(null)
    await deleteOfflineAreaAndTiles(areaId)
    setConfirmDeleteId(null)
    if (activeAreaId === areaId) setActiveAreaId(null)
    setPendingConfirm((prev) =>
      prev && prev.kind === "area" && prev.area.id === areaId ? null : prev
    )
    await reloadAreas()
    onAreasChanged?.()
  }

  const progressPct =
    featuredJob && featuredJob.total > 0
      ? Math.min(100, Math.round((featuredJob.done / featuredJob.total) * 100))
      : 0
  const nameValue = labelTouched ? label : autoName
  const showSuggestionAction =
    labelTouched && Boolean(autoName.trim()) && label.trim() !== autoName.trim()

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
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={pickerOpen ? "secondary" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={handleTogglePicker}
                >
                  <MapIcon className="mr-1 size-3" />
                  {pickerOpen
                    ? t(locale, "offlineMapHidePicker")
                    : t(locale, "offlineMapPickOnMap")}
                </Button>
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
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t(locale, "offlineMapStyle")}:{" "}
              <span className="font-medium text-foreground">
                {styleDisplayName(activeStyle, locale)}
              </span>
            </p>
          </div>

          {pickerOpen && (
            <div className="space-y-2 rounded-2xl border p-3">
              <div className="relative h-56 overflow-hidden rounded-xl border sm:h-64">
                <CambodiaMap
                  key={activeStyle}
                  locale={locale}
                  defaultStyle={activeStyle}
                  disablePitch
                  showControls={false}
                  highlightBounds={bounds}
                  fitBoundsTarget={pickerFitTarget}
                  recenterTarget={pickerRecenterTarget}
                  onUserInteraction={handlePickerInteraction}
                  onViewChange={handlePickerViewChange}
                  onPickLocation={handlePickerTap}
                  className="h-full w-full"
                />
                <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-full bg-card/90 px-2 py-0.5 text-[10px] font-medium shadow ring-1 ring-border">
                  {t(locale, "offlineMapPickOnMap")}
                </div>
              </div>
              <p className="text-[10.5px] leading-snug text-muted-foreground">
                {t(locale, "offlineMapPickerHint")}
              </p>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="offline-area-label" className="text-xs font-medium">
              {t(locale, "offlineMapAreaLabel")}
            </Label>
            <Input
              id="offline-area-label"
              value={nameValue}
              onChange={(e) => {
                setLabelTouched(true)
                setLabel(e.target.value)
              }}
              placeholder={t(locale, "offlineMapAreaLabelPlaceholder")}
              className="text-base sm:text-sm"
              maxLength={OFFLINE_AREA_LABEL_MAX_LENGTH}
            />
            {showSuggestionAction ? (
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
                <span className="min-w-0 truncate">
                  {t(locale, "offlineMapSuggestedName")}:{" "}
                  <span className="font-medium text-foreground">
                    {autoName}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLabelTouched(false)
                    setLabel("")
                  }}
                  className="shrink-0 cursor-pointer font-medium text-primary underline-offset-2 hover:underline"
                >
                  {t(locale, "offlineMapUseSuggestedName")}
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {t(locale, "offlineMapNameFromMap")}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border p-3">
            <Label className="text-xs font-medium">
              {t(locale, "offlineMapZoomRange")}: {minZoom} – {maxZoom}
            </Label>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-[11px] text-muted-foreground">
                  {t(locale, "offlineMapMinZoom")} {minZoom}
                </span>
                <input
                  type="range"
                  min={OFFLINE_AREA_MIN_ZOOM}
                  max={OFFLINE_AREA_MAX_ZOOM}
                  step={1}
                  value={minZoom}
                  onChange={(e) => handleMinZoomChange(Number(e.target.value))}
                  className="h-4 w-full accent-primary"
                  aria-label={`${t(locale, "offlineMapMinZoom")} (${minZoom})`}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-[11px] text-muted-foreground">
                  {t(locale, "offlineMapMaxZoom")} {maxZoom}
                </span>
                <input
                  type="range"
                  min={OFFLINE_AREA_MIN_ZOOM}
                  max={OFFLINE_AREA_MAX_ZOOM}
                  step={1}
                  value={maxZoom}
                  onChange={(e) => handleMaxZoomChange(Number(e.target.value))}
                  className="h-4 w-full accent-primary"
                  aria-label={`${t(locale, "offlineMapMaxZoom")} (${maxZoom})`}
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
                  {tileCount.toLocaleString()} /{" "}
                  {OFFLINE_AREA_MAX_TILES.toLocaleString()}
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

          {(isLargeSelection || isLowStorage) && !overCap && (
            <Alert className="rounded-2xl border-amber-500/40 bg-amber-500/10 py-2 text-amber-900 dark:text-amber-200">
              <AlertDescription className="text-xs">
                {t(locale, "offlineMapStorageWarning")}
              </AlertDescription>
            </Alert>
          )}

          {featuredJob && (
            <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
                  {featuredJob.finished ? (
                    featuredJobPaused ? (
                      <Square className="size-3.5 text-amber-600 dark:text-amber-400" />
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
                        : featuredJobPaused
                          ? t(locale, "offlineMapPaused")
                          : t(locale, "offlineMapDone")
                      : `${t(locale, "offlineMapDownloading")}...`}
                  </span>
                  {featuredArea && (
                    <span className="truncate font-normal text-muted-foreground">
                      · {featuredArea.label}
                    </span>
                  )}
                </div>
                {!featuredJob.finished ? (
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
                ) : featuredJobPaused && featuredArea ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 rounded-full px-2.5 text-[11px]"
                    disabled={starting || preparingStart || hasActiveJob}
                    onClick={() =>
                      void requestStart({ kind: "area", area: featuredArea })
                    }
                  >
                    <Play className="mr-1 size-3" />
                    {t(locale, "offlineMapResume")}
                  </Button>
                ) : null}
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    featuredJobComplete
                      ? "bg-emerald-500"
                      : featuredJobPaused
                        ? "bg-amber-500"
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
              {featuredJob.error === "quota_exceeded" && (
                <Alert variant="destructive" className="rounded-xl py-2">
                  <AlertDescription className="text-[11px]">
                    {t(locale, "offlineMapQuotaExceeded")}
                  </AlertDescription>
                </Alert>
              )}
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
                  const areaUnfinished = isAreaUnfinished(area)
                  const areaPaused = !areaActive && areaUnfinished
                  const areaDone =
                    areaActive && areaJob
                      ? areaJob.done
                      : typeof area.download_cursor === "number"
                        ? area.download_cursor
                        : (area.downloaded_tiles ?? 0)
                  const areaTotal =
                    areaActive && areaJob ? areaJob.total : area.tileCount
                  const areaPct =
                    areaTotal > 0
                      ? Math.min(100, Math.round((areaDone / areaTotal) * 100))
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
                            {styleDisplayName(area.styleId, locale)} ·{" "}
                            {area.minZoom}–{area.maxZoom} ·{" "}
                            {area.tileCount.toLocaleString()}{" "}
                            {t(locale, "offlineMapTiles").toLowerCase()} ·{" "}
                            {formatBytes(estimateBytes(area.tileCount), locale)}
                            {typeof area.downloaded_tiles === "number" &&
                            area.downloaded_tiles > 0
                              ? ` · ${area.downloaded_tiles.toLocaleString()} ${t(locale, "offlineMapAreaSavedAt").toLowerCase()}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      {(areaActive || areaPaused) && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full transition-[width] duration-200 ${
                                areaPaused ? "bg-amber-500" : "bg-primary"
                              }`}
                              style={{ width: `${areaPct}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {areaPaused
                              ? t(locale, "offlineMapPaused")
                              : t(locale, "offlineMapDownloading")}{" "}
                            {areaDone.toLocaleString()} /{" "}
                            {areaTotal.toLocaleString()}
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
                            disabled={
                              starting ||
                              preparingStart ||
                              hasActiveJob ||
                              areaActive
                            }
                            onClick={() => handleUpdateArea(area)}
                          >
                            {areaPaused ? (
                              <Play className="mr-1 size-3" />
                            ) : (
                              <RefreshCw className="mr-1 size-3" />
                            )}
                            {areaPaused
                              ? t(locale, "offlineMapResume")
                              : t(locale, "offlineMapUpdate")}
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

        {pendingConfirm && (
          <div className="shrink-0 space-y-2 border-t border-amber-500/30 bg-amber-500/10 px-4 py-2.5 sm:px-6">
            <p className="text-xs font-semibold text-amber-950 dark:text-amber-100">
              {t(locale, "offlineMapLargeDownloadConfirm")}
            </p>
            <p className="text-[10.5px] leading-snug text-amber-900/90 dark:text-amber-200/90">
              {t(locale, "offlineMapStorageWarning")}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-full px-2.5 text-[11px]"
                onClick={() => setPendingConfirm(null)}
              >
                {t(locale, "cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-full px-3 text-[11px]"
                disabled={starting || preparingStart || hasActiveJob}
                onClick={confirmPendingStart}
              >
                {t(locale, "offlineMapContinue")}
              </Button>
            </div>
          </div>
        )}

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
            className="flex-2 rounded-full sm:flex-none"
            disabled={
              starting ||
              preparingStart ||
              pendingConfirm !== null ||
              overCap ||
              !downloadable ||
              swReady === false ||
              hasActiveJob ||
              tileCount === 0
            }
            onClick={handleDownloadNew}
          >
            <Download className="mr-1.5 size-3.5" />
            {starting || preparingStart
              ? t(locale, "pleaseWait")
              : t(locale, "offlineMapDownload")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
