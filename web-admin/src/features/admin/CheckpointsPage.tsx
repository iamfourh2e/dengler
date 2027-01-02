import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { API_BASE, api } from "@/api/client"
import {
  useAdminCheckpoints,
  useDeleteCheckpoint,
  useMe,
  useVerifyCheckpoint,
} from "@/api/queries"
import {
  CATEGORIES,
  PROVINCES,
  type AccessType,
  type Checkpoint,
  type CheckpointCategory,
  type EmergencyContact,
  type EmergencyContactType,
  type Facility,
  type GeoPoint,
  type Locale,
  type Photo,
  type Province,
  type SafetyLevel,
  type SignalStrength,
} from "@/api/types"
import { AdminPaginationBar } from "@/components/AdminPaginationBar"
import { CambodiaMap } from "@/components/CambodiaMap"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { KhmerSongPicker } from "@/components/KhmerSongPicker"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { getCurrentGpsPosition, getGpsErrorKey, GpsError } from "@/lib/gps"
import {
  inferCategoryFromPlaceText,
  parseGoogleMapsDetails,
  splitBilingualPlaceName,
} from "@/lib/location-input"
import { inferProvinceFromCoords } from "@/lib/osm-lookup"
import { t, useLocale, type TranslationKey } from "@/lib/i18n"
import {
  ACCESS_TYPE_OPTIONS,
  EMERGENCY_CONTACT_TYPE_OPTIONS,
  FACILITY_OPTIONS,
  SAFETY_LEVEL_OPTIONS,
  SIGNAL_STRENGTH_OPTIONS,
  categoryLabel,
  enumLabel,
  provinceLabel,
} from "@/lib/labels"
import { composeNotesMetadata, parseNotesMetadata } from "@/lib/reels-audio"
import { KeywordTagsInput } from "@/components/KeywordTagsInput"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

const tk = (
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>
) => t(locale, key as TranslationKey, vars)

interface FormState {
  nameEn: string
  nameKm: string
  notesEn: string
  notesKm: string
  keywords: string
  facebook: string
  youtube: string
  tiktok: string
  song: string
  province: Province
  category: CheckpointCategory
  point: GeoPoint
  safetyLevel: SafetyLevel
  summaryEn: string
  summaryKm: string
  accessTypes: AccessType[]
  facilities: Facility[]
  localKHR: string
  foreignerUSD: string
  feeNoteEn: string
  smart: SignalStrength
  cellcard: SignalStrength
  metfone: SignalStrength
  emergencyContacts: EmergencyContact[]
  photos: Photo[]
  isPublished: boolean
}

const EMPTY_FORM: FormState = {
  nameEn: "",
  nameKm: "",
  notesEn: "",
  notesKm: "",
  keywords: "",
  facebook: "",
  youtube: "",
  tiktok: "",
  song: "",
  province: "PROVINCE_KAMPOT",
  category: "CHECKPOINT_CATEGORY_ATTRACTION",
  point: { lng: 104.18, lat: 10.61 },
  safetyLevel: "SAFETY_LEVEL_SAFE",
  summaryEn: "",
  summaryKm: "",
  accessTypes: ["ACCESS_TYPE_MOTORBIKE"],
  facilities: [],
  localKHR: "",
  foreignerUSD: "",
  feeNoteEn: "",
  smart: "SIGNAL_STRENGTH_GOOD",
  cellcard: "SIGNAL_STRENGTH_WEAK",
  metfone: "SIGNAL_STRENGTH_GOOD",
  emergencyContacts: [],
  photos: [],
  isPublished: true,
}

