import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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
  formatEnumLabel,
  type AccessType,
  type Checkpoint,
  type CheckpointCategory,
  type EmergencyContact,
  type EmergencyContactType,
  type Facility,
  type GeoPoint,
  type Photo,
  type Province,
  type SafetyLevel,
  type SignalStrength,
} from "@/api/types"
import { CambodiaMap } from "@/components/CambodiaMap"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { KhmerSongPicker } from "@/components/KhmerSongPicker"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { useLocale } from "@/lib/i18n"
import { composeNotesMetadata, parseNotesMetadata } from "@/lib/reels-audio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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

const ACCESS_OPTIONS: { value: AccessType; label: string; km: string }[] = [
  { value: "ACCESS_TYPE_CAR", label: "Car", km: "ឡាន" },
  { value: "ACCESS_TYPE_MOTORBIKE", label: "Motorbike", km: "ម៉ូតូ" },
  { value: "ACCESS_TYPE_FOUR_BY_FOUR", label: "4x4 Only", km: "រថយន្ត 4x4" },
  { value: "ACCESS_TYPE_HIKE_ONLY", label: "Hike Only", km: "ដើរព្រៃ" },
  { value: "ACCESS_TYPE_BOAT", label: "Boat", km: "ទូក" },
]

const FACILITY_OPTIONS: { value: Facility; label: string; km: string }[] = [
  { value: "FACILITY_PARKING", label: "Parking", km: "ចំណតរថយន្ត" },
  { value: "FACILITY_RESTROOM", label: "Restroom", km: "បន្ទប់ទឹក" },
  { value: "FACILITY_DRINKING_WATER", label: "Drinking Water", km: "ទឹកស្អាត" },
  { value: "FACILITY_FOOD_STALL", label: "Food Stall", km: "លក់អាហារ" },
  { value: "FACILITY_CAMPING_ALLOWED", label: "Camping Allowed", km: "បោះតង់" },
  { value: "FACILITY_GUIDE_REQUIRED", label: "Guide Required", km: "មគ្គុទ្ទេសក៍" },
]

const SIGNAL_OPTIONS: { value: SignalStrength; label: string; km: string }[] = [
  { value: "SIGNAL_STRENGTH_GOOD", label: "Good", km: "ខ្លាំង" },
  { value: "SIGNAL_STRENGTH_WEAK", label: "Weak", km: "ខ្សោយ" },
  { value: "SIGNAL_STRENGTH_NONE", label: "None", km: "គ្មានសេវា" },
]

const CONTACT_TYPES: {
  value: EmergencyContactType
  label: string
  km: string
}[] = [
  {
    value: "EMERGENCY_CONTACT_TYPE_RANGER",
    label: "Park Ranger",
    km: "ឧទ្យានុរក្ស",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST",
    label: "Tourist Police",
    km: "ប៉ូលិសទេសចរណ៍",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_MEDICAL",
    label: "Medical / Clinic",
    km: "មន្ទីរពេទ្យ / គ្លីនិក",
  },
  {
    value: "EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
    label: "Local Authority",
    km: "អាជ្ញាធរមូលដ្ឋាន",
  },
]

