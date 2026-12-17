import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react"
import { API_BASE, api } from "@/api/client"
import {
  useApproveSubmission,
  useRejectSubmission,
  useSubmissions,
} from "@/api/queries"
import {
  CATEGORIES,
  PROVINCES,
  formatEnumLabel,
  type AccessType,
  type CheckpointCategory,
  type Facility,
  type GeoPoint,
  type Province,
  type SafetyLevel,
  type SignalCoverage,
  type Submission,
  type SubmissionStatus,
  type SubmissionType,
  type TrustLevel,
} from "@/api/types"
import { CambodiaMap } from "@/components/CambodiaMap"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { KhmerSongPicker } from "@/components/KhmerSongPicker"
import { SignalCoveragePicker } from "@/components/SignalCoveragePicker"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { useLocale } from "@/lib/i18n"
import { composeNotesMetadata, parseNotesMetadata } from "@/lib/reels-audio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

const ACCESS_OPTIONS: { value: AccessType; label: string }[] = [
  { value: "ACCESS_TYPE_CAR", label: "Car" },
  { value: "ACCESS_TYPE_MOTORBIKE", label: "Motorbike" },
  { value: "ACCESS_TYPE_FOUR_BY_FOUR", label: "4x4 Only" },
  { value: "ACCESS_TYPE_HIKE_ONLY", label: "Hike Only" },
  { value: "ACCESS_TYPE_BOAT", label: "Boat" },
]

const FACILITY_OPTIONS: { value: Facility; label: string }[] = [
  { value: "FACILITY_PARKING", label: "Parking" },
  { value: "FACILITY_RESTROOM", label: "Restroom" },
  { value: "FACILITY_DRINKING_WATER", label: "Drinking Water" },
  { value: "FACILITY_FOOD_STALL", label: "Food Stall" },
  { value: "FACILITY_CAMPING_ALLOWED", label: "Camping Allowed" },
  { value: "FACILITY_GUIDE_REQUIRED", label: "Guide Required" },
]

const STATUS_LABELS: Record<SubmissionStatus | "ALL", string> = {
  SUBMISSION_STATUS_PENDING: "Pending Review",
  SUBMISSION_STATUS_APPROVED: "Approved",
  SUBMISSION_STATUS_REJECTED: "Rejected",
  ALL: "All Requests",
}

const TRUST_LABELS: Record<TrustLevel, string> = {
  TRUST_LEVEL_COMMUNITY_REPORTED: "Community Reported",
  TRUST_LEVEL_VERIFIED: "Officially Verified",
}

const SAFETY_LABELS: Record<SafetyLevel, string> = {
  SAFETY_LEVEL_SAFE: "Safe",
  SAFETY_LEVEL_CAUTION: "Caution",
  SAFETY_LEVEL_RESTRICTED: "Restricted",
}