function formFromCheckpoint(cp: Checkpoint): FormState {
  const parsed = parseNotesMetadata(cp.notes?.en)
  return {
    nameEn: cp.name.en,
    nameKm: cp.name.km ?? "",
    notesEn: parsed.cleanNotes,
    notesKm: cp.notes?.km ?? "",
    keywords: parsed.keywords ?? "",
    facebook: parsed.facebook,
    youtube: parsed.youtube,
    tiktok: parsed.tiktok,
    song: parsed.song,
    province: cp.province,
    category: cp.category,
    point: cp.location,
    safetyLevel: cp.safety.status,
    summaryEn: cp.safety.summary?.en ?? "",
    summaryKm: cp.safety.summary?.km ?? "",
    accessTypes: cp.access_types ?? [],
    facilities: cp.facilities ?? [],
    localKHR: cp.entry_fee?.local_khr ? String(cp.entry_fee.local_khr) : "",
    foreignerUSD: cp.entry_fee?.foreigner_usd
      ? String(cp.entry_fee.foreigner_usd)
      : "",
    feeNoteEn: cp.entry_fee?.note?.en ?? "",
    smart: cp.signal_coverage?.smart ?? "SIGNAL_STRENGTH_NONE",
    cellcard: cp.signal_coverage?.cellcard ?? "SIGNAL_STRENGTH_NONE",
    metfone: cp.signal_coverage?.metfone ?? "SIGNAL_STRENGTH_NONE",
    emergencyContacts: cp.emergency_contacts ?? [],
    photos: cp.photos ?? [],
    isPublished: cp.is_published ?? true,
  }
}

