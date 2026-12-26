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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t(locale, "safetyZonesTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(locale, "safetyZonesSubtitle")}
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 size-4" />
          {t(locale, "newSafetyZoneButton")}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t(locale, "configuredZonesCount", { count: zones.length })}
          </CardTitle>
          <CardDescription>{t(locale, "configuredZonesDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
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
              {zones.map((z) => (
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
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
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
                        <CheckCircle2 className="mr-1 size-3.5" />
                        {t(locale, "reverify30d")}
                      </Button>
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-destructive"
                          disabled={deleteMut.isPending}
                          onClick={() => deleteMut.mutate(z.id)}
                          aria-label={t(locale, "deleteSafetyZone")}
                        >
                          <Trash2 className="size-4" />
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
