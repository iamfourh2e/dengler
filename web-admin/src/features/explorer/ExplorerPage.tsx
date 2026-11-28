import { useEffect, useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  Bookmark,
  Compass,
  Globe,
  LogIn,
  LogOut,
  MapPinPlus,
  Navigation,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Upload,
  Users,
  X,
} from "lucide-react"
import { API_BASE, api } from "@/api/client"
import { queryKeys, useConfirmCheckpoint, useCreateSubmission, useMapBundle, useMe } from "@/api/queries"
import { isFirebaseConfigured, signInWithGooglePopup, signOutFirebase } from "@/lib/firebase"
import {
  CATEGORIES,
  PROVINCES,
  formatEnumLabel,
  localize,
  type Checkpoint,
  type CheckpointCategory,
  type GeoPoint,
  type Locale,
  type Province,
  type SafetyLevel,
  type SubmissionType,
} from "@/api/types"
import { CambodiaMap } from "@/components/CambodiaMap"
import { CheckpointCard } from "@/components/catalog/CheckpointCard"
import { EmergencyContactsCard } from "@/components/catalog/EmergencyContactsCard"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { SafetyZoneAlert } from "@/components/catalog/SafetyZoneAlert"
import { SignalCoverageBadge } from "@/components/catalog/SignalCoverageBadge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

const BOOKMARKS_KEY = "dengler_guest_bookmarks_v1"