export function CheckpointsPage() {
  const qc = useQueryClient()
  const { locale } = useLocale()
  const dateLocale = locale === "km" ? "km-KH" : "en-US"
  const { data: me } = useMe()
  const [search, setSearch] = useState("")
  const [provinceFilter, setProvinceFilter] = useState<Province | "ALL">("ALL")
  const [pageSize, setPageSize] = useState<number>(100)
  const [tokenStack, setTokenStack] = useState<string[]>([""])
  const currentPageToken = tokenStack[tokenStack.length - 1] ?? ""
  const resetPagination = () => setTokenStack([""])

  const { data, isLoading, isFetching } = useAdminCheckpoints({
    search,
    province: provinceFilter === "ALL" ? undefined : provinceFilter,
    pageSize,
    pageToken: currentPageToken || undefined,
  })
  const verifyMut = useVerifyCheckpoint()
  const deleteMut = useDeleteCheckpoint()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [locationPaste, setLocationPaste] = useState("")
  const [resolvingLocation, setResolvingLocation] = useState(false)
  const [locatingGps, setLocatingGps] = useState(false)
  const [locationPasteError, setLocationPasteError] = useState<string | null>(
    null
  )

  // New emergency contact inline inputs
  const [newContactLabel, setNewContactLabel] = useState("")
  const [newContactPhone, setNewContactPhone] = useState("")
  const [newContactType, setNewContactType] = useState<EmergencyContactType>(
    "EMERGENCY_CONTACT_TYPE_RANGER"
  )

  const checkpoints = data?.checkpoints ?? []
  const totalCount = data?.total_count ?? checkpoints.length
  const nextPageToken = data?.next_page_token ?? ""
  const pageNumber = tokenStack.length
  const isAdmin = me?.role === "USER_ROLE_ADMIN"

  const openCreate = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setLocationPaste("")
    setLocationPasteError(null)
    setDialogOpen(true)
  }

  const openEdit = (cp: Checkpoint) => {
    setEditingId(cp.id)
    setForm(formFromCheckpoint(cp))
    setFormError(null)
    setLocationPaste("")
    setLocationPasteError(null)
    setDialogOpen(true)
  }

  const handleApplyLocationInput = async (rawOverride?: string) => {
    const raw = (rawOverride ?? locationPaste).trim()
    if (!raw) return
    setLocationPasteError(null)

    const local = parseGoogleMapsDetails(raw)
    if (local.point) {
      setForm((f) => ({
        ...f,
        point: local.point!,
        province: inferProvinceFromCoords(local.point!.lng, local.point!.lat),
        nameEn: f.nameEn.trim() || local.nameEn,
        nameKm: f.nameKm.trim() || local.nameKm,
        category: local.inferredCategory ?? f.category,
      }))
    }

    const isHttpUrl = /^https?:\/\//i.test(raw)
    if (!local.point && !isHttpUrl) {
      setLocationPasteError(tk(locale, "checkpointsAdminPasteLocationInvalid"))
      return
    }

    if (isHttpUrl) {
      setResolvingLocation(true)
      try {
        const res = await api.resolveMapLocation(raw)
        const splitFromServer = res.place_name
          ? splitBilingualPlaceName(res.place_name)
          : null
        const resolvedEn = res.name_en || splitFromServer?.nameEn || ""
        const resolvedKm = res.name_km || splitFromServer?.nameKm || ""
        const cat =
          inferCategoryFromPlaceText(
            `${resolvedEn} ${resolvedKm} ${res.description ?? ""}`
          ) ?? local.inferredCategory
        const foundPhoto = res.image_url || res.image_urls?.[0] || ""

        setForm((f) => {
          const nextPt =
            Number.isFinite(res.lat) && Number.isFinite(res.lng)
              ? { lat: res.lat, lng: res.lng }
              : f.point
          const nextPhotos =
            foundPhoto && !f.photos.some((p) => p.url === foundPhoto)
              ? [
                  ...f.photos,
                  {
                    url: foundPhoto,
                    caption: resolvedEn ? { en: resolvedEn } : undefined,
                  },
                ]
              : f.photos
          return {
            ...f,
            point: nextPt,
            province: inferProvinceFromCoords(nextPt.lng, nextPt.lat),
            nameEn: f.nameEn.trim() || resolvedEn,
            nameKm: f.nameKm.trim() || resolvedKm,
            category: cat ?? f.category,
            photos: nextPhotos,
          }
        })
      } catch (err) {
        if (!local.point) {
          setLocationPasteError(
            err instanceof Error
              ? err.message
              : tk(locale, "checkpointsAdminPasteLocationResolveFailed")
          )
        }
      } finally {
        setResolvingLocation(false)
      }
    }
  }

  const toggleAccess = (val: AccessType) => {
    setForm((f) => ({
      ...f,
      accessTypes: f.accessTypes.includes(val)
        ? f.accessTypes.filter((x) => x !== val)
        : [...f.accessTypes, val],
    }))
  }

  const toggleFacility = (val: Facility) => {
    setForm((f) => ({
      ...f,
      facilities: f.facilities.includes(val)
        ? f.facilities.filter((x) => x !== val)
        : [...f.facilities, val],
    }))
  }

  const addEmergencyContact = () => {
    if (!newContactLabel.trim() || !newContactPhone.trim()) return
    setForm((f) => ({
      ...f,
      emergencyContacts: [
        ...f.emergencyContacts,
        {
          label: { en: newContactLabel.trim() },
          phone: newContactPhone.trim(),
          type: newContactType,
        },
      ],
    }))
    setNewContactLabel("")
    setNewContactPhone("")
  }

  const removeEmergencyContact = (idx: number) => {
    setForm((f) => ({
      ...f,
      emergencyContacts: f.emergencyContacts.filter((_, i) => i !== idx),
    }))
  }

  const handleUploadPhoto = async (file: File | undefined) => {
    if (!file) return
    setFormError(null)
    setUploading(true)
    try {
      const res = await api.uploadMedia(file)
      setForm((f) => ({
        ...f,
        photos: [
          ...f.photos,
          {
            url: res.url,
            caption: {
              en:
                f.nameEn.trim() ||
                tk(locale, "checkpointsAdminPhotoCaptionFallback"),
            },
          },
        ],
      }))
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tk(locale, "checkpointsAdminPhotoUploadFailed")
      )
    } finally {
      setUploading(false)
    }
  }

  const handleSave = async () => {
    setFormError(null)
    setSaving(true)
    try {
      const entryFee =
        form.localKHR || form.foreignerUSD || form.feeNoteEn.trim()
          ? {
              local_khr: Number(form.localKHR) || 0,
              foreigner_usd: Number(form.foreignerUSD) || 0,
              note: form.feeNoteEn.trim()
                ? { en: form.feeNoteEn.trim() }
                : undefined,
            }
          : undefined

      const signalCoverage = {
        smart: form.smart,
        cellcard: form.cellcard,
        metfone: form.metfone,
      }

      const mergedNotesEn = composeNotesMetadata({
        cleanNotes: form.notesEn,
        keywords: form.keywords,
        facebook: form.facebook,
        youtube: form.youtube,
        tiktok: form.tiktok,
        song: form.song,
      })

      if (editingId) {
        await api.updateCheckpoint(
          editingId,
          {
            name: { en: form.nameEn.trim(), km: form.nameKm.trim() },
            notes: { en: mergedNotesEn, km: form.notesKm.trim() },
            province: form.province,
            category: form.category,
            location: form.point,
            safety: {
              status: form.safetyLevel,
              summary: { en: form.summaryEn.trim(), km: form.summaryKm.trim() },
            },
            access_types: form.accessTypes,
            facilities: form.facilities,
            entry_fee: entryFee,
            signal_coverage: signalCoverage,
            emergency_contacts: form.emergencyContacts,
            photos: form.photos,
            is_published: form.isPublished,
          },
          [
            "name",
            "notes",
            "province",
            "category",
            "location",
            "safety.status",
            "safety.summary",
            "access_types",
            "facilities",
            "entry_fee",
            "signal_coverage",
            "emergency_contacts",
            "photos",
            "is_published",
          ]
        )
      } else {
        await api.createCheckpoint({
          name: { en: form.nameEn.trim(), km: form.nameKm.trim() },
          notes: { en: mergedNotesEn, km: form.notesKm.trim() },
          province: form.province,
          category: form.category,
          location: form.point,
          safety_level: form.safetyLevel,
          safety_summary: {
            en: form.summaryEn.trim(),
            km: form.summaryKm.trim(),
          },
          access_types: form.accessTypes,
          facilities: form.facilities,
          entry_fee: entryFee,
          signal_coverage: signalCoverage,
          emergency_contacts: form.emergencyContacts,
          photos: form.photos,
          is_published: form.isPublished,
        })
      }

      await qc.invalidateQueries({ queryKey: ["checkpoints"] })
      await qc.invalidateQueries({ queryKey: ["map-bundle"] })
      setDialogOpen(false)
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tk(locale, "checkpointsAdminSaveFailed")
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col space-y-3 md:h-full md:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t(locale, "checkpoints")}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {tk(locale, "checkpointsAdminSubtitle")}
          </p>
        </div>

        <Button size="sm" onClick={openCreate}>
          <Plus className="mr-1.5 size-4" />
          {t(locale, "newCheckpoint")}
        </Button>
      </div>

      <Card size="sm" className="md:min-h-0 md:flex-1">
        <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm sm:text-base">
            {tk(locale, "checkpointsAdminAllCheckpoints", {
              count: totalCount.toLocaleString(),
            })}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={provinceFilter}
              onValueChange={(v) => {
                setProvinceFilter((v ?? "ALL") as Province | "ALL")
                resetPagination()
              }}
            >
              <SelectTrigger className="h-9 w-40 text-xs">
                <SelectValue>
                  {provinceFilter === "ALL"
                    ? t(locale, "allProvinces")
                    : provinceLabel(provinceFilter, locale)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t(locale, "allProvinces")}</SelectItem>
                {PROVINCES.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {provinceLabel(p.value, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  resetPagination()
                }}
                placeholder={tk(locale, "checkpointsAdminFilterPlaceholder")}
                className="pl-9"
              />
            </div>
            <AdminPaginationBar
              compact
              locale={locale}
              summary=""
              page={pageNumber}
              hasPrev={pageNumber > 1}
              hasNext={Boolean(nextPageToken)}
              loading={isFetching}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100, 200, 500, 1000]}
              onPageSizeChange={(n) => {
                setPageSize(n)
                resetPagination()
              }}
              onPrev={() =>
                setTokenStack((prev) =>
                  prev.length > 1 ? prev.slice(0, -1) : prev
                )
              }
              onNext={() => {
                if (nextPageToken)
                  setTokenStack((prev) => [...prev, nextPageToken])
              }}
            />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col space-y-2.5 md:min-h-0 md:flex-1">
          <Table
            dense
            containerClassName="max-h-[65dvh] min-h-[260px] overflow-auto overscroll-contain rounded-xl border md:max-h-none md:min-h-0 md:flex-1"
          >
            <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)]">
                <TableRow>
                  <TableHead>{tk(locale, "checkpointsAdminColName")}</TableHead>
                  <TableHead>{t(locale, "province")}</TableHead>
                  <TableHead>{t(locale, "category")}</TableHead>
                  <TableHead>
                    {tk(locale, "checkpointsAdminColSafety")}
                  </TableHead>
                  <TableHead>
                    {tk(locale, "checkpointsAdminColStatus")}
                  </TableHead>
                  <TableHead>{t(locale, "verified")}</TableHead>
                  <TableHead className="text-right">
                    {t(locale, "actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checkpoints.map((cp) => (
                  <TableRow key={cp.id}>
                    <TableCell className="max-w-56">
                      <p className="truncate font-medium leading-tight">
                        {cp.name.en}
                      </p>
                      {cp.name.km && (
                        <p className="truncate text-[11px] leading-tight text-muted-foreground">
                          {cp.name.km}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{provinceLabel(cp.province, locale)}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5">
                        <CategoryPinIcon category={cp.category} size={15} />
                        <span>{categoryLabel(cp.category, locale)}</span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <SafetyBadge
                        level={cp.safety.status}
                        isStale={cp.safety.is_stale}
                        locale={locale}
                      />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={cp.is_published ? "default" : "secondary"}
                      >
                        {cp.is_published
                          ? tk(locale, "checkpointsAdminPublished")
                          : tk(locale, "checkpointsAdminDraft")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {cp.safety.last_verified_at
                        ? new Date(
                            cp.safety.last_verified_at
                          ).toLocaleDateString(dateLocale)
                        : t(locale, "never")}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => openEdit(cp)}
                        >
                          <Pencil className="mr-1 size-3" />
                          {t(locale, "edit")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={verifyMut.isPending}
                          onClick={() => verifyMut.mutate({ id: cp.id })}
                        >
                          <CheckCircle2 className="mr-1 size-3" />
                          {tk(locale, "checkpointsAdminVerify")}
                        </Button>
                        {isAdmin && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-destructive"
                            disabled={deleteMut.isPending}
                            onClick={() => deleteMut.mutate(cp.id)}
                            aria-label={tk(
                              locale,
                              "checkpointsAdminDeleteCheckpoint"
                            )}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {!isLoading && checkpoints.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-muted-foreground"
                    >
                      {tk(locale, "checkpointsAdminNoCheckpoints")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          <AdminPaginationBar
            locale={locale}
            summary={tk(locale, "checkpointsAdminPagination", {
              page: pageNumber,
              shown: checkpoints.length,
              total: totalCount.toLocaleString(),
            })}
            page={pageNumber}
            hasPrev={pageNumber > 1}
            hasNext={Boolean(nextPageToken)}
            loading={isFetching}
            onPrev={() =>
              setTokenStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
            }
            onNext={() => {
              if (nextPageToken)
                setTokenStack((prev) => [...prev, nextPageToken])
            }}
          />
        </CardContent>
      </Card>

      {/* Complete Create / Edit Checkpoint Dialog */}
      <ResponsiveModal
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        disabled={saving}
        maxWidthClass="sm:max-w-2xl"
        title={
          editingId
            ? tk(locale, "checkpointsAdminEditTitle")
            : tk(locale, "checkpointsAdminCreateTitle")
        }
        subtitle={tk(locale, "checkpointsAdminDialogDesc")}
        footer={
          <>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              {t(locale, "cancel")}
            </Button>
            <Button
              disabled={saving || !form.nameEn.trim()}
              onClick={handleSave}
            >
              {saving
                ? tk(locale, "checkpointsAdminSaving")
                : editingId
                  ? tk(locale, "checkpointsAdminUpdateSubmit")
                  : tk(locale, "checkpointsAdminCreateSubmit")}
            </Button>
          </>
        }
      >
        {formError && (
          <Alert variant="destructive" className="rounded-2xl">
            <AlertDescription className="text-xs">{formError}</AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="basic" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="basic">
              {tk(locale, "checkpointsAdminTabBasic")}
            </TabsTrigger>
            <TabsTrigger value="safety">
              {tk(locale, "checkpointsAdminTabSafety")}
            </TabsTrigger>
            <TabsTrigger value="logistics">
              {tk(locale, "checkpointsAdminTabLogistics")}
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Basic Info, Bilingual Notes, Map Pin & Photos */}
          <TabsContent value="basic" className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminNameEnLabel")}</Label>
                <Input
                  value={form.nameEn}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, nameEn: e.target.value }))
                  }
                  placeholder={tk(locale, "checkpointsAdminNameEnPlaceholder")}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminNameKmLabel")}</Label>
                <Input
                  value={form.nameKm}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, nameKm: e.target.value }))
                  }
                  placeholder={tk(locale, "checkpointsAdminNameKmPlaceholder")}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t(locale, "province")}</Label>
                <Select
                  value={form.province}
                  onValueChange={(v) =>
                    v && setForm((f) => ({ ...f, province: v as Province }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {provinceLabel(form.province, locale)}
                    </SelectValue>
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
              <div className="space-y-1.5">
                <Label>{t(locale, "category")}</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) =>
                    v &&
                    setForm((f) => ({
                      ...f,
                      category: v as CheckpointCategory,
                    }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      <span className="inline-flex items-center gap-2">
                        <CategoryPinIcon category={form.category} size={16} />
                        {categoryLabel(form.category, locale)}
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
            </div>

            {isAdmin && (
              <div className="space-y-1.5">
                <Label>
                  {tk(locale, "checkpointsAdminPasteLocationLabel")}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    value={locationPaste}
                    onChange={(e) => {
                      setLocationPaste(e.target.value)
                      if (locationPasteError) setLocationPasteError(null)
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData("text").trim()
                      if (pasted) {
                        setLocationPaste(pasted)
                        e.preventDefault()
                        void handleApplyLocationInput(pasted)
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        void handleApplyLocationInput()
                      }
                    }}
                    placeholder={tk(
                      locale,
                      "checkpointsAdminPasteLocationPlaceholder"
                    )}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={resolvingLocation || !locationPaste.trim()}
                    onClick={() => void handleApplyLocationInput()}
                    className="shrink-0"
                  >
                    {resolvingLocation ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    ) : (
                      <MapPin className="mr-1.5 size-3.5" />
                    )}
                    {tk(locale, "checkpointsAdminPinLocation")}
                  </Button>
                </div>
                {locationPasteError && (
                  <p className="text-xs text-destructive">
                    {locationPasteError}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>
                  {tk(locale, "checkpointsAdminMapPickLabel")} (
                  {form.point.lat.toFixed(5)}, {form.point.lng.toFixed(5)})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 rounded-full px-2.5 text-xs"
                  disabled={locatingGps}
                  onClick={async () => {
                    setLocatingGps(true)
                    setFormError(null)
                    try {
                      const fix = await getCurrentGpsPosition()
                      setForm((f) => ({
                        ...f,
                        point: { lat: fix.lat, lng: fix.lng },
                      }))
                    } catch (err) {
                      const key =
                        err instanceof GpsError
                          ? getGpsErrorKey(err.code)
                          : "gpsError"
                      setFormError(t(locale, key))
                    } finally {
                      setLocatingGps(false)
                    }
                  }}
                >
                  {locatingGps ? (
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="mr-1.5 size-3.5" />
                  )}
                  {t(locale, "useMyGps")}
                </Button>
              </div>
              <div className="h-48 overflow-hidden rounded-2xl border">
                <CambodiaMap
                  locale={locale}
                  selectedPoint={form.point}
                  selectedCategory={form.category}
                  selectedSafetyLevel={form.safetyLevel}
                  focusTarget={{
                    lng: form.point.lng,
                    lat: form.point.lat,
                    zoom: 11,
                  }}
                  onPickLocation={(pt) => setForm((f) => ({ ...f, point: pt }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminNotesEnLabel")}</Label>
                <Textarea
                  value={form.notesEn}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notesEn: e.target.value }))
                  }
                  rows={2}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminNotesKmLabel")}</Label>
                <Textarea
                  value={form.notesKm}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notesKm: e.target.value }))
                  }
                  rows={2}
                />
              </div>
            </div>

            <KeywordTagsInput
              value={form.keywords}
              onChange={(next) => setForm((f) => ({ ...f, keywords: next }))}
              locale={locale}
            />

            <div className="space-y-2.5 rounded-2xl border bg-muted/30 p-3">
              <Label className="text-xs font-semibold">
                {tk(locale, "checkpointsAdminSocialReelsLabel")}
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input
                  value={form.facebook}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, facebook: e.target.value }))
                  }
                  placeholder={t(locale, "facebookLinkPlaceholder")}
                  className="h-8 text-xs"
                />
                <Input
                  value={form.youtube}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, youtube: e.target.value }))
                  }
                  placeholder={t(locale, "youtubeLinkPlaceholder")}
                  className="h-8 text-xs"
                />
                <Input
                  value={form.tiktok}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, tiktok: e.target.value }))
                  }
                  placeholder={t(locale, "tiktokLinkPlaceholder")}
                  className="h-8 text-xs"
                />
              </div>
              <KhmerSongPicker
                value={form.song}
                onChange={(song) => setForm((f) => ({ ...f, song }))}
                locale={locale}
                onError={(msg) => setFormError(msg)}
              />
            </div>

            <div className="space-y-2 rounded-2xl border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Upload className="size-4 text-muted-foreground" />
                  <span>
                    {uploading
                      ? t(locale, "uploading")
                      : tk(locale, "checkpointsAdminAttachPhotos")}
                  </span>
                </div>
                <Input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  className="w-48 text-xs"
                  onChange={(e) => void handleUploadPhoto(e.target.files?.[0])}
                />
              </div>
              {form.photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {form.photos.map((ph, idx) => (
                    <div
                      key={idx}
                      className="relative overflow-hidden rounded-xl border"
                    >
                      <img
                        src={
                          ph.url.startsWith("http")
                            ? ph.url
                            : `${API_BASE}${ph.url}`
                        }
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-20 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            photos: f.photos.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-muted/50 px-3 py-2">
              <Label htmlFor="publish-switch">
                {tk(locale, "checkpointsAdminPublishImmediately")}
              </Label>
              <Switch
                id="publish-switch"
                checked={form.isPublished}
                onCheckedChange={(v) =>
                  setForm((f) => ({ ...f, isPublished: v }))
                }
              />
            </div>
          </TabsContent>

          {/* Tab 2: Safety Advisory & Cambodia Carrier Signal */}
          <TabsContent value="safety" className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label>{tk(locale, "checkpointsAdminSafetyStatus")}</Label>
              <Select
                value={form.safetyLevel}
                onValueChange={(v) =>
                  v && setForm((f) => ({ ...f, safetyLevel: v as SafetyLevel }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(() => {
                      const opt = SAFETY_LEVEL_OPTIONS.find(
                        (x) => x.value === form.safetyLevel
                      )
                      return opt
                        ? t(locale, opt.key)
                        : enumLabel(form.safetyLevel, locale)
                    })()}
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

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminSafetySummaryEn")}</Label>
                <Textarea
                  value={form.summaryEn}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, summaryEn: e.target.value }))
                  }
                  placeholder={tk(
                    locale,
                    "checkpointsAdminSafetySummaryEnPlaceholder"
                  )}
                  rows={3}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminSafetySummaryKm")}</Label>
                <Textarea
                  value={form.summaryKm}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, summaryKm: e.target.value }))
                  }
                  placeholder={tk(
                    locale,
                    "checkpointsAdminSafetySummaryKmPlaceholder"
                  )}
                  rows={3}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border p-4">
              <Label className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t(locale, "mobileSignal")}
              </Label>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>Smart</Label>
                  <Select
                    value={form.smart}
                    onValueChange={(v) =>
                      v &&
                      setForm((f) => ({ ...f, smart: v as SignalStrength }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(() => {
                          const s = SIGNAL_STRENGTH_OPTIONS.find(
                            (x) => x.value === form.smart
                          )
                          return s
                            ? t(locale, s.key)
                            : enumLabel(form.smart, locale)
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {SIGNAL_STRENGTH_OPTIONS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {t(locale, s.key)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Cellcard</Label>
                  <Select
                    value={form.cellcard}
                    onValueChange={(v) =>
                      v &&
                      setForm((f) => ({
                        ...f,
                        cellcard: v as SignalStrength,
                      }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(() => {
                          const s = SIGNAL_STRENGTH_OPTIONS.find(
                            (x) => x.value === form.cellcard
                          )
                          return s
                            ? t(locale, s.key)
                            : enumLabel(form.cellcard, locale)
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {SIGNAL_STRENGTH_OPTIONS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {t(locale, s.key)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Metfone</Label>
                  <Select
                    value={form.metfone}
                    onValueChange={(v) =>
                      v &&
                      setForm((f) => ({ ...f, metfone: v as SignalStrength }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(() => {
                          const s = SIGNAL_STRENGTH_OPTIONS.find(
                            (x) => x.value === form.metfone
                          )
                          return s
                            ? t(locale, s.key)
                            : enumLabel(form.metfone, locale)
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {SIGNAL_STRENGTH_OPTIONS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {t(locale, s.key)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* Tab 3: Access Types, Facilities, Entry Fee & Emergency Contacts */}
          <TabsContent value="logistics" className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label>{tk(locale, "checkpointsAdminAccessTypes")}</Label>
              <div className="flex flex-wrap gap-2">
                {ACCESS_TYPE_OPTIONS.map((opt) => {
                  const active = form.accessTypes.includes(opt.value)
                  return (
                    <Button
                      key={opt.value}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleAccess(opt.value)}
                    >
                      {t(locale, opt.key)}
                    </Button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>{tk(locale, "checkpointsAdminFacilities")}</Label>
              <div className="flex flex-wrap gap-2">
                {FACILITY_OPTIONS.map((opt) => {
                  const active = form.facilities.includes(opt.value)
                  return (
                    <Button
                      key={opt.value}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleFacility(opt.value)}
                    >
                      {t(locale, opt.key)}
                    </Button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-2xl border p-3">
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminLocalFeeKhr")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.localKHR}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, localKHR: e.target.value }))
                  }
                  placeholder="2000"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminForeignerFeeUsd")}</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.foreignerUSD}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, foreignerUSD: e.target.value }))
                  }
                  placeholder="2"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tk(locale, "checkpointsAdminFeeNote")}</Label>
                <Input
                  value={form.feeNoteEn}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, feeNoteEn: e.target.value }))
                  }
                  placeholder={tk(locale, "checkpointsAdminFeeNotePlaceholder")}
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border p-3">
              <Label>
                {tk(locale, "checkpointsAdminEmergencyContactsLabel")}
              </Label>
              <div className="grid grid-cols-[1fr_1fr_140px_auto] gap-2">
                <Input
                  value={newContactLabel}
                  onChange={(e) => setNewContactLabel(e.target.value)}
                  placeholder={tk(
                    locale,
                    "checkpointsAdminContactNamePlaceholder"
                  )}
                />
                <Input
                  value={newContactPhone}
                  onChange={(e) => setNewContactPhone(e.target.value)}
                  placeholder="+855-12-..."
                />
                <Select
                  value={newContactType}
                  onValueChange={(v) =>
                    v && setNewContactType(v as EmergencyContactType)
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(() => {
                        const ct = EMERGENCY_CONTACT_TYPE_OPTIONS.find(
                          (x) => x.value === newContactType
                        )
                        return ct
                          ? t(locale, ct.key)
                          : enumLabel(newContactType, locale)
                      })()}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {EMERGENCY_CONTACT_TYPE_OPTIONS.map((ct) => (
                      <SelectItem key={ct.value} value={ct.value}>
                        {t(locale, ct.key)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={addEmergencyContact}
                >
                  {tk(locale, "checkpointsAdminAdd")}
                </Button>
              </div>

              {form.emergencyContacts.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {form.emergencyContacts.map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-1.5 text-xs"
                    >
                      <span>
                        <strong>{c.label.en}</strong> · {c.phone} (
                        {enumLabel(c.type, locale)})
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        onClick={() => removeEmergencyContact(idx)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </ResponsiveModal>
    </div>
  )
}
