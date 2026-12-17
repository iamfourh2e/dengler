import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Plus, Trash2 } from "lucide-react"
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
  formatEnumLabel,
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

export function SafetyZonesPage() {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Safety Zones
          </h1>
          <p className="text-sm text-muted-foreground">
            Fail-closed hazard & safe zones: expired zones stay visible as{" "}
            <code>EXPIRED_PENDING_REVIEW</code> until re-verified.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 size-4" />
          New Safety Zone
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Configured Zones ({zones.length})
          </CardTitle>
          <CardDescription>
            Circle geometry (center + radius_m) for v1 with fail-closed expiry
            monitoring.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Zone Name</TableHead>
                <TableHead>Province</TableHead>
                <TableHead>Status / Expiry</TableHead>
                <TableHead>Radius</TableHead>
                <TableHead>Valid Until</TableHead>
                <TableHead className="text-right">Actions</TableHead>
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
                  <TableCell>{formatEnumLabel(z.province)}</TableCell>
                  <TableCell>
                    <SafetyBadge
                      level={z.level}
                      reviewState={z.review_state}
                      isStale={z.is_stale}
                    />
                  </TableCell>
                  <TableCell>{(z.radius_m / 1000).toFixed(1)} km</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {z.valid_until
                      ? new Date(z.valid_until).toLocaleDateString()
                      : "No expiry"}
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
                        Re-verify (+30d)
                      </Button>
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-destructive"
                          disabled={deleteMut.isPending}
                          onClick={() => deleteMut.mutate(z.id)}
                          aria-label="Delete safety zone"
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
                    No safety zones configured yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Safety Zone</DialogTitle>
            <DialogDescription>
              Click the map to place the center point and adjust the radius.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Zone Name (EN) *</Label>
                <Input
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Zone Name (KM)</Label>
                <Input
                  value={nameKm}
                  onChange={(e) => setNameKm(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Province</Label>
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
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Safety Level</Label>
                <Select
                  value={level}
                  onValueChange={(v) => v && setLevel(v as SafetyLevel)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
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
                <Label>Radius (meters, 10–50,000)</Label>
                <Input
                  type="number"
                  min={10}
                  max={50000}
                  value={radiusM}
                  onChange={(e) => setRadiusM(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Review Expiry (days)</Label>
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
              <Label>
                Center ({center.lat.toFixed(4)}, {center.lng.toFixed(4)})
              </Label>
              <div className="h-48 overflow-hidden rounded-2xl border">
                <CambodiaMap
                  selectedPoint={center}
                  previewRadiusM={Number(radiusM) || 1500}
                  onPickLocation={setCenter}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Advisory Reason (EN) *</Label>
              <Textarea
                value={reasonEn}
                onChange={(e) => setReasonEn(e.target.value)}
                rows={2}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !nameEn.trim() || !reasonEn.trim()}
              onClick={handleCreate}
            >
              {saving ? "Creating..." : "Create Safety Zone"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