interface FormState {
  nameEn: string
  nameKm: string
  notesEn: string
  notesKm: string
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
  const isKm = locale === "km"
  const { data: me } = useMe()
  const [search, setSearch] = useState("")
  const [provinceFilter, setProvinceFilter] = useState<Province | "ALL">("ALL")
  const [pageSize, setPageSize] = useState<number>(25)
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
    setDialogOpen(true)
  }

  const openEdit = (cp: Checkpoint) => {
    setEditingId(cp.id)
    setForm(formFromCheckpoint(cp))
    setFormError(null)
    setDialogOpen(true)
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
            caption: { en: f.nameEn.trim() || "Checkpoint photo" },
          },
        ],
      }))
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Photo upload failed")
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
        err instanceof Error ? err.message : "Failed to save checkpoint"
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {isKm ? "ចំណុចទីតាំង" : "Checkpoints"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isKm
              ? "គ្រប់គ្រងចំណុចទីតាំងទេសចរណ៍ និងសុវត្ថិភាពទូទាំងប្រទេសកម្ពុជា។"
              : "Manage published and draft tourism & outdoor checkpoints across Cambodia."}
          </p>
        </div>

        <Button onClick={openCreate}>
          <Plus className="mr-1.5 size-4" />
          {isKm ? "បន្ថែមទីតាំងថ្មី" : "New Checkpoint"}
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">
            {isKm ? "ចំណុចទីតាំងទាំងអស់" : "All Checkpoints"} (
            {totalCount.toLocaleString()})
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
                    ? isKm
                      ? "គ្រប់ខេត្ត/រាជធានី"
                      : "All Provinces"
                    : (() => {
                        const p = PROVINCES.find(
                          (x) => x.value === provinceFilter
                        )
                        return p
                          ? isKm
                            ? p.km
                            : p.label
                          : formatEnumLabel(provinceFilter)
                      })()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  {isKm ? "គ្រប់ខេត្ត/រាជធានី" : "All Provinces"}
                </SelectItem>
                {PROVINCES.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {isKm ? p.km : p.label}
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
                placeholder={isKm ? "ស្វែងរកទីតាំង..." : "Filter checkpoints..."}
                className="pl-9"
              />
            </div>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                const n = Number(v)
                if (n > 0) {
                  setPageSize(n)
                  resetPagination()
                }
              }}
            >
              <SelectTrigger className="h-9 w-20 text-xs">
                <SelectValue>{pageSize}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {[25, 50, 100, 200].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{isKm ? "ឈ្មោះ" : "Name"}</TableHead>
                  <TableHead>{isKm ? "ខេត្ត/រាជធានី" : "Province"}</TableHead>
                  <TableHead>{isKm ? "ប្រភេទ" : "Category"}</TableHead>
                  <TableHead>{isKm ? "សុវត្ថិភាព" : "Safety"}</TableHead>
                  <TableHead>{isKm ? "ស្ថានភាព" : "Status"}</TableHead>
                  <TableHead>{isKm ? "ផ្ទៀងផ្ទាត់" : "Verified"}</TableHead>
                  <TableHead className="text-right">
                    {isKm ? "សកម្មភាព" : "Actions"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checkpoints.map((cp) => (
                  <TableRow key={cp.id}>
                    <TableCell>
                      <p className="font-medium">{cp.name.en}</p>
                      {cp.name.km && (
                        <p className="text-xs text-muted-foreground">
                          {cp.name.km}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{formatEnumLabel(cp.province)}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-2">
                        <CategoryPinIcon category={cp.category} size={17} />
                        <span>{formatEnumLabel(cp.category)}</span>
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
                          ? isKm
                            ? "បានផ្សព្វផ្សាយ"
                            : "Published"
                          : isKm
                            ? "ព្រាង"
                            : "Draft"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {cp.safety.last_verified_at
                        ? new Date(
                            cp.safety.last_verified_at
                          ).toLocaleDateString()
                        : "Never"}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEdit(cp)}
                        >
                          <Pencil className="mr-1 size-3.5" />
                          {isKm ? "កែ" : "Edit"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={verifyMut.isPending}
                          onClick={() => verifyMut.mutate({ id: cp.id })}
                        >
                          <CheckCircle2 className="mr-1 size-3.5" />
                          {isKm ? "ផ្ទៀងផ្ទាត់" : "Verify"}
                        </Button>
                        {isAdmin && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-destructive"
                            disabled={deleteMut.isPending}
                            onClick={() => deleteMut.mutate(cp.id)}
                            aria-label="Delete checkpoint"
                          >
                            <Trash2 className="size-4" />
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
                      {isKm ? "មិនមានចំណុចទីតាំងទេ។" : "No checkpoints found."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>
              {isKm
                ? `ទំព័រទី ${pageNumber} · បង្ហាញ ${checkpoints.length} ក្នុងចំណោម ${totalCount.toLocaleString()}`
                : `Page ${pageNumber} · Showing ${checkpoints.length} of ${totalCount.toLocaleString()}`}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pageNumber <= 1 || isFetching}
                onClick={() =>
                  setTokenStack((prev) =>
                    prev.length > 1 ? prev.slice(0, -1) : prev
                  )
                }
              >
                <ChevronLeft className="mr-1 size-3.5" />
                {isKm ? "មុន" : "Previous"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!nextPageToken || isFetching}
                onClick={() => {
                  if (nextPageToken)
                    setTokenStack((prev) => [...prev, nextPageToken])
                }}
              >
                {isKm ? "បន្ទាប់" : "Next"}
                <ChevronRight className="ml-1 size-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Complete Create / Edit Checkpoint Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingId
                ? isKm
                  ? "កែសម្រួលចំណុចទីតាំង"
                  : "Edit Checkpoint"
                : isKm
                  ? "បង្កើតចំណុចទីតាំងថ្មី"
                  : "Create Checkpoint"}
            </DialogTitle>
            <DialogDescription>
              {isKm
                ? "បំពេញព័ត៌មានទេសចរណ៍ សុវត្ថិភាព សេវាទូរស័ព្ទ តម្លៃសំបុត្រ រូបភាព និងលេខសង្គ្រោះបន្ទាន់។"
                : "Complete bilingual tourism, safety, mobile signal, fee, photo, and emergency contact details."}
            </DialogDescription>
          </DialogHeader>

          {formError && (
            <Alert variant="destructive" className="rounded-2xl">
              <AlertDescription className="text-xs">
                {formError}
              </AlertDescription>
            </Alert>
          )}

          <Tabs defaultValue="basic" className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">
                {isKm ? "១. មូលដ្ឋាន និងផែនទី" : "1. Basic & Map"}
              </TabsTrigger>
              <TabsTrigger value="safety">
                {isKm ? "២. សុវត្ថិភាព និងសេវា" : "2. Safety & Signal"}
              </TabsTrigger>
              <TabsTrigger value="logistics">
                {isKm ? "៣. មធ្យោបាយ តម្លៃ និង SOS" : "3. Access, Fees & SOS"}
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Basic Info, Bilingual Notes, Map Pin & Photos */}
            <TabsContent value="basic" className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{isKm ? "ឈ្មោះ (អង់គ្លេស) *" : "Name (EN) *"}</Label>
                  <Input
                    value={form.nameEn}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, nameEn: e.target.value }))
                    }
                    placeholder="e.g. Popokvil Waterfall"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{isKm ? "ឈ្មោះ (ភាសាខ្មែរ)" : "Name (Khmer)"}</Label>
                  <Input
                    value={form.nameKm}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, nameKm: e.target.value }))
                    }
                    placeholder="ឧ. ទឹកជ្រោះពពកវិល"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{isKm ? "ខេត្ត / រាជធានី" : "Province"}</Label>
                  <Select
                    value={form.province}
                    onValueChange={(v) =>
                      v && setForm((f) => ({ ...f, province: v as Province }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(() => {
                          const p = PROVINCES.find(
                            (x) => x.value === form.province
                          )
                          return p
                            ? isKm
                              ? p.km
                              : p.label
                            : formatEnumLabel(form.province)
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {PROVINCES.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {isKm ? p.km : p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{isKm ? "ប្រភេទទីតាំង" : "Category"}</Label>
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
                          {(() => {
                            const c = CATEGORIES.find(
                              (x) => x.value === form.category
                            )
                            return c
                              ? isKm
                                ? c.km
                                : c.label
                              : formatEnumLabel(form.category)
                          })()}
                        </span>
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          <span className="inline-flex items-center gap-2">
                            <CategoryPinIcon category={c.value} size={16} />
                            {isKm ? c.km : c.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>
                  {isKm
                    ? "ចុចលើផែនទីដើម្បីជ្រើសទីតាំង GPS"
                    : "Click Map to Pick GPS Pin"}{" "}
                  ({form.point.lat.toFixed(5)}, {form.point.lng.toFixed(5)})
                </Label>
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
                    onPickLocation={(pt) =>
                      setForm((f) => ({ ...f, point: pt }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>
                    {isKm
                      ? "ព័ត៌មានទូទៅ និងកំណត់ចំណាំ (EN)"
                      : "Overview & Field Notes (EN)"}
                  </Label>
                  <Textarea
                    value={form.notesEn}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, notesEn: e.target.value }))
                    }
                    rows={2}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {isKm
                      ? "ព័ត៌មានទូទៅ និងកំណត់ចំណាំ (KM)"
                      : "Overview & Field Notes (KM)"}
                  </Label>
                  <Textarea
                    value={form.notesKm}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, notesKm: e.target.value }))
                    }
                    rows={2}
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border bg-muted/30 p-3">
                <Label className="text-xs font-semibold">
                  {isKm
                    ? "តំណភ្ជាប់បណ្តាញសង្គម និងបទចម្រៀងខ្មែរ (Reels)"
                    : "Social Links & Khmer Song (Reels Attraction)"}
                </Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    value={form.facebook}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, facebook: e.target.value }))
                    }
                    placeholder={
                      isKm ? "តំណភ្ជាប់ Facebook..." : "Facebook link..."
                    }
                    className="h-8 text-xs"
                  />
                  <Input
                    value={form.youtube}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, youtube: e.target.value }))
                    }
                    placeholder={isKm ? "តំណភ្ជាប់ YouTube..." : "YouTube link..."}
                    className="h-8 text-xs"
                  />
                  <Input
                    value={form.tiktok}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, tiktok: e.target.value }))
                    }
                    placeholder={isKm ? "តំណភ្ជាប់ TikTok..." : "TikTok link..."}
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
                        ? isKm
                          ? "កំពុងផ្ទុកឡើង..."
                          : "Uploading..."
                        : isKm
                          ? "ភ្ជាប់រូបភាព (JPEG/PNG/WebP, អតិបរមា 30MB)"
                          : "Attach Photos (JPEG/PNG/WebP, max 30MB)"}
                    </span>
                  </div>
                  <Input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    className="w-48 text-xs"
                    onChange={(e) =>
                      void handleUploadPhoto(e.target.files?.[0])
                    }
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
                  {isKm
                    ? "ផ្សព្វផ្សាយភ្លាមៗទៅកាន់ផែនទីសាធារណៈ"
                    : "Publish immediately to public map"}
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
                <Label>{isKm ? "ស្ថានភាពសុវត្ថិភាព" : "Safety Status"}</Label>
                <Select
                  value={form.safetyLevel}
                  onValueChange={(v) =>
                    v &&
                    setForm((f) => ({ ...f, safetyLevel: v as SafetyLevel }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {form.safetyLevel === "SAFETY_LEVEL_SAFE"
                        ? isKm
                          ? "មានសុវត្ថិភាព"
                          : "Safe"
                        : form.safetyLevel === "SAFETY_LEVEL_CAUTION"
                          ? isKm
                            ? "ប្រុងប្រយ័ត្ន"
                            : "Caution"
                          : isKm
                            ? "ហាមឃាត់ / បិទ"
                            : "Restricted / Closed"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SAFETY_LEVEL_SAFE">
                      {isKm ? "មានសុវត្ថិភាព" : "Safe"}
                    </SelectItem>
                    <SelectItem value="SAFETY_LEVEL_CAUTION">
                      {isKm ? "ប្រុងប្រយ័ត្ន" : "Caution"}
                    </SelectItem>
                    <SelectItem value="SAFETY_LEVEL_RESTRICTED">
                      {isKm ? "ហាមឃាត់ / បិទ" : "Restricted / Closed"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>
                    {isKm
                      ? "សង្ខេបសុវត្ថិភាព (EN)"
                      : "Safety Summary / Advisory (EN)"}
                  </Label>
                  <Textarea
                    value={form.summaryEn}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, summaryEn: e.target.value }))
                    }
                    placeholder="Slippery rocks, flash flood risk, fog after 3 PM..."
                    rows={3}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {isKm
                      ? "សង្ខេបសុវត្ថិភាព (KM)"
                      : "Safety Summary / Advisory (KM)"}
                  </Label>
                  <Textarea
                    value={form.summaryKm}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, summaryKm: e.target.value }))
                    }
                    placeholder="ថ្មរអិល និងអ័ព្ទក្រាស់..."
                    rows={3}
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border p-4">
                <Label className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {isKm
                    ? "សេវាទូរស័ព្ទនៅកម្ពុជា"
                    : "Cambodia Mobile Signal Coverage"}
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
                            const s = SIGNAL_OPTIONS.find(
                              (x) => x.value === form.smart
                            )
                            return s ? (isKm ? s.km : s.label) : form.smart
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {SIGNAL_OPTIONS.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {isKm ? s.km : s.label}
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
                            const s = SIGNAL_OPTIONS.find(
                              (x) => x.value === form.cellcard
                            )
                            return s ? (isKm ? s.km : s.label) : form.cellcard
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {SIGNAL_OPTIONS.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {isKm ? s.km : s.label}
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
                            const s = SIGNAL_OPTIONS.find(
                              (x) => x.value === form.metfone
                            )
                            return s ? (isKm ? s.km : s.label) : form.metfone
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {SIGNAL_OPTIONS.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {isKm ? s.km : s.label}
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
                <Label>
                  {isKm
                    ? "មធ្យោបាយធ្វើដំណើរ (ចុចដើម្បីជ្រើស)"
                    : "Access Types (click to toggle)"}
                </Label>
                <div className="flex flex-wrap gap-2">
                  {ACCESS_OPTIONS.map((opt) => {
                    const active = form.accessTypes.includes(opt.value)
                    return (
                      <Button
                        key={opt.value}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() => toggleAccess(opt.value)}
                      >
                        {isKm ? opt.km : opt.label}
                      </Button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <Label>
                  {isKm
                    ? "សេវាកម្ម និងបរិក្ខារ (ចុចដើម្បីជ្រើស)"
                    : "Facilities (click to toggle)"}
                </Label>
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
                        {isKm ? opt.km : opt.label}
                      </Button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-2xl border p-3">
                <div className="space-y-1.5">
                  <Label>
                    {isKm ? "តម្លៃភ្ញៀវក្នុងស្រុក (រៀល)" : "Local Fee (KHR)"}
                  </Label>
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
                  <Label>
                    {isKm ? "តម្លៃភ្ញៀវបរទេស (USD)" : "Foreigner Fee (USD)"}
                  </Label>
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
                  <Label>{isKm ? "កំណត់ចំណាំតម្លៃ" : "Fee Note"}</Label>
                  <Input
                    value={form.feeNoteEn}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, feeNoteEn: e.target.value }))
                    }
                    placeholder={isKm ? "បង់នៅច្រកចូល" : "Paid at gate"}
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border p-3">
                <Label>
                  {isKm
                    ? "លេខទំនាក់ទំនងសង្គ្រោះបន្ទាន់ (ឧទ្យានុរក្ស / ប៉ូលិសទេសចរណ៍ / គ្លីនិក)"
                    : "Emergency Contacts (Ranger / Tourist Police / Clinic)"}
                </Label>
                <div className="grid grid-cols-[1fr_1fr_140px_auto] gap-2">
                  <Input
                    value={newContactLabel}
                    onChange={(e) => setNewContactLabel(e.target.value)}
                    placeholder={isKm ? "ឧទ្យានុរក្សភ្នំបូកគោ" : "Bokor Park Ranger"}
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
                          const ct = CONTACT_TYPES.find(
                            (x) => x.value === newContactType
                          )
                          return ct
                            ? isKm
                              ? ct.km
                              : ct.label
                            : formatEnumLabel(newContactType)
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {CONTACT_TYPES.map((ct) => (
                        <SelectItem key={ct.value} value={ct.value}>
                          {isKm ? ct.km : ct.label}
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
                    {isKm ? "បន្ថែម" : "Add"}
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
                          {formatEnumLabel(c.type)})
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

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              {isKm ? "បោះបង់" : "Cancel"}
            </Button>
            <Button
              disabled={saving || !form.nameEn.trim()}
              onClick={handleSave}
            >
              {saving
                ? isKm
                  ? "កំពុងរក្សាទុក..."
                  : "Saving..."
                : editingId
                  ? isKm
                    ? "រក្សាទុកការកែប្រែ"
                    : "Update Checkpoint"
                  : isKm
                    ? "បង្កើតចំណុចទីតាំង"
                    : "Create Checkpoint"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
