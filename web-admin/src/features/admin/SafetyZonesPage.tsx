import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Crosshair, Loader2, Plus, Trash2 } from "lucide-react"
import { api } from "@/api/client"
import {
  queryKeys,
  useAdminSafetyZones,
  useDeleteSafetyZone,
  useMe,
  useVerifySafetyZone,
} from "@/api/queries"
import {
  PROVINCES,
  type GeoPoint,
  type Province,
  type SafetyLevel,
} from "@/api/types"
import { AdminPaginationBar } from "@/components/AdminPaginationBar"
import { CambodiaMap } from "@/components/CambodiaMap"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { getCurrentGpsPosition, getGpsErrorKey, GpsError } from "@/lib/gps"
import { t, useLocale } from "@/lib/i18n"
import { SAFETY_LEVEL_OPTIONS, provinceLabel } from "@/lib/labels"

export function SafetyZonesPage() {
  const { locale } = useLocale()
  const qc = useQueryClient()
  const { data: me } = useMe()
  const { data: zones = [], isLoading } = useAdminSafetyZones()
  const verifyMut = useVerifySafetyZone()
  const deleteMut = useDeleteSafetyZone()

  const [createOpen, setCreateOpen] = useState(false)
  const [nameEn, setNameEn] = useState("")
  const [nameKm, setNameKm] = useState("")
  const [reasonEn, setReasonEn] = useState("")
  const [province, setProvince] = useState<Province>("PROVINCE_KOH_KONG")
  const [level, setLevel] = useState<SafetyLevel>("SAFETY_LEVEL_CAUTION")
  const [center, setCenter] = useState<GeoPoint>({ lng: 103.445, lat: 11.335 })
  const [radiusM, setRadiusM] = useState("2500")
  const [daysValid, setDaysValid] = useState("30")
  const [saving, setSaving] = useState(false)
  const [locatingGps, setLocatingGps] = useState(false)
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null)
  const [pageSize, setPageSize] = useState<number>(100)
  const [page, setPage] = useState<number>(1)

  const totalPages = Math.max(1, Math.ceil(zones.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pagedZones = zones.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const isAdmin = me?.role === "USER_ROLE_ADMIN"

  const handleCreate = async () => {
    setSaving(true)
    try {
      const validUntil = new Date(
        Date.now() + Number(daysValid || 30) * 86400_000
      ).toISOString()
      await api.createSafetyZone({
        name: { en: nameEn.trim(), km: nameKm.trim() },
        province,
        level,
        reason: { en: reasonEn.trim() },
        center,
        radius_m: Number(radiusM) || 1500,
        valid_until: validUntil,
        is_active: true,
      })
      await qc.invalidateQueries({ queryKey: queryKeys.safetyZones })
      await qc.invalidateQueries({ queryKey: ["map-bundle"] })
      setCreateOpen(false)
      setNameEn("")
      setNameKm("")
      setReasonEn("")
    } finally {
      setSaving(false)
    }
  }

  const dateLocale = locale === "km" ? "km-KH" : "en-US"

  return (
    <div className="flex flex-col space-y-3 md:h-full md:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t(locale, "safetyZonesTitle")}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {t(locale, "safetyZonesSubtitle")}
          </p>
        </div>

        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 size-4" />
          {t(locale, "newSafetyZoneButton")}
        </Button>
      </div>

      <Card size="sm" className="md:min-h-0 md:flex-1">
        <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm sm:text-base">
              {t(locale, "configuredZonesCount", { count: zones.length })}
            </CardTitle>
            <CardDescription className="text-xs">
              {t(locale, "configuredZonesDesc")}
            </CardDescription>
          </div>
          <AdminPaginationBar
            compact
            locale={locale}
            summary=""
            page={currentPage}
            hasPrev={currentPage > 1}
            hasNext={currentPage < totalPages}
            pageSize={pageSize}
            pageSizeOptions={[25, 50, 100, 200, 500, 1000]}
            onPageSizeChange={(n) => {
              setPageSize(n)
              setPage(1)
            }}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        </CardHeader>
        <CardContent className="flex flex-col space-y-2.5 md:min-h-0 md:flex-1">
          <Table
            dense
            containerClassName="max-h-[65dvh] min-h-[260px] overflow-auto overscroll-contain rounded-xl border md:max-h-none md:min-h-0 md:flex-1"
          >
            <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)]">
              <TableRow>
                <TableHead>{t(locale, "zoneName")}</TableHead>
                <TableHead>{t(locale, "province")}</TableHead>
                <TableHead>{t(locale, "statusExpiry")}</TableHead>
                <TableHead>{t(locale, "radius")}</TableHead>
                <TableHead>{t(locale, "validUntil")}</TableHead>
                <TableHead className="text-right">
                  {t(locale, "actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedZones.map((z) => (
                <TableRow key={z.id}>
                  <TableCell>
                    <p className="font-medium">{z.name.en}</p>
                    {z.reason?.en && (
                      <p className="max-w-xs truncate text-xs text-muted-foreground">
                        {z.reason.en}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>{provinceLabel(z.province, locale)}</TableCell>
                  <TableCell>
                    <SafetyBadge
                      level={z.level}
                      reviewState={z.review_state}
                      isStale={z.is_stale}
                      locale={locale}
                    />
                  </TableCell>
                  <TableCell>{(z.radius_m / 1000).toFixed(1)} km</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {z.valid_until
                      ? new Date(z.valid_until).toLocaleDateString(dateLocale)
                      : t(locale, "noExpiry")}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        className="h-7 px-2 text-xs"
                        variant={
                          z.review_state ===
                          "REVIEW_STATE_EXPIRED_PENDING_REVIEW"
                            ? "destructive"
                            : "outline"
                        }
                        disabled={verifyMut.isPending}
                        onClick={() =>
                          verifyMut.mutate({
                            id: z.id,
                            validUntilISO: new Date(
                              Date.now() + 30 * 86400_000
                            ).toISOString(),
                          })
                        }
                      >
                        <CheckCircle2 className="mr-1 size-3" />
                        {t(locale, "reverify30d")}
                      </Button>
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7 text-destructive"
                          disabled={deleteMut.isPending}
                          onClick={() => deleteMut.mutate(z.id)}
                          aria-label={t(locale, "deleteSafetyZone")}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!isLoading && zones.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-10 text-center text-muted-foreground"
                  >
                    {t(locale, "noZonesConfigured")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <AdminPaginationBar
            locale={locale}
            summary={t(locale, "checkpointsAdminPagination", {
              page: currentPage,
              shown: pagedZones.length,
              total: zones.length.toLocaleString(),
            })}
            page={currentPage}
            hasPrev={currentPage > 1}
            hasNext={currentPage < totalPages}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          />
        </CardContent>
      </Card>

      <ResponsiveModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        disabled={saving}
        maxWidthClass="sm:max-w-xl"
        title={t(locale, "createSafetyZone")}
        subtitle={t(locale, "createSafetyZoneDesc")}
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t(locale, "cancel")}
            </Button>
            <Button
              disabled={saving || !nameEn.trim() || !reasonEn.trim()}
              onClick={handleCreate}
            >
              {saving ? t(locale, "creating") : t(locale, "createSafetyZone")}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{t(locale, "zoneNameEn")}</Label>
              <Input
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t(locale, "zoneNameKm")}</Label>
              <Input
                value={nameKm}
                onChange={(e) => setNameKm(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{t(locale, "province")}</Label>
              <Select
                value={province}
                onValueChange={(v) => v && setProvince(v as Province)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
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
              <Label>{t(locale, "safetyLevel")}</Label>
              <Select
                value={level}
                onValueChange={(v) => v && setLevel(v as SafetyLevel)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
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
              <Label>{t(locale, "radiusMeters")}</Label>
              <Input
                type="number"
                min={10}
                max={50000}
                value={radiusM}
                onChange={(e) => setRadiusM(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t(locale, "reviewExpiryDays")}</Label>
              <Input
                type="number"
                min={1}
                max={365}
                value={daysValid}
                onChange={(e) => setDaysValid(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>
                {t(locale, "centerLabel", {
                  lat: center.lat.toFixed(4),
                  lng: center.lng.toFixed(4),
                })}
              </Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-full px-2.5 text-xs"
                disabled={locatingGps}
                onClick={async () => {
                  setLocatingGps(true)
                  setGpsErrorMsg(null)
                  try {
                    const fix = await getCurrentGpsPosition()
                    setCenter({ lat: fix.lat, lng: fix.lng })
                  } catch (err) {
                    const key =
                      err instanceof GpsError
                        ? getGpsErrorKey(err.code)
                        : "gpsError"
                    setGpsErrorMsg(t(locale, key))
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
            {gpsErrorMsg && (
              <p className="text-xs text-destructive">{gpsErrorMsg}</p>
            )}
            <div className="h-48 overflow-hidden rounded-2xl border">
              <CambodiaMap
                locale={locale}
                selectedPoint={center}
                previewRadiusM={Number(radiusM) || 1500}
                onPickLocation={setCenter}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{t(locale, "advisoryReasonEn")}</Label>
            <Textarea
              value={reasonEn}
              onChange={(e) => setReasonEn(e.target.value)}
              rows={2}
            />
          </div>
        </div>
      </ResponsiveModal>
    </div>
  )
}
