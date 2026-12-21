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
  type AccessType,
  type CheckpointCategory,
  type Facility,
  type GeoPoint,
  type Locale,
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
import { t, useLocale, type TranslationKey } from "@/lib/i18n"
import {
  ACCESS_TYPE_OPTIONS,
  FACILITY_OPTIONS,
  SAFETY_LEVEL_OPTIONS,
  SUBMISSION_TYPE_OPTIONS,
  categoryLabel,
  enumLabel,
  provinceLabel,
} from "@/lib/labels"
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

const tk = (
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>
) => t(locale, key as TranslationKey, vars)

export function ApprovalsPage() {
  const qc = useQueryClient()
  const { locale } = useLocale()
  const trustLabel = (level: TrustLevel) =>
    level === "TRUST_LEVEL_VERIFIED"
      ? tk(locale, "approvalsTrustOfficiallyVerified")
      : t(locale, "communityReported")
  const statusFilterLabel = (status: SubmissionStatus | "ALL") =>
    status === "ALL"
      ? tk(locale, "approvalsAllRequests")
      : status === "SUBMISSION_STATUS_PENDING"
        ? tk(locale, "approvalsPendingReview")
        : enumLabel(status, locale)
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
      reviewNote: reviewNote.trim() || tk(locale, "approvalsDefaultReviewNote"),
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
        err instanceof Error ? err.message : tk(locale, "approvalsSaveFailed")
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
            {tk(locale, "approvalsTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {autoApproveEnabled
              ? tk(locale, "approvalsSubtitleAutoOn")
              : tk(locale, "approvalsSubtitleManual")}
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
            {tk(locale, "approvalsAutoApproveStatus", {
              state: tk(
                locale,
                autoApproveEnabled ? "approvalsStateOn" : "approvalsStateOff"
              ),
            })}
          </Button>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter((v ?? "ALL") as SubmissionStatus | "ALL")
              resetPagination()
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue>{statusFilterLabel(statusFilter)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                {tk(locale, "approvalsAllRequests")}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_PENDING">
                {tk(locale, "approvalsPendingReview")}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_APPROVED">
                {enumLabel("SUBMISSION_STATUS_APPROVED", locale)}
              </SelectItem>
              <SelectItem value="SUBMISSION_STATUS_REJECTED">
                {enumLabel("SUBMISSION_STATUS_REJECTED", locale)}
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
                  ? tk(locale, "approvalsAllTypes")
                  : enumLabel(typeFilter, locale)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                {tk(locale, "approvalsAllTypes")}
              </SelectItem>
              {SUBMISSION_TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {t(locale, opt.key)}
                </SelectItem>
              ))}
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
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              {tk(locale, "approvalsIncomingSubmissions")} ({submissions.length}
              {nextPageToken ? "+" : ""})
            </CardTitle>
            <CardDescription>
              {tk(locale, "approvalsPageDescription", { page: pageNumber })}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{tk(locale, "approvalsRows")}</span>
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
                  <TableHead>{tk(locale, "approvalsColType")}</TableHead>
                  <TableHead>{tk(locale, "approvalsColName")}</TableHead>
                  <TableHead>{t(locale, "province")}</TableHead>
                  <TableHead>{tk(locale, "approvalsColSafety")}</TableHead>
                  <TableHead>{tk(locale, "approvalsColSubmitter")}</TableHead>
                  <TableHead>{tk(locale, "approvalsColStatus")}</TableHead>
                  <TableHead className="text-right">
                    {tk(locale, "approvalsColAction")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {submissions.map((sub) => (
                  <TableRow key={sub.id}>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant="outline">
                        {enumLabel(sub.type, locale)}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-50 truncate font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        {sub.payload?.category && (
                          <CategoryPinIcon
                            category={sub.payload.category}
                            size={16}
                          />
                        )}
                        <span className="truncate">
                          {sub.payload?.name?.en ||
                            tk(locale, "approvalsSafetyUpdateFallback")}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {provinceLabel(sub.province, locale)}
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
                    <TableCell className="max-w-45 truncate text-xs text-muted-foreground">
                      {sub.submitter?.name || tk(locale, "approvalsAnonymous")}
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
                        {enumLabel(sub.status, locale)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openReview(sub)}
                      >
                        <Eye className="mr-1.5 size-3.5" />
                        {tk(locale, "approvalsReview")}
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
                      {tk(locale, "approvalsEmptyQueue")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>
              {tk(locale, "approvalsPageSummary", {
                page: pageNumber,
                count: submissions.length,
              })}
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
                {tk(locale, "approvalsPrevious")}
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
                {tk(locale, "approvalsNext")}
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
                <DialogTitle>{tk(locale, "approvalsDialogTitle")}</DialogTitle>
                <DialogDescription>
                  {tk(locale, "approvalsDialogDescription", {
                    type: enumLabel(reviewing.type, locale),
                    province: enumLabel(reviewing.province, locale),
                    submitter:
                      reviewing.submitter?.name ||
                      tk(locale, "approvalsAnonymous"),
                  })}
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
                    <strong>{tk(locale, "approvalsSubmitterNoteLabel")}</strong>{" "}
                    “{reviewing.submitter.note}”
                  </div>
                )}

                {reviewing.payload?.photos &&
                  reviewing.payload.photos.length > 0 && (
                    <div className="space-y-1.5">
                      <Label>{tk(locale, "approvalsPhotoEvidence")}</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {reviewing.payload.photos.map((ph, idx) => (
                          <img
                            key={idx}
                            src={
                              ph.url.startsWith("http")
                                ? ph.url
                                : `${API_BASE}${ph.url}`
                            }
                            alt={
                              ph.caption?.en ||
                              tk(locale, "approvalsPhotoEvidenceAlt")
                            }
                            className="h-32 w-full rounded-2xl border object-cover"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                {/* Editable Checkpoint / Zone Fields */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>{tk(locale, "approvalsNameEn")}</Label>
                    <Input
                      disabled={!canEdit}
                      value={editNameEn}
                      onChange={(e) => setEditNameEn(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{tk(locale, "approvalsNameKm")}</Label>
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
                      <Label>{t(locale, "category")}</Label>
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
                              {categoryLabel(editCategory, locale)}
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
                  )}

                  <div className="space-y-1.5">
                    <Label>{t(locale, "safetyLevel")}</Label>
                    <Select
                      disabled={!canEdit}
                      value={editSafety}
                      onValueChange={(v) =>
                        v && setEditSafety(v as SafetyLevel)
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {enumLabel(editSafety, locale)}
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
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>{tk(locale, "approvalsSafetySummaryEn")}</Label>
                    <Textarea
                      disabled={!canEdit}
                      value={editSummaryEn}
                      onChange={(e) => setEditSummaryEn(e.target.value)}
                      rows={2}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{tk(locale, "approvalsFieldNotesEn")}</Label>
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
                      {tk(locale, "approvalsSocialSongLabel")}
                    </Label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Input
                        disabled={!canEdit}
                        value={editFacebook}
                        onChange={(e) => setEditFacebook(e.target.value)}
                        placeholder={t(locale, "facebookLinkPlaceholder")}
                        className="h-8 text-xs"
                      />
                      <Input
                        disabled={!canEdit}
                        value={editYoutube}
                        onChange={(e) => setEditYoutube(e.target.value)}
                        placeholder={t(locale, "youtubeLinkPlaceholder")}
                        className="h-8 text-xs"
                      />
                      <Input
                        disabled={!canEdit}
                        value={editTiktok}
                        onChange={(e) => setEditTiktok(e.target.value)}
                        placeholder={t(locale, "tiktokLinkPlaceholder")}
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
                      <Label>{tk(locale, "approvalsAccessTypes")}</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {ACCESS_TYPE_OPTIONS.map((opt) => (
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
                            {t(locale, opt.key)}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t(locale, "facilities")}</Label>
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
                            {t(locale, opt.key)}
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
                      {tk(locale, "approvalsSatelliteLabel", {
                        lat: editLocation.lat.toFixed(5),
                        lng: editLocation.lng.toFixed(5),
                      })}
                      {canEdit
                        ? ` — ${tk(locale, "approvalsClickMapAdjustPin")}`
                        : ""}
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
                      <Label>{tk(locale, "approvalsTrustBadge")}</Label>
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
                          <SelectValue>{trustLabel(trustLevel)}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="TRUST_LEVEL_COMMUNITY_REPORTED">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="size-3.5 text-blue-600" />{" "}
                              {t(locale, "communityReported")}
                            </span>
                          </SelectItem>
                          <SelectItem value="TRUST_LEVEL_VERIFIED">
                            <span className="inline-flex items-center gap-1.5">
                              <ShieldCheck className="size-3.5 text-emerald-600" />{" "}
                              {tk(locale, "approvalsTrustOfficiallyVerified")}
                            </span>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>{tk(locale, "approvalsReviewerNote")}</Label>
                      <Input
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder={tk(
                          locale,
                          "approvalsReviewerNotePlaceholder"
                        )}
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
                      {tk(locale, "approvalsReject")}
                    </Button>
                    <Button
                      disabled={approveMut.isPending}
                      onClick={handleApprove}
                    >
                      <CheckCircle2 className="mr-1.5 size-4" />
                      {tk(locale, "approvalsApprovePublish")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => setReviewing(null)}
                    >
                      {tk(locale, "approvalsClose")}
                    </Button>
                    {canEditLive && (
                      <Button
                        disabled={savingLive || !editNameEn.trim()}
                        onClick={handleSaveApprovedCheckpoint}
                      >
                        <CheckCircle2 className="mr-1.5 size-4" />
                        {savingLive
                          ? tk(locale, "approvalsSaving")
                          : tk(locale, "approvalsSaveLive")}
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
