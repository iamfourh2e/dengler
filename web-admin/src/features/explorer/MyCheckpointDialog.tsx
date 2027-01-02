import { type ClipboardEvent as ReactClipboardEvent, useEffect, useRef, useState } from "react"
import { ClipboardPaste, Crosshair, ImagePlus, MapPin, RefreshCw, X } from "lucide-react"
import { API_BASE } from "@/api/client"
import {
  CATEGORIES,
  PROVINCES,
  type AccessType,
  type CheckpointCategory,
  type EmergencyContact,
  type Facility,
  type GeoPoint,
  type Locale,
  type Province,
  type SafetyLevel,
  type SignalCoverage,
  type UserCheckpoint,
  type UserCheckpointPhoto,
} from "@/api/types"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { CambodiaMap, type MapStyleId } from "@/components/CambodiaMap"
import { KeywordTagsInput } from "@/components/KeywordTagsInput"
import { SignalCoveragePicker } from "@/components/SignalCoveragePicker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ResponsiveModal } from "@/components/ui/responsive-modal"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { getCurrentGpsPosition, getGpsErrorKey, GpsError } from "@/lib/gps"
import {
  extractImagesFromClipboardData,
  prepareImageFileForUpload,
  readImagesFromNavigatorClipboard,
} from "@/lib/clipboard-image"
import { t } from "@/lib/i18n"
import {
  ACCESS_TYPE_OPTIONS,
  FACILITY_OPTIONS,
  SAFETY_LEVEL_OPTIONS,
  categoryLabel,
  provinceLabel,
} from "@/lib/labels"
import {
  appendKeywordsToNotes,
  extractKeywordsFromNotes,
} from "@/lib/place-search"
import { inferProvinceFromCoords, isPointInCambodia } from "@/lib/osm-lookup"
import type { UpsertUserCheckpointResult } from "@/lib/user-checkpoint-runtime"
import {
  DEFAULT_SIGNAL_COVERAGE,
  USER_CHECKPOINT_MAX_PHOTO_BYTES,
  USER_CHECKPOINT_MAX_PHOTOS,
  USER_CHECKPOINT_MAX_PHOTOS_TOTAL_BYTES,
  compressImageToDataUrl,
  dataUrlDecodedBytes,
  validateUserCheckpointInput,
  type UserCheckpointInput,
  type UserCheckpointValidationCode,
} from "@/lib/user-checkpoints"

const DEFAULT_POINT: GeoPoint = { lng: 104.18, lat: 10.61 }

function validationMessage(
  locale: Locale,
  code?: UserCheckpointValidationCode
): string {
  switch (code) {
    case "nameRequired":
      return t(locale, "validationNameRequired")
    case "nameTooLong":
      return t(locale, "validationNameTooLong")
    case "outsideCambodia":
      return t(locale, "validationOutsideCambodia")
    case "notesTooLong":
      return t(locale, "validationNotesTooLong")
    case "summaryTooLong":
      return t(locale, "validationSummaryTooLong")
    case "tooManyPhotos":
      return t(locale, "validationTooManyPhotos")
    case "photoTooLarge":
      return t(locale, "validationPhotoTooLarge")
    case "photosTotalTooLarge":
      return t(locale, "validationPhotosTotalTooLarge")
    case "invalidCategory":
      return t(locale, "validationInvalidCategory")
    case "invalidProvince":
      return t(locale, "validationInvalidProvince")
    default:
      return t(locale, "validationNameRequired")
  }
}