export function ApprovalsPage() {
  const qc = useQueryClient()
  const { locale } = useLocale()
  const isKm = locale === "km"
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | "ALL">(
    "ALL"
  )
  const [typeFilter, setTypeFilter] = useState<SubmissionType | "ALL">("ALL")
  const [provinceFilter, setProvinceFilter] = useState<Province | "ALL">("ALL")
  const [pageSize, setPageSize] = useState<number>(25)
  const [tokenStack, setTokenStack] = useState<string[]>([""])
  const currentPageToken = tokenStack[tokenStack.length - 1] ?? ""

  const resetPagination = () => setTokenStack([""])

  const { data, isLoading, isFetching } = useSubmissions({
    status: statusFilter === "ALL" ? undefined : statusFilter,
    type: typeFilter === "ALL" ? undefined : typeFilter,
    province: provinceFilter === "ALL" ? undefined : provinceFilter,
    pageSize,
    pageToken: currentPageToken || undefined,
  })
  const { data: autoApproveData } = useQuery({
    queryKey: ["admin", "auto-approve"],
    queryFn: () => api.getAutoApproveSetting(),
    retry: false,
  })
  const toggleAutoApprove = useMutation({
    mutationFn: (enabled: boolean) => api.setAutoApproveSetting(enabled),
    onSuccess: (res) => {
      qc.setQueryData(["admin", "auto-approve"], res)
    },
  })
  const autoApproveEnabled = autoApproveData?.auto_approve ?? true
  const approveMut = useApproveSubmission()
  const rejectMut = useRejectSubmission()

  const [reviewing, setReviewing] = useState<Submission | null>(null)
  const [reviewNote, setReviewNote] = useState("")
  const [trustLevel, setTrustLevel] = useState<TrustLevel>(
    "TRUST_LEVEL_COMMUNITY_REPORTED"
  )

  // Editable checkpoint/zone fields pre-populated from submission payload
  const [editNameEn, setEditNameEn] = useState("")
  const [editNameKm, setEditNameKm] = useState("")
  const [editCategory, setEditCategory] = useState<CheckpointCategory>(
    "CHECKPOINT_CATEGORY_ATTRACTION"
  )
  const [editSafety, setEditSafety] = useState<SafetyLevel>(
    "SAFETY_LEVEL_CAUTION"
  )
  const [editSummaryEn, setEditSummaryEn] = useState("")
  const [editNotesEn, setEditNotesEn] = useState("")
  const [editFacebook, setEditFacebook] = useState("")
  const [editYoutube, setEditYoutube] = useState("")
  const [editTiktok, setEditTiktok] = useState("")
  const [editSong, setEditSong] = useState("")
  const [editLocation, setEditLocation] = useState<GeoPoint | null>(null)
  const [editAccess, setEditAccess] = useState<AccessType[]>([])
  const [editFacilities, setEditFacilities] = useState<Facility[]>([])
  const [editSignal, setEditSignal] = useState<SignalCoverage>({
    smart: "SIGNAL_STRENGTH_NONE",
    cellcard: "SIGNAL_STRENGTH_NONE",
    metfone: "SIGNAL_STRENGTH_NONE",
  })
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [savingLive, setSavingLive] = useState(false)

  const submissions = data?.submissions ?? []
  const nextPageToken = data?.next_page_token ?? ""
  const pageNumber = tokenStack.length

  const openReview = (sub: Submission) => {
    const parsedMeta = parseNotesMetadata(sub.payload?.notes?.en)
    setReviewing(sub)
    setReviewNote("")
    setReviewError(null)
    setTrustLevel("TRUST_LEVEL_COMMUNITY_REPORTED")
    setEditNameEn(sub.payload?.name?.en ?? "")
    setEditNameKm(sub.payload?.name?.km ?? "")
    setEditCategory(sub.payload?.category ?? "CHECKPOINT_CATEGORY_ATTRACTION")
    setEditSafety(sub.payload?.safety_level ?? "SAFETY_LEVEL_CAUTION")
    setEditSummaryEn(sub.payload?.safety_summary?.en ?? "")
    setEditNotesEn(parsedMeta.cleanNotes)
    setEditFacebook(parsedMeta.facebook)
    setEditYoutube(parsedMeta.youtube)
    setEditTiktok(parsedMeta.tiktok)
    setEditSong(parsedMeta.song)
    setEditLocation(sub.payload?.location ?? null)
    setEditAccess(sub.payload?.access_types ?? [])
    setEditFacilities(sub.payload?.facilities ?? [])
    setEditSignal({
      smart: sub.payload?.signal_coverage?.smart ?? "SIGNAL_STRENGTH_NONE",
      cellcard:
        sub.payload?.signal_coverage?.cellcard ?? "SIGNAL_STRENGTH_NONE",
      metfone: sub.payload?.signal_coverage?.metfone ?? "SIGNAL_STRENGTH_NONE",
    })
  }

  const toggleAccess = (val: AccessType) => {
    setEditAccess((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    )
  }

  const toggleFacility = (val: Facility) => {
    setEditFacilities((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    )
  }

  const handleApprove = async () => {
    if (!reviewing) return
    const mergedNotes = composeNotesMetadata({
      cleanNotes: editNotesEn,
      facebook: editFacebook,
      youtube: editYoutube,
      tiktok: editTiktok,
      song: editSong,
    })
    await approveMut.mutateAsync({
      id: reviewing.id,
      reviewNote: reviewNote.trim() || "Reviewed and published",
      trustLevel,
      overridePayload: {
        name: { en: editNameEn.trim(), km: editNameKm.trim() },
        category: editCategory,
        safety_level: editSafety,
        safety_summary: { en: editSummaryEn.trim() },
        notes: { en: mergedNotes },
        location: editLocation ?? undefined,
        access_types: editAccess,
        facilities: editFacilities,
        signal_coverage: editSignal,
      },
    })
    setReviewing(null)
  }

  const handleSaveApprovedCheckpoint = async () => {
    if (!reviewing) return
    const liveId = reviewing.resulting_entity_id || reviewing.target_id
    if (!liveId) return
    setReviewError(null)
    setSavingLive(true)
    try {
      const mergedNotes = composeNotesMetadata({
        cleanNotes: editNotesEn,
        facebook: editFacebook,
        youtube: editYoutube,
        tiktok: editTiktok,
        song: editSong,
      })
      await api.updateCheckpoint(
        liveId,
        {
          name: { en: editNameEn.trim(), km: editNameKm.trim() },
          notes: { en: mergedNotes },
          category: editCategory,
          location: editLocation ?? undefined,
          safety: {
            status: editSafety,
            summary: { en: editSummaryEn.trim() },
          },
          access_types: editAccess,
          facilities: editFacilities,
          signal_coverage: editSignal,
        },
        [
          "name",
          "notes",
          "category",
          ...(editLocation ? ["location"] : []),
          "safety.status",
          "safety.summary",
          "access_types",
          "facilities",
          "signal_coverage",
        ]
      )
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["checkpoints"] }),
        qc.invalidateQueries({ queryKey: ["map-bundle"] }),
        qc.invalidateQueries({ queryKey: ["popular-feed"] }),
        qc.invalidateQueries({ queryKey: ["submissions"] }),
      ])
      setReviewing(null)
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "Failed to save changes"
      )
    } finally {
      setSavingLive(false)
    }
  }

  const handleReject = async () => {
    if (!reviewing || !reviewNote.trim()) return
    await rejectMut.mutateAsync({
      id: reviewing.id,
      reviewNote: reviewNote.trim(),
    })
    setReviewing(null)
  }

  const isPending = reviewing?.status === "SUBMISSION_STATUS_PENDING"
  const isCheckpointSub = reviewing?.type !== "SUBMISSION_TYPE_NEW_SAFETY_ZONE"
  const canEditLive =
    reviewing?.status === "SUBMISSION_STATUS_APPROVED" &&
    isCheckpointSub &&
    Boolean(reviewing.resulting_entity_id || reviewing.target_id)
  const canEdit = isPending || canEditLive

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {isKm ? "ជួរត្រួតពិនិត្យ និងសំណើសហគមន៍" : "Approval Queue & Community Feed"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {autoApproveEnabled
              ? isKm
                ? "អនុម័តស្វ័យប្រវត្តិកំពុងបើក — សំណើថ្មីនឹងផ្សព្វផ្សាយភ្លាមៗ ហើយ Admin អាចកែសម្រួលបានគ្រប់ពេល។"
                : "Auto-Approve is ON — new community submissions publish immediately so Admin can review and refine them anytime."
              : isKm
                ? "ត្រួតពិនិត្យ និងកែសម្រួលសំណើពីអ្នកទេសចរ និងមគ្គុទ្ទេសក៍ មុនពេលផ្សព្វផ្សាយលើផែនទី។"
                : "Review and refine incoming tourist & local guide requests before publishing to the live map."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={autoApproveEnabled ? "default" : "outline"}
            disabled={toggleAutoApprove.isPending}
            onClick={() => toggleAutoApprove.mutate(!autoApproveEnabled)}
            className="gap-1.5"
          >
            <Sparkles className="size-3.5" />
            {isKm ? "អនុម័តស្វ័យប្រវត្តិ" : "Auto-Approve"}:{" "}
            {autoApproveEnabled ? "ON" : "OFF"}
          </Button>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter((v ?? "ALL") as SubmissionStatus | "ALL")
              resetPagination()
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue>{STATUS_LABELS[statusFilter]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                {isKm ? "សំណើទាំងអស់" : "All Requests"}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_PENDING">
                {isKm ? "រង់ចាំត្រួតពិនិត្យ" : "Pending Review"}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_APPROVED">
                {isKm ? "បានអនុម័ត" : "Approved"}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_REJECTED">
                {isKm ? "បានបដិសេធ" : "Rejected"}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={typeFilter}
            onValueChange={(v) => {
              setTypeFilter((v ?? "ALL") as SubmissionType | "ALL")
              resetPagination()
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue>
                {typeFilter === "ALL"
                  ? isKm
                    ? "គ្រប់ប្រភេទសំណើ"
                    : "All Types"
                  : formatEnumLabel(typeFilter)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                {isKm ? "គ្រប់ប្រភេទសំណើ" : "All Types"}
              </SelectItem>
              <SelectItem value="SUBMISSION_TYPE_NEW_CHECKPOINT">
                {isKm ? "ទីតាំងថ្មី" : "New Checkpoint"}
              </SelectItem>
              <SelectItem value="SUBMISSION_TYPE_UPDATE_CHECKPOINT">
                {isKm ? "កែប្រែទីតាំង" : "Update Checkpoint"}
              </SelectItem>
              <SelectItem value="SUBMISSION_TYPE_NEW_SAFETY_ZONE">
                {isKm ? "តំបន់សុវត្ថិភាពថ្មី" : "New Safety Zone"}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={provinceFilter}
            onValueChange={(v) => {
              setProvinceFilter((v ?? "ALL") as Province | "ALL")
              resetPagination()
            }}
          >
            <SelectTrigger className="w-40">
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
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              {isKm ? "សំណើដែលទទួលបាន" : "Incoming Submissions"} (
              {submissions.length}
              {nextPageToken ? "+" : ""})
            </CardTitle>
            <CardDescription>
              {isKm
                ? "ទំព័រទី " +
                  pageNumber +
                  " · ប្រើ Cursor Pagination ដើម្បីគ្រប់គ្រងទិន្នន័យរាប់លានបានលឿន។"
                : `Page ${pageNumber} · Keyset cursor pagination keeps queries fast even at 1,000,000+ records.`}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{isKm ? "បង្ហាញក្នុងមួយទំព័រ:" : "Rows:"}</span>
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
              <SelectTrigger className="h-8 w-20 text-xs">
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
                  <TableHead>{isKm ? "ប្រភេទ" : "Type"}</TableHead>
                  <TableHead>
                    {isKm ? "ឈ្មោះទីតាំង / តំបន់" : "Proposed Name / Area"}
                  </TableHead>
                  <TableHead>{isKm ? "ខេត្ត/រាជធានី" : "Province"}</TableHead>
                  <TableHead>{isKm ? "សុវត្ថិភាព" : "Safety"}</TableHead>
                  <TableHead>{isKm ? "អ្នកស្នើ" : "Submitter"}</TableHead>
                  <TableHead>{isKm ? "ស្ថានភាព" : "Status"}</TableHead>
                  <TableHead className="text-right">
                    {isKm ? "សកម្មភាព" : "Action"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {submissions.map((sub) => (
                  <TableRow key={sub.id}>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant="outline">
                        {formatEnumLabel(sub.type)}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        {sub.payload?.category && (
                          <CategoryPinIcon
                            category={sub.payload.category}
                            size={16}
                          />
                        )}
                        <span className="truncate">
                          {sub.payload?.name?.en || "(Safety Update)"}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {(() => {
                        const p = PROVINCES.find(
                          (x) => x.value === sub.province
                        )
                        return p
                          ? isKm
                            ? p.km
                            : p.label
                          : formatEnumLabel(sub.province)
                      })()}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {sub.payload?.safety_level ? (
                        <SafetyBadge
                          level={sub.payload.safety_level}
                          locale={locale}
                        />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground">
                      {sub.submitter?.name || "Anonymous"}
                      {sub.submitter?.contact
                        ? ` · ${sub.submitter.contact}`
                        : ""}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge
                        variant={
                          sub.status === "SUBMISSION_STATUS_APPROVED"
                            ? "default"
                            : sub.status === "SUBMISSION_STATUS_REJECTED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {formatEnumLabel(sub.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openReview(sub)}
                      >
                        <Eye className="mr-1.5 size-3.5" />
                        {isKm ? "ពិនិត្យ" : "Review"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!isLoading && submissions.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-muted-foreground"
                    >
                      {isKm
                        ? "មិនមានសំណើនៅក្នុងជួរនេះទេ។"
                        : "No submissions in this queue."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>
              {isKm
                ? `ទំព័រទី ${pageNumber} · បង្ហាញ ${submissions.length} ធាតុ`
                : `Page ${pageNumber} · Showing ${submissions.length} items`}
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

      <Dialog
        open={!!reviewing}
        onOpenChange={(open) => !open && setReviewing(null)}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          {reviewing && (
            <>
              <DialogHeader>
                <DialogTitle>Review & Edit Submission</DialogTitle>
                <DialogDescription>
                  {formatEnumLabel(reviewing.type)} ·{" "}
                  {formatEnumLabel(reviewing.province)} · Submitted by{" "}
                  {reviewing.submitter?.name || "Anonymous"}
                  {reviewing.submitter?.contact
                    ? ` (${reviewing.submitter.contact})`
                    : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {reviewError && (
                  <Alert variant="destructive" className="rounded-2xl">
                    <AlertDescription className="text-xs">
                      {reviewError}
                    </AlertDescription>
                  </Alert>
                )}
                {reviewing.submitter?.note && (
                  <div className="rounded-2xl bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <strong>Submitter note:</strong> “{reviewing.submitter.note}
                    ”
                  </div>
                )}

                {reviewing.payload?.photos &&
                  reviewing.payload.photos.length > 0 && (
                    <div className="space-y-1.5">
                      <Label>Submitted Photo Evidence</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {reviewing.payload.photos.map((ph, idx) => (
                          <img
                            key={idx}
                            src={
                              ph.url.startsWith("http")
                                ? ph.url
                                : `${API_BASE}${ph.url}`
                            }
                            alt={ph.caption?.en || "Submitted evidence"}
                            className="h-32 w-full rounded-2xl border object-cover"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                {/* Editable Checkpoint / Zone Fields */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Name (EN)</Label>
                    <Input
                      disabled={!canEdit}
                      value={editNameEn}
                      onChange={(e) => setEditNameEn(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Name (Khmer)</Label>
                    <Input
                      disabled={!canEdit}
                      value={editNameKm}
                      onChange={(e) => setEditNameKm(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {isCheckpointSub && (
                    <div className="space-y-1.5">
                      <Label>Category</Label>
                      <Select
                        disabled={!canEdit}
                        value={editCategory}
                        onValueChange={(v) =>
                          v && setEditCategory(v as CheckpointCategory)
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            <span className="inline-flex items-center gap-2">
                              <CategoryPinIcon
                                category={editCategory}
                                size={16}
                              />
                              {CATEGORIES.find((c) => c.value === editCategory)
                                ?.label ?? formatEnumLabel(editCategory)}
                            </span>
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              <span className="inline-flex items-center gap-2">
                                <CategoryPinIcon category={c.value} size={16} />
                                {c.label}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label>Safety Level</Label>
                    <Select
                      disabled={!canEdit}
                      value={editSafety}
                      onValueChange={(v) =>
                        v && setEditSafety(v as SafetyLevel)
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>{SAFETY_LABELS[editSafety]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="SAFETY_LEVEL_SAFE">Safe</SelectItem>
                        <SelectItem value="SAFETY_LEVEL_CAUTION">
                          Caution
                        </SelectItem>
                        <SelectItem value="SAFETY_LEVEL_RESTRICTED">
                          Restricted
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Safety Summary / Advisory (EN)</Label>
                    <Textarea
                      disabled={!canEdit}
                      value={editSummaryEn}
                      onChange={(e) => setEditSummaryEn(e.target.value)}
                      rows={2}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Field Notes (EN)</Label>
                    <Textarea
                      disabled={!canEdit}
                      value={editNotesEn}
                      onChange={(e) => setEditNotesEn(e.target.value)}
                      rows={2}
                    />
                  </div>
                </div>

                {isCheckpointSub && (
                  <div className="space-y-2.5 rounded-2xl border bg-muted/30 p-3">
                    <Label className="text-xs font-semibold">
                      Social Links &amp; Khmer Song (Reels Attraction)
                    </Label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Input
                        disabled={!canEdit}
                        value={editFacebook}
                        onChange={(e) => setEditFacebook(e.target.value)}
                        placeholder="Facebook link..."
                        className="h-8 text-xs"
                      />
                      <Input
                        disabled={!canEdit}
                        value={editYoutube}
                        onChange={(e) => setEditYoutube(e.target.value)}
                        placeholder="YouTube link..."
                        className="h-8 text-xs"
                      />
                      <Input
                        disabled={!canEdit}
                        value={editTiktok}
                        onChange={(e) => setEditTiktok(e.target.value)}
                        placeholder="TikTok link..."
                        className="h-8 text-xs"
                      />
                    </div>
                    <KhmerSongPicker
                      value={editSong}
                      onChange={setEditSong}
                      locale={locale}
                      disabled={!canEdit}
                      onError={(msg) => setReviewError(msg)}
                    />
                  </div>
                )}

                {isCheckpointSub && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Access Types</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {ACCESS_OPTIONS.map((opt) => (
                          <Button
                            key={opt.value}
                            type="button"
                            size="sm"
                            disabled={!canEdit}
                            variant={
                              editAccess.includes(opt.value)
                                ? "default"
                                : "outline"
                            }
                            onClick={() => toggleAccess(opt.value)}
                          >
                            {opt.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Facilities</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {FACILITY_OPTIONS.map((opt) => (
                          <Button
                            key={opt.value}
                            type="button"
                            size="sm"
                            disabled={!canEdit}
                            variant={
                              editFacilities.includes(opt.value)
                                ? "default"
                                : "outline"
                            }
                            onClick={() => toggleFacility(opt.value)}
                          >
                            {opt.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {isCheckpointSub && (
                  <SignalCoveragePicker
                    value={editSignal}
                    onChange={setEditSignal}
                    locale={locale}
                    disabled={!canEdit}
                  />
                )}

                {editLocation && (
                  <div className="space-y-1.5">
                    <Label>
                      Satellite &amp; Terrain Verification (
                      {editLocation.lat.toFixed(5)},{" "}
                      {editLocation.lng.toFixed(5)})
                      {canEdit ? " — click map to adjust pin" : ""}
                    </Label>
                    <div className="h-52 overflow-hidden rounded-2xl border">
                      <CambodiaMap
                        defaultSatellite
                        selectedPoint={editLocation}
                        previewRadiusM={reviewing.payload?.radius_m}
                        focusTarget={{
                          lng: editLocation.lng,
                          lat: editLocation.lat,
                          zoom: 17,
                        }}
                        onPickLocation={canEdit ? setEditLocation : undefined}
                      />
                    </div>
                  </div>
                )}

                {isPending && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Approval Trust Badge</Label>
                      <Select
                        value={trustLevel}
                        onValueChange={(v) =>
                          setTrustLevel(
                            (v ??
                              "TRUST_LEVEL_COMMUNITY_REPORTED") as TrustLevel
                          )
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>{TRUST_LABELS[trustLevel]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="TRUST_LEVEL_COMMUNITY_REPORTED">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="size-3.5 text-blue-600" />{" "}
                              Community Reported
                            </span>
                          </SelectItem>
                          <SelectItem value="TRUST_LEVEL_VERIFIED">
                            <span className="inline-flex items-center gap-1.5">
                              <ShieldCheck className="size-3.5 text-emerald-600" />{" "}
                              Officially Verified
                            </span>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Reviewer Note (required to reject)</Label>
                      <Input
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Verified on satellite / duplicate..."
                      />
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter>
                {isPending ? (
                  <>
                    <Button
                      variant="destructive"
                      disabled={rejectMut.isPending || !reviewNote.trim()}
                      onClick={handleReject}
                    >
                      <XCircle className="mr-1.5 size-4" />
                      Reject
                    </Button>
                    <Button
                      disabled={approveMut.isPending}
                      onClick={handleApprove}
                    >
                      <CheckCircle2 className="mr-1.5 size-4" />
                      Approve & Publish
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => setReviewing(null)}
                    >
                      Close
                    </Button>
                    {canEditLive && (
                      <Button
                        disabled={savingLive || !editNameEn.trim()}
                        onClick={handleSaveApprovedCheckpoint}
                      >
                        <CheckCircle2 className="mr-1.5 size-4" />
                        {savingLive ? "Saving..." : "Save Changes to Live Map"}
                      </Button>
                    )}
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