function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function ExplorerPage() {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const { data: bundle, isLoading } = useMapBundle()
  const createSubmission = useCreateSubmission()
  const confirmCheckpoint = useConfirmCheckpoint()

  const [locale, setLocale] = useState<Locale>("en")
  const [search, setSearch] = useState("")
  const [provinceFilter, setProvinceFilter] = useState<string>("ALL")
  const [safetyFilter, setSafetyFilter] = useState<string>("ALL")
  const [savedOnly, setSavedOnly] = useState(false)
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks())
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [confirmFeedback, setConfirmFeedback] = useState<string | null>(null)

  // When signed in, load cloud bookmarks and merge any guest bookmarks.
  useEffect(() => {
    if (!me) return
    let active = true
    void (async () => {
      try {
        const local = loadBookmarks()
        const synced =
          local.length > 0 ? await api.syncBookmarks(local) : await api.listBookmarks()
        if (active) {
          setBookmarks(synced)
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(synced))
        }
      } catch {
        // Offline / backend unavailable: keep local bookmarks
      }
    })()
    return () => {
      active = false
    }
  }, [me])

  const handleGoogleSignIn = async () => {
    setAuthError(null)
    setAuthBusy(true)
    try {
      const idToken = await signInWithGooglePopup()
      const res = await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google Sign-In failed")
    } finally {
      setAuthBusy(false)
    }
  }

  const handleSignOut = async () => {
    setAuthBusy(true)
    try {
      await api.logout()
      await signOutFirebase()
      qc.setQueryData(queryKeys.me, null)
    } finally {
      setAuthBusy(false)
    }
  }

  const [selectedCheckpoint, setSelectedCheckpoint] = useState<Checkpoint | null>(null)
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(null)

  // Public suggest / report dialog state
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [subType, setSubType] = useState<SubmissionType>("SUBMISSION_TYPE_NEW_CHECKPOINT")
  const [subProvince, setSubProvince] = useState<Province>("PROVINCE_KAMPOT")
  const [subCategory, setSubCategory] = useState<CheckpointCategory>("CHECKPOINT_CATEGORY_ATTRACTION")
  const [subSafety, setSubSafety] = useState<SafetyLevel>("SAFETY_LEVEL_CAUTION")
  const [subNameEn, setSubNameEn] = useState("")
  const [subNameKm, setSubNameKm] = useState("")
  const [subSummary, setSubSummary] = useState("")
  const [subNotes, setSubNotes] = useState("")
  const [subRadius, setSubRadius] = useState("1500")
  const [subPoint, setSubPoint] = useState<GeoPoint>({ lng: 104.18, lat: 10.61 })
  const [subSubmitterName, setSubSubmitterName] = useState("")
  const [subSubmitterContact, setSubSubmitterContact] = useState("")
  const [subPhotos, setSubPhotos] = useState<string[]>([])
  const [subUploading, setSubUploading] = useState(false)
  const [subFeedback, setSubFeedback] = useState<string | null>(null)

  const toggleBookmark = (id: string) => {
    const removing = bookmarks.includes(id)
    setBookmarks((prev) => {
      const next = removing ? prev.filter((x) => x !== id) : [...prev, id]
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next))
      return next
    })
    if (me) {
      void (removing ? api.removeBookmark(id) : api.addBookmark(id)).catch(() => {})
    }
  }

  const filteredCheckpoints = useMemo(() => {
    const list = bundle?.checkpoints ?? []
    const q = search.trim().toLowerCase()
    return list.filter((cp) => {
      if (provinceFilter !== "ALL" && cp.province !== provinceFilter) return false
      if (safetyFilter !== "ALL" && cp.safety.status !== safetyFilter) return false
      if (savedOnly && !bookmarks.includes(cp.id)) return false
      if (q) {
        const hay = `${cp.name.en} ${cp.name.km ?? ""} ${cp.notes?.en ?? ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [bundle?.checkpoints, provinceFilter, safetyFilter, savedOnly, bookmarks, search])

  const filteredZones = useMemo(() => {
    const list = bundle?.safety_zones ?? []
    return list.filter((z) => {
      if (provinceFilter !== "ALL" && z.province !== provinceFilter) return false
      if (safetyFilter !== "ALL" && z.level !== safetyFilter) return false
      return true
    })
  }, [bundle?.safety_zones, provinceFilter, safetyFilter])

  const handleSubmitRequest = async () => {
    setSubFeedback(null)
    try {
      await createSubmission.mutateAsync({
        type: subType,
        target_id: subType === "SUBMISSION_TYPE_UPDATE_CHECKPOINT" ? selectedCheckpoint?.id : undefined,
        province: subProvince,
        payload: {
          name: { en: subNameEn.trim(), km: subNameKm.trim() },
          category: subCategory,
          location: subPoint,
          radius_m: subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE" ? Number(subRadius) || 1500 : undefined,
          safety_level: subSafety,
          safety_summary: { en: subSummary.trim() },
          notes: { en: subNotes.trim() },
          photos: subPhotos.map((url) => ({ url, caption: { en: subNameEn.trim() } })),
        },
        submitter: {
          name: subSubmitterName.trim(),
          contact: subSubmitterContact.trim(),
          note: subSummary.trim(),
        },
      })
      setSubFeedback("Submitted! An authorized Dengler reviewer/ranger will verify your request before publishing.")
      setSubNameEn("")
      setSubNameKm("")
      setSubSummary("")
      setSubNotes("")
      setSubPhotos([])
    } catch (err) {
      setSubFeedback(err instanceof Error ? err.message : "Failed to submit request")
    }
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b bg-card/80 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Compass className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight">Dengler</h1>
              <Badge variant="secondary" className="text-[11px]">
                Cambodia Outdoor Safety Map
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Verified tourism checkpoints, safety zones & emergency contacts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocale((l) => (l === "en" ? "km" : "en"))}
          >
            <Globe className="mr-1.5 size-3.5" />
            {locale === "en" ? "EN / ខ្មែរ" : "ខ្មែរ / EN"}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setSubType("SUBMISSION_TYPE_NEW_CHECKPOINT")
              setSubFeedback(null)
              setSuggestOpen(true)
            }}
          >
            <MapPinPlus className="mr-1.5 size-3.5" />
            Suggest Spot / Hazard
          </Button>
          {me ? (
            <Button variant="outline" size="sm" disabled={authBusy} onClick={handleSignOut}>
              <LogOut className="mr-1.5 size-3.5" />
              {me.display_name}
            </Button>
          ) : (
            isFirebaseConfigured && (
              <Button variant="outline" size="sm" disabled={authBusy} onClick={handleGoogleSignIn}>
                <LogIn className="mr-1.5 size-3.5" />
                {authBusy ? "Signing in..." : "Google Sign-In"}
              </Button>
            )
          )}
          <Link to="/admin/approvals">
            <Button variant="secondary" size="sm">
              <ShieldCheck className="mr-1.5 size-3.5" />
              Admin Portal
            </Button>
          </Link>
        </div>
      </header>

      {/* Main Split View */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[400px_1fr]">
        {/* Left Sidebar */}
        <aside className="flex min-h-0 flex-col border-r bg-card/40">
          <div className="space-y-3 border-b p-4">
            {authError && (
              <Alert variant="destructive" className="rounded-2xl py-2.5">
                <AlertDescription className="text-xs">{authError}</AlertDescription>
              </Alert>
            )}
            {bundle?.is_demo && (
              <Alert className="rounded-2xl py-2.5">
                <Sparkles className="size-4" />
                <AlertDescription className="text-xs">
                  Previewing built-in Cambodia demo data. Start the Go backend on <code>:8080</code> for live MongoDB sync.
                </AlertDescription>
              </Alert>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={locale === "km" ? "ស្វែងរកទីតាំង..." : "Search waterfalls, trails, rangers..."}
                className="pl-9"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Select value={provinceFilter} onValueChange={(v) => setProvinceFilter(v ?? "ALL")}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {provinceFilter === "ALL"
                      ? "All Provinces"
                      : (() => {
                          const found = PROVINCES.find((p) => p.value === provinceFilter)
                          return found ? (locale === "km" ? found.km : found.label) : provinceFilter
                        })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Provinces</SelectItem>
                  {PROVINCES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {locale === "km" ? p.km : p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={safetyFilter} onValueChange={(v) => setSafetyFilter(v ?? "ALL")}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {safetyFilter === "ALL" ? "All Safety" : formatEnumLabel(safetyFilter)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Safety</SelectItem>
                  <SelectItem value="SAFETY_LEVEL_SAFE">Safe</SelectItem>
                  <SelectItem value="SAFETY_LEVEL_CAUTION">Caution</SelectItem>
                  <SelectItem value="SAFETY_LEVEL_RESTRICTED">Restricted</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {isLoading ? "Loading..." : `${filteredCheckpoints.length} checkpoints · ${filteredZones.length} zones`}
              </span>
              <Button
                size="sm"
                variant={savedOnly ? "default" : "outline"}
                onClick={() => setSavedOnly((s) => !s)}
              >
                <Bookmark className={`mr-1.5 size-3.5 ${savedOnly ? "fill-current" : ""}`} />
                Saved ({bookmarks.length})
              </Button>
            </div>
          </div>

          <Tabs defaultValue="checkpoints" className="flex min-h-0 flex-1 flex-col">
            <div className="px-4 pt-3">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="checkpoints">Checkpoints ({filteredCheckpoints.length})</TabsTrigger>
                <TabsTrigger value="zones">Safety Zones ({filteredZones.length})</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="checkpoints" className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
              {filteredCheckpoints.map((cp) => (
                <CheckpointCard
                  key={cp.id}
                  checkpoint={cp}
                  locale={locale}
                  isBookmarked={bookmarks.includes(cp.id)}
                  onAction={(action) => {
                    if (action === "toggle_bookmark") {
                      toggleBookmark(cp.id)
                    } else {
                      setSelectedCheckpoint(cp)
                      setFocusTarget({ lng: cp.location.lng, lat: cp.location.lat, zoom: 11 })
                    }
                  }}
                />
              ))}
              {filteredCheckpoints.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No checkpoints match your current filters.
                </p>
              )}
            </TabsContent>

            <TabsContent value="zones" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {filteredZones.map((zone) => (
                <SafetyZoneAlert
                  key={zone.id}
                  zone={zone}
                  locale={locale}
                  onAction={() => setFocusTarget({ lng: zone.center.lng, lat: zone.center.lat, zoom: 10 })}
                />
              ))}
              {filteredZones.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No active safety zones in this filter.
                </p>
              )}
            </TabsContent>
          </Tabs>
        </aside>

        {/* Interactive MapLibre Map */}
        <main className="relative min-h-[420px]">
          <CambodiaMap
            checkpoints={filteredCheckpoints}
            safetyZones={filteredZones}
            focusTarget={focusTarget}
            onSelectCheckpoint={(cp) => {
              setSelectedCheckpoint(cp)
              setFocusTarget({ lng: cp.location.lng, lat: cp.location.lat, zoom: 11 })
            }}
          />

          {/* Map Legend */}
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-2 rounded-3xl bg-card/90 px-3.5 py-2 text-xs shadow-lg ring-1 ring-border backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-emerald-500" /> Safe
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-amber-500" /> Caution
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-red-500" /> Restricted / Expired
            </span>
          </div>
        </main>
      </div>

      {/* Checkpoint Detail Slide-Over Sheet */}
      <Sheet open={!!selectedCheckpoint} onOpenChange={(open) => !open && setSelectedCheckpoint(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selectedCheckpoint && (
            <div className="space-y-5 p-2">
              <SheetHeader>
                <div className="flex items-start justify-between gap-2 pr-6">
                  <div>
                    <SheetTitle className="text-xl">{localize(selectedCheckpoint.name, locale)}</SheetTitle>
                    <SheetDescription>
                      {formatEnumLabel(selectedCheckpoint.province)} · {formatEnumLabel(selectedCheckpoint.category)}
                    </SheetDescription>
                  </div>
                  <Button
                    size="sm"
                    variant={bookmarks.includes(selectedCheckpoint.id) ? "default" : "outline"}
                    onClick={() => toggleBookmark(selectedCheckpoint.id)}
                  >
                    <Bookmark
                      className={`mr-1.5 size-3.5 ${bookmarks.includes(selectedCheckpoint.id) ? "fill-current" : ""}`}
                    />
                    {bookmarks.includes(selectedCheckpoint.id) ? "Saved" : "Save"}
                  </Button>
                </div>
              </SheetHeader>

              <div className="space-y-2.5 rounded-3xl bg-muted/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SafetyBadge
                      level={selectedCheckpoint.safety.status}
                      isStale={selectedCheckpoint.safety.is_stale}
                    />
                    <Badge variant="secondary" className="gap-1 text-[11px]">
                      {selectedCheckpoint.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED" ? (
                        <ShieldCheck className="size-3 text-emerald-600" />
                      ) : (
                        <Users className="size-3 text-blue-600" />
                      )}
                      {selectedCheckpoint.safety.trust_level !== "TRUST_LEVEL_COMMUNITY_REPORTED"
                        ? "Verified"
                        : "Community Reported"}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Verified:{" "}
                    {selectedCheckpoint.safety.last_verified_at
                      ? new Date(selectedCheckpoint.safety.last_verified_at).toLocaleDateString()
                      : "Unverified"}
                  </span>
                </div>
                {selectedCheckpoint.safety.summary?.en && (
                  <p className="text-sm">{localize(selectedCheckpoint.safety.summary, locale)}</p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">
                    {selectedCheckpoint.safety.confirm_count ?? 0} traveler confirmations
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={confirmCheckpoint.isPending || authBusy || bundle?.is_demo}
                    onClick={async () => {
                      setConfirmFeedback(null)
                      try {
                        if (!me) {
                          const idToken = await signInWithGooglePopup()
                          const authRes = await api.googleSignIn(idToken)
                          qc.setQueryData(queryKeys.me, authRes.user)
                        }
                        const updated = await confirmCheckpoint.mutateAsync(selectedCheckpoint.id)
                        setSelectedCheckpoint(updated)
                        setConfirmFeedback("Thanks! Your Google-verified vote was counted.")
                      } catch (err) {
                        setConfirmFeedback(err instanceof Error ? err.message : "Could not confirm")
                      }
                    }}
                  >
                    <ThumbsUp className="mr-1.5 size-3.5" />
                    {me ? "Confirm Accurate" : "Sign in & Confirm"}
                  </Button>
                </div>
                {confirmFeedback && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">{confirmFeedback}</p>
                )}
              </div>

              {selectedCheckpoint.photos && selectedCheckpoint.photos.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {selectedCheckpoint.photos.map((ph, idx) => (
                    <img
                      key={idx}
                      src={ph.url.startsWith("http") ? ph.url : `${API_BASE}${ph.url}`}
                      alt={ph.caption?.en || selectedCheckpoint.name.en}
                      className="h-32 w-full rounded-2xl border object-cover"
                    />
                  ))}
                </div>
              )}

              {selectedCheckpoint.notes?.en && (
                <div>
                  <h3 className="mb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Overview & Field Notes
                  </h3>
                  <p className="text-sm leading-relaxed">{localize(selectedCheckpoint.notes, locale)}</p>
                </div>
              )}

              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Cambodia Mobile Signal Coverage
                </h3>
                <SignalCoverageBadge coverage={selectedCheckpoint.signal_coverage} />
              </div>

              {(selectedCheckpoint.access_types?.length || selectedCheckpoint.facilities?.length) && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Access
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedCheckpoint.access_types ?? []).map((a) => (
                        <Badge key={a} variant="secondary">
                          {formatEnumLabel(a)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Facilities
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedCheckpoint.facilities ?? []).map((f) => (
                        <Badge key={f} variant="outline">
                          {formatEnumLabel(f)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {selectedCheckpoint.entry_fee && (
                <div className="rounded-2xl border p-3 text-xs">
                  <span className="font-semibold">Entry Fee: </span>
                  Local {selectedCheckpoint.entry_fee.local_khr?.toLocaleString() ?? 0} KHR · Foreigner $
                  {selectedCheckpoint.entry_fee.foreigner_usd ?? 0} USD
                </div>
              )}

              <EmergencyContactsCard
                contacts={selectedCheckpoint.emergency_contacts ?? []}
                locale={locale}
              />

              <Separator />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Coords: {selectedCheckpoint.location.lat.toFixed(4)}, {selectedCheckpoint.location.lng.toFixed(4)}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      const { lat, lng } = selectedCheckpoint.location
                      window.open(
                        `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
                        "_blank",
                        "noopener,noreferrer"
                      )
                    }}
                  >
                    <Navigation className="mr-1.5 size-3.5" />
                    Get Directions
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSubType("SUBMISSION_TYPE_UPDATE_CHECKPOINT")
                      setSubProvince(selectedCheckpoint.province)
                      setSubNameEn(selectedCheckpoint.name.en)
                      setSubPoint(selectedCheckpoint.location)
                      setSubFeedback(null)
                      setSuggestOpen(true)
                    }}
                  >
                    Report Update
                  </Button>
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Public Suggest / Report Dialog (Maker-Checker Submission) */}
      <Dialog open={suggestOpen} onOpenChange={setSuggestOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Suggest a Checkpoint or Safety Update</DialogTitle>
            <DialogDescription>
              All public requests go to our authorized Approval Queue for ranger/admin verification before appearing on the map.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Request Type</Label>
                <Select value={subType} onValueChange={(v) => v && setSubType(v as SubmissionType)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUBMISSION_TYPE_NEW_CHECKPOINT">New Checkpoint</SelectItem>
                    <SelectItem value="SUBMISSION_TYPE_UPDATE_CHECKPOINT">Update Checkpoint Safety</SelectItem>
                    <SelectItem value="SUBMISSION_TYPE_NEW_SAFETY_ZONE">New Hazard / Safety Zone</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Province</Label>
                <Select value={subProvince} onValueChange={(v) => v && setSubProvince(v as Province)}>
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Place / Zone Name (EN) *</Label>
                <Input value={subNameEn} onChange={(e) => setSubNameEn(e.target.value)} placeholder="e.g. Secret Lake" />
              </div>
              <div className="space-y-1.5">
                <Label>Name (Khmer — optional)</Label>
                <Input value={subNameKm} onChange={(e) => setSubNameKm(e.target.value)} placeholder="ឧ. ទំនប់ប្រឡាយទឹកឈូ" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Safety Level</Label>
                <Select value={subSafety} onValueChange={(v) => v && setSubSafety(v as SafetyLevel)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SAFETY_LEVEL_SAFE">Safe</SelectItem>
                    <SelectItem value="SAFETY_LEVEL_CAUTION">Caution</SelectItem>
                    <SelectItem value="SAFETY_LEVEL_RESTRICTED">Restricted / Danger</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE" ? (
                <div className="space-y-1.5">
                  <Label>Zone Radius (meters)</Label>
                  <Input
                    type="number"
                    min={10}
                    max={50000}
                    value={subRadius}
                    onChange={(e) => setSubRadius(e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select value={subCategory} onValueChange={(v) => v && setSubCategory(v as CheckpointCategory)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Click Map to Set Location ({subPoint.lat.toFixed(4)}, {subPoint.lng.toFixed(4)})</Label>
              <div className="h-44 overflow-hidden rounded-2xl border">
                <CambodiaMap
                  selectedPoint={subPoint}
                  previewRadiusM={subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE" ? Number(subRadius) : undefined}
                  onPickLocation={setSubPoint}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Safety Summary / Ground Condition *</Label>
              <Textarea
                value={subSummary}
                onChange={(e) => setSubSummary(e.target.value)}
                placeholder="e.g. Muddy road after rain, 4x4 recommended, strong current..."
                rows={2}
              />
            </div>

            <div className="space-y-2 rounded-2xl border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Upload className="size-4 text-muted-foreground" />
                  <span>
                    {subUploading
                      ? "Uploading photos..."
                      : `Attach photo evidence (${subPhotos.length}/4, max 5MB each)`}
                  </span>
                </div>
                <Input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  disabled={subUploading || subPhotos.length >= 4}
                  className="w-44 text-xs"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, 4 - subPhotos.length)
                    if (files.length === 0) return
                    setSubUploading(true)
                    try {
                      const uploaded: string[] = []
                      for (const file of files) {
                        const res = await api.uploadPublicMedia(file)
                        uploaded.push(res.url)
                      }
                      setSubPhotos((prev) => [...prev, ...uploaded])
                    } catch (err) {
                      setSubFeedback(err instanceof Error ? err.message : "Photo upload failed")
                    } finally {
                      setSubUploading(false)
                      e.target.value = ""
                    }
                  }}
                />
              </div>
              {subPhotos.length > 0 && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {subPhotos.map((url, idx) => (
                    <div key={idx} className="relative overflow-hidden rounded-xl border">
                      <img
                        src={url.startsWith("http") ? url : `${API_BASE}${url}`}
                        alt=""
                        className="h-16 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setSubPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Your Name (optional)</Label>
                <Input value={subSubmitterName} onChange={(e) => setSubSubmitterName(e.target.value)} placeholder="Sokha" />
              </div>
              <div className="space-y-1.5">
                <Label>Phone / Email (optional)</Label>
                <Input value={subSubmitterContact} onChange={(e) => setSubSubmitterContact(e.target.value)} placeholder="+855-..." />
              </div>
            </div>

            {subFeedback && (
              <Alert className="rounded-2xl">
                <AlertDescription className="text-xs">{subFeedback}</AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSuggestOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={createSubmission.isPending || !subNameEn.trim()}
              onClick={handleSubmitRequest}
            >
              {createSubmission.isPending ? "Submitting..." : "Submit for Verification"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