function newPhotoId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `ph_${crypto.randomUUID()}`
  }
  return `ph_${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function photoPreviewSrc(photo: UserCheckpointPhoto): string | null {
  if (photo.data_url) return photo.data_url
  if (!photo.url) return null
  if (photo.url.startsWith("http") || photo.url.startsWith("data:"))
    return photo.url
  return `${API_BASE}${photo.url.startsWith("/") ? "" : "/"}${photo.url}`
}

export interface MyCheckpointDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  locale: Locale
  editing?: UserCheckpoint | null
  initialPoint?: GeoPoint | null
  mapStyle?: MapStyleId
  onSave: (
    input: UserCheckpointInput,
    existingId?: string
  ) => Promise<UpsertUserCheckpointResult>
  onSaved?: (checkpoint: UserCheckpoint, storageWarning?: string) => void
}

export function MyCheckpointDialog({
  open,
  onOpenChange,
  locale,
  editing = null,
  initialPoint = null,
  mapStyle,
  onSave,
  onSaved,
}: MyCheckpointDialogProps) {
  const initialPointRef = useRef(initialPoint)
  useEffect(() => {
    initialPointRef.current = initialPoint
  }, [initialPoint])
  const editingRef = useRef(editing)
  useEffect(() => {
    editingRef.current = editing
  }, [editing])
  const existingKmRef = useRef<{ notesKm: string; summaryKm: string }>({
    notesKm: "",
    summaryKm: "",
  })
  const editingId = editing?.id ?? null

  const [nameEn, setNameEn] = useState("")
  const [nameKm, setNameKm] = useState("")
  const [category, setCategory] = useState<CheckpointCategory>(
    "CHECKPOINT_CATEGORY_ATTRACTION"
  )
  const [province, setProvince] = useState<Province>("PROVINCE_KAMPOT")
  const [safetyLevel, setSafetyLevel] = useState<SafetyLevel>(
    "SAFETY_LEVEL_CAUTION"
  )
  const [summary, setSummary] = useState("")
  const [notes, setNotes] = useState("")
  const [keywords, setKeywords] = useState("")
  const [accessTypes, setAccessTypes] = useState<AccessType[]>([])
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [signal, setSignal] = useState<SignalCoverage>(DEFAULT_SIGNAL_COVERAGE)
  const [contactLabel, setContactLabel] = useState("")
  const [contactPhone, setContactPhone] = useState("")
  const [photos, setPhotos] = useState<UserCheckpointPhoto[]>([])
  const [point, setPoint] = useState<GeoPoint>(DEFAULT_POINT)
  const [mapFocus, setMapFocus] = useState<{
    lng: number
    lat: number
    zoom?: number
  } | null>(null)
  const [latText, setLatText] = useState(String(DEFAULT_POINT.lat))
  const [lngText, setLngText] = useState(String(DEFAULT_POINT.lng))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoDragging, setPhotoDragging] = useState(false)
  const [photoHint, setPhotoHint] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const photoZoneRef = useRef<HTMLDivElement | null>(null)

  /* eslint-disable react-hooks/set-state-in-effect -- form fields are intentionally reset when the dialog opens or switches record */
  useEffect(() => {
    if (!open) return
    setError(null)
    setSaving(false)
    setPhotoBusy(false)
    setLocating(false)
    // The dialog edits EN text; remember any KM-only notes/summary from the opened
    // record so saving an EN edit does not silently drop the Khmer text. The record is
    // read through a ref so background sync replacing the `editing` object while the
    // dialog is open does not reset unsaved fields.
    const currentEditing = editingId ? editingRef.current : null
    if (currentEditing) {
      existingKmRef.current = {
        notesKm: currentEditing.notes?.km ?? "",
        summaryKm: currentEditing.safety_summary?.km ?? "",
      }
      setNameEn(currentEditing.name.en ?? "")
      setNameKm(currentEditing.name.km ?? "")
      setCategory(currentEditing.category)
      setProvince(currentEditing.province)
      setSafetyLevel(currentEditing.safety_level ?? "SAFETY_LEVEL_CAUTION")
      const extractedKw = extractKeywordsFromNotes(currentEditing.notes?.en ?? "")
      setSummary(currentEditing.safety_summary?.en ?? "")
      setNotes(extractedKw.notesWithoutKeywords)
      setKeywords(extractedKw.keywords)
      setAccessTypes(currentEditing.access_types ?? [])
      setFacilities(currentEditing.facilities ?? [])
      setSignal(currentEditing.signal_coverage ?? DEFAULT_SIGNAL_COVERAGE)
      setContactLabel(currentEditing.emergency_contacts?.[0]?.label?.en ?? "")
      setContactPhone(currentEditing.emergency_contacts?.[0]?.phone ?? "")
      setPhotos(
        currentEditing.photos
          ? currentEditing.photos.map((p) => ({ ...p }))
          : []
      )
      setPoint(currentEditing.location)
      setLatText(String(currentEditing.location.lat))
      setLngText(String(currentEditing.location.lng))
      setMapFocus({
        lng: currentEditing.location.lng,
        lat: currentEditing.location.lat,
        zoom: 15,
      })
    } else {
      existingKmRef.current = { notesKm: "", summaryKm: "" }
      const candidate = initialPointRef.current
      const pt =
        candidate && isPointInCambodia(candidate.lng, candidate.lat)
          ? candidate
          : DEFAULT_POINT
      setNameEn("")
      setNameKm("")
      setCategory("CHECKPOINT_CATEGORY_ATTRACTION")
      setProvince(inferProvinceFromCoords(pt.lng, pt.lat))
      setSafetyLevel("SAFETY_LEVEL_CAUTION")
      setSummary("")
      setNotes("")
      setKeywords("")
      setAccessTypes([])
      setFacilities([])
      setSignal(DEFAULT_SIGNAL_COVERAGE)
      setContactLabel("")
      setContactPhone("")
      setPhotos([])
      setPoint(pt)
      setLatText(String(pt.lat))
      setLngText(String(pt.lng))
      setMapFocus({ lng: pt.lng, lat: pt.lat, zoom: 15 })
    }
  }, [open, editingId])
  /* eslint-enable react-hooks/set-state-in-effect */

  const applyPoint = (pt: GeoPoint, recenter: boolean) => {
    const next = {
      lng: Number(pt.lng.toFixed(6)),
      lat: Number(pt.lat.toFixed(6)),
    }
    setPoint(next)
    setLatText(String(next.lat))
    setLngText(String(next.lng))
    setProvince(inferProvinceFromCoords(next.lng, next.lat))
    if (recenter) {
      setMapFocus({ ...next, zoom: 15 })
    }
  }

  const handlePickLocation = (pt: GeoPoint) => {
    setError(null)
    applyPoint(pt, false)
  }

  const handleUseMyLocation = async () => {
    setLocating(true)
    try {
      const fix = await getCurrentGpsPosition({
        highAccuracyTimeoutMs: 7000,
        fallbackTimeoutMs: 8000,
      })
      const pt = { lng: fix.lng, lat: fix.lat }
      if (!isPointInCambodia(pt.lng, pt.lat)) {
        setError(t(locale, "validationOutsideCambodia"))
        return
      }
      setError(null)
      applyPoint(pt, true)
    } catch (err) {
      const key =
        err instanceof GpsError ? getGpsErrorKey(err.code) : "gpsError"
      setError(t(locale, key))
    } finally {
      setLocating(false)
    }
  }

  const handleAddPhotos = async (files: File[]) => {
    if (files.length === 0) return
    setError(null)
    setPhotoHint(null)
    setPhotoBusy(true)
    try {
      const remaining = USER_CHECKPOINT_MAX_PHOTOS - photos.length
      if (remaining <= 0) {
        setError(t(locale, "validationTooManyPhotos"))
        return
      }
      let current = [...photos]
      let totalBytes = current.reduce(
        (sum, p) => sum + (p.data_url ? dataUrlDecodedBytes(p.data_url) : 0),
        0
      )
      for (const rawFile of files.slice(0, remaining)) {
        const file = await prepareImageFileForUpload(rawFile)
        const dataUrl = await compressImageToDataUrl(
          file,
          USER_CHECKPOINT_MAX_PHOTO_BYTES
        )
        if (!dataUrl) {
          setError(t(locale, "validationPhotoTooLarge"))
          continue
        }
        const bytes = dataUrlDecodedBytes(dataUrl)
        if (bytes > USER_CHECKPOINT_MAX_PHOTO_BYTES) {
          setError(t(locale, "validationPhotoTooLarge"))
          continue
        }
        if (totalBytes + bytes > USER_CHECKPOINT_MAX_PHOTOS_TOTAL_BYTES) {
          setError(t(locale, "validationPhotosTotalTooLarge"))
          continue
        }
        totalBytes += bytes
        current = [...current, { id: newPhotoId(), data_url: dataUrl }]
        setPhotos(current)
      }
    } finally {
      setPhotoBusy(false)
    }
  }

  const handlePhotoPasteEvent = (e: ReactClipboardEvent) => {
    if (photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS) return
    const imgs = extractImagesFromClipboardData(
      e.clipboardData,
      USER_CHECKPOINT_MAX_PHOTOS - photos.length
    )
    if (imgs.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    void handleAddPhotos(imgs)
  }

  const handlePhotoPasteClick = async () => {
    if (photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS) return
    setPhotoHint(null)
    try {
      const imgs = await readImagesFromNavigatorClipboard(
        USER_CHECKPOINT_MAX_PHOTOS - photos.length
      )
      if (imgs.length === 0) {
        setPhotoHint(t(locale, "clipboardNoImage"))
        return
      }
      await handleAddPhotos(imgs)
    } catch {
      setPhotoHint(t(locale, "clipboardUseShortcut"))
      photoZoneRef.current?.focus()
    }
  }

  const handleSave = async () => {
    setError(null)
    if (!isPointInCambodia(point.lng, point.lat)) {
      setError(t(locale, "myCheckpointNoLocation"))
      return
    }
    const existing = editingId ? editingRef.current : null
    const existingKm = existingKmRef.current
    const existingContact = existing?.emergency_contacts?.[0]
    const contactLabelEn =
      contactLabel.trim() || t(locale, "emergencyContactFallback")
    const keepContactKm =
      existingContact?.label?.en === contactLabel.trim() &&
      Boolean(existingContact?.label?.km)
    const contacts: EmergencyContact[] | undefined = contactPhone.trim()
      ? [
          {
            label: {
              en: contactLabelEn,
              ...(keepContactKm && existingContact?.label?.km
                ? { km: existingContact.label.km }
                : {}),
            },
            phone: contactPhone.trim(),
            type:
              existingContact?.type ?? "EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
          },
        ]
      : undefined
    const notesEn = appendKeywordsToNotes(notes, keywords)
    const notesKm = existingKm.notesKm.trim()
    const summaryEn = summary.trim()
    const summaryKm = existingKm.summaryKm.trim()
    const input: UserCheckpointInput = {
      name: {
        en: nameEn.trim(),
        ...(nameKm.trim() ? { km: nameKm.trim() } : {}),
      },
      notes:
        notesEn || notesKm
          ? { en: notesEn, ...(notesKm ? { km: notesKm } : {}) }
          : undefined,
      province,
      category,
      location: point,
      safety_level: safetyLevel,
      safety_summary:
        summaryEn || summaryKm
          ? { en: summaryEn, ...(summaryKm ? { km: summaryKm } : {}) }
          : undefined,
      access_types: accessTypes.length > 0 ? accessTypes : undefined,
      facilities: facilities.length > 0 ? facilities : undefined,
      signal_coverage: signal,
      emergency_contacts: contacts,
      photos: photos.length > 0 ? photos : undefined,
    }
    const validation = validateUserCheckpointInput(input)
    if (!validation.ok) {
      setError(validationMessage(locale, validation.code))
      return
    }
    setSaving(true)
    try {
      const res = await onSave(input, existing?.id)
      if (res.error === "quota") {
        setError(t(locale, "myCheckpointQuota"))
        return
      }
      if (!res.checkpoint) {
        setError(t(locale, "myCheckpointStorageFull"))
        return
      }
      const warning =
        res.error === "storage"
          ? t(locale, "myCheckpointStorageFull")
          : undefined
      onSaved?.(res.checkpoint, warning)
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(locale, "myCheckpointStorageFull")
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      disabled={saving}
      maxWidthClass="sm:max-w-2xl"
      icon={
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
          <MapPin className="size-4" />
        </span>
      }
      title={
        editing ? t(locale, "editMyCheckpoint") : t(locale, "addMyCheckpoint")
      }
      subtitle={t(locale, "personalCheckpointPrivacy")}
      bodyClassName="space-y-3"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="flex-1 rounded-full sm:flex-none"
            onClick={() => onOpenChange(false)}
          >
            {t(locale, "cancel")}
          </Button>
          <Button
            type="button"
            className="flex-2 rounded-full sm:flex-none"
            disabled={
              saving || photoBusy || !isPointInCambodia(point.lng, point.lat)
            }
            onClick={() => void handleSave()}
          >
            {saving ? t(locale, "pleaseWait") : t(locale, "save")}
          </Button>
        </>
      }
    >
      <div onPaste={handlePhotoPasteEvent} className="space-y-3">
      <Alert className="rounded-2xl border-violet-500/30 bg-violet-500/8 py-2">
        <AlertDescription className="text-[11.5px] leading-relaxed">
          {t(locale, "myCheckpointBadge")}
        </AlertDescription>
      </Alert>

      {error && (
        <Alert variant="destructive" className="rounded-2xl py-2">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        <div className="space-y-1">
          <Label className="text-xs font-medium">
            {t(locale, "placeNameEn")}
          </Label>
          <Input
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder={t(locale, "myCheckpointNamePlaceholder")}
            className="text-base sm:text-sm"
            maxLength={120}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-medium">
            {t(locale, "placeNameKm")}
          </Label>
          <Input
            value={nameKm}
            onChange={(e) => setNameKm(e.target.value)}
            placeholder={t(locale, "myCheckpointNamePlaceholder")}
            className="text-base sm:text-sm"
            maxLength={160}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <div className="min-w-0 space-y-1">
          <Label className="text-xs font-medium">{t(locale, "category")}</Label>
          <Select
            value={category}
            onValueChange={(v) => v && setCategory(v as CheckpointCategory)}
          >
            <SelectTrigger className="w-full text-xs sm:text-sm">
              <SelectValue>
                <span className="inline-flex items-center gap-2">
                  <CategoryPinIcon category={category} size={16} />
                  {categoryLabel(category, locale)}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  <span className="inline-flex items-center gap-2">
                    <CategoryPinIcon category={c.value} size={16} />
                    {categoryLabel(c.value, locale)}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1">
          <Label className="text-xs font-medium">{t(locale, "province")}</Label>
          <Select
            value={province}
            onValueChange={(v) => v && setProvince(v as Province)}
          >
            <SelectTrigger className="w-full text-xs sm:text-sm">
              <SelectValue>{provinceLabel(province, locale)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {PROVINCES.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {provinceLabel(p.value, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs font-medium">
          {t(locale, "safetyLevel")}
        </Label>
        <Select
          value={safetyLevel}
          onValueChange={(v) => v && setSafetyLevel(v as SafetyLevel)}
        >
          <SelectTrigger className="w-full text-xs sm:text-sm">
            <SelectValue>
              {t(
                locale,
                SAFETY_LEVEL_OPTIONS.find((o) => o.value === safetyLevel)
                  ?.key ?? "caution"
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SAFETY_LEVEL_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {t(locale, opt.key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        onPaste={handlePhotoPasteEvent}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3"
      >
        <div className="space-y-1">
          <Label className="text-xs font-medium">
            {t(locale, "safetySummaryLabel")}
          </Label>
          <Textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder={t(locale, "safetySummaryPlaceholder")}
            className="text-base sm:text-sm"
            rows={2}
            maxLength={500}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-medium">
            {t(locale, "fieldNotesTips")}
          </Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t(locale, "myCheckpointNotesPlaceholder")}
            className="text-base sm:text-sm"
            rows={2}
            maxLength={2000}
          />
        </div>
      </div>

      <KeywordTagsInput
        value={keywords}
        onChange={setKeywords}
        locale={locale}
        disabled={saving}
      />

      <div className="space-y-2 rounded-2xl border bg-muted/20 p-3">
        <Label className="flex items-center gap-1.5 text-xs font-medium">
          <Crosshair className="size-3.5 text-muted-foreground" />
          {t(locale, "pickExactLocation")}
        </Label>
        <div className="relative h-47.5 overflow-hidden rounded-xl border sm:h-60">
          <CambodiaMap
            locale={locale}
            defaultStyle={mapStyle}
            selectedPoint={point}
            selectedCategory={category}
            selectedSafetyLevel={safetyLevel}
            previewRadiusM={120}
            focusTarget={mapFocus}
            onPickLocation={handlePickLocation}
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 rounded-full text-xs"
            disabled={locating}
            onClick={handleUseMyLocation}
          >
            {locating ? (
              <RefreshCw className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Crosshair className="mr-1.5 size-3.5" />
            )}
            {t(locale, "useMyLocation")}
          </Button>
          <div className="min-w-24 flex-1 space-y-0.5">
            <Label className="text-[10px] text-muted-foreground">
              {t(locale, "latitude")}
            </Label>
            <Input
              type="number"
              step="0.000001"
              value={latText}
              onChange={(e) => {
                setLatText(e.target.value)
                const val = parseFloat(e.target.value)
                if (Number.isFinite(val)) {
                  setPoint((prev) => ({ ...prev, lat: val }))
                  if (Number.isFinite(point.lng)) {
                    setProvince(inferProvinceFromCoords(point.lng, val))
                  }
                } else {
                  // Keep the invalid state explicit so saving cannot silently use the
                  // previous coordinates while the field shows something else.
                  setPoint((prev) => ({ ...prev, lat: Number.NaN }))
                }
              }}
              onBlur={() => {
                if (isPointInCambodia(point.lng, point.lat)) {
                  setMapFocus({ ...point, zoom: 15 })
                }
              }}
              className="h-8 text-base sm:text-xs"
            />
          </div>
          <div className="min-w-24 flex-1 space-y-0.5">
            <Label className="text-[10px] text-muted-foreground">
              {t(locale, "longitude")}
            </Label>
            <Input
              type="number"
              step="0.000001"
              value={lngText}
              onChange={(e) => {
                setLngText(e.target.value)
                const val = parseFloat(e.target.value)
                if (Number.isFinite(val)) {
                  setPoint((prev) => ({ ...prev, lng: val }))
                  if (Number.isFinite(point.lat)) {
                    setProvince(inferProvinceFromCoords(val, point.lat))
                  }
                } else {
                  setPoint((prev) => ({ ...prev, lng: Number.NaN }))
                }
              }}
              onBlur={() => {
                if (isPointInCambodia(point.lng, point.lat)) {
                  setMapFocus({ ...point, zoom: 15 })
                }
              }}
              className="h-8 text-base sm:text-xs"
            />
          </div>
        </div>
        {!isPointInCambodia(point.lng, point.lat) && (
          <p className="text-[11px] font-medium text-destructive">
            {t(locale, "validationOutsideCambodia")}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border bg-muted/20 p-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">{t(locale, "access")}</Label>
          <div className="flex flex-wrap gap-1.5">
            {ACCESS_TYPE_OPTIONS.map((opt) => {
              const active = accessTypes.includes(opt.value)
              return (
                <Button
                  key={opt.value}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() =>
                    setAccessTypes((prev) =>
                      prev.includes(opt.value)
                        ? prev.filter((x) => x !== opt.value)
                        : [...prev, opt.value]
                    )
                  }
                >
                  {t(locale, opt.key)}
                </Button>
              )
            })}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">
            {t(locale, "facilities")}
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {FACILITY_OPTIONS.map((opt) => {
              const active = facilities.includes(opt.value)
              return (
                <Button
                  key={opt.value}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() =>
                    setFacilities((prev) =>
                      prev.includes(opt.value)
                        ? prev.filter((x) => x !== opt.value)
                        : [...prev, opt.value]
                    )
                  }
                >
                  {t(locale, opt.key)}
                </Button>
              )
            })}
          </div>
        </div>
      </div>

      <SignalCoveragePicker
        value={signal}
        onChange={setSignal}
        locale={locale}
      />

      <div className="space-y-2 rounded-2xl border p-3">
        <Label className="text-xs font-medium">
          {t(locale, "emergencyContact")}
        </Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input
            value={contactLabel}
            onChange={(e) => setContactLabel(e.target.value)}
            placeholder={t(locale, "emergencyContactName")}
            className="h-8 text-base sm:text-xs"
            maxLength={80}
          />
          <Input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder={t(locale, "emergencyContactPhone")}
            className="h-8 text-base sm:text-xs"
            inputMode="tel"
            maxLength={40}
          />
        </div>
      </div>

      <div
        ref={photoZoneRef}
        tabIndex={0}
        onPaste={handlePhotoPasteEvent}
        onDragOver={(e) => {
          if (photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS) return
          if (
            e.dataTransfer?.types?.includes("Files") ||
            (e.dataTransfer?.items?.length ?? 0) > 0
          ) {
            e.preventDefault()
            setPhotoDragging(true)
          }
        }}
        onDragLeave={() => setPhotoDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setPhotoDragging(false)
          if (photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS) return
          const dropped = extractImagesFromClipboardData(
            e.dataTransfer,
            USER_CHECKPOINT_MAX_PHOTOS - photos.length
          )
          if (dropped.length > 0) {
            void handleAddPhotos(dropped)
          }
        }}
        className={`space-y-2 rounded-2xl border p-3 transition outline-none focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 ${
          photoDragging ? "border-dashed border-blue-500 bg-blue-500/8" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <Label className="text-xs font-medium">
              {t(locale, "photosLabel")} ({photos.length}/
              {USER_CHECKPOINT_MAX_PHOTOS})
            </Label>
            <p className="text-[10.5px] leading-snug text-muted-foreground">
              {t(locale, "myCheckpointPhotosHint")} · {t(locale, "pastePhotoHint")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS}
              onClick={() => void handlePhotoPasteClick()}
              title={t(locale, "pastePhotoHint")}
              className="h-8 gap-1.5 rounded-full px-3 text-xs font-medium shadow-xs"
            >
              <ClipboardPaste className="size-3.5" />
              <span>{t(locale, "pastePhoto")}</span>
            </Button>
            <label
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium shadow-xs transition hover:bg-muted ${
                photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS
                  ? "pointer-events-none opacity-50"
                  : ""
              }`}
            >
              {photoBusy ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              <span>{t(locale, "choosePhotos")}</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={
                  photoBusy || photos.length >= USER_CHECKPOINT_MAX_PHOTOS
                }
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  e.target.value = ""
                  void handleAddPhotos(files)
                }}
              />
            </label>
          </div>
        </div>
        {photoHint && (
          <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            {photoHint}
          </p>
        )}
        {photos.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {photos.map((p, idx) => {
              const src = photoPreviewSrc(p)
              return (
                <div
                  key={p.id ?? idx}
                  className="relative overflow-hidden rounded-xl border bg-muted"
                >
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      className="h-20 w-full object-cover"
                    />
                  ) : (
                    <div className="h-20 w-full" />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setPhotos((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white"
                    aria-label={t(locale, "delete")}
                  >
                    <X className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
      </div>
    </ResponsiveModal>
  )
}
