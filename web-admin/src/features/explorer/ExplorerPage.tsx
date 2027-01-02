import {
  lazy,
  Suspense,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { Link } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  ArrowUp,
  Bike,
  Bookmark,
  Car,
  Check,
  ClipboardPaste,
  CloudOff,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Download,
  ExternalLink,
  Flag,
  Flame,
  Footprints,
  ImagePlus,
  Link2,
  List,
  Loader2,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPinPlus,
  Maximize2,
  MessageSquare,
  Minimize2,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  ThumbsUp,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react"
import { API_BASE, ApiError, api } from "@/api/client"
import {
  queryKeys,
  useCheckpointComments,
  useCheckpointRating,
  useConfirmCheckpoint,
  useCreateCheckpointComment,
  useCreateSubmission,
  useDeleteCheckpointComment,
  useMapBundle,
  useMe,
  usePopularFeed,
  useRateCheckpoint,
  useUpdateCheckpointComment,
} from "@/api/queries"
const PopularReelsFeed = lazy(() =>
  import("./PopularReelsFeed").then((m) => ({ default: m.PopularReelsFeed }))
)
import {
  clearPhoneRecaptcha,
  confirmPhoneOtp,
  isFirebaseConfigured,
  normalizePhoneNumber,
  sendPhoneOtp,
  signInWithGooglePopup,
  signOutFirebase,
  type ConfirmationResult,
} from "@/lib/firebase"
import { t, useLocale } from "@/lib/i18n"
import { isVideoUrl, normalizeExternalUrl } from "@/lib/comment-links"
import {
  ACCESS_TYPE_OPTIONS,
  FACILITY_OPTIONS,
  categoryLabel,
  enumLabel,
  provinceLabel,
} from "@/lib/labels"
import {
  findContainingSafetyZones,
  formatRelativeSyncTime,
  haversineKm,
} from "@/lib/geo"
import { hasDirtyBookmarks, markBookmarksDirty } from "@/lib/offline-map-store"
import {
  inferCategoryFromPlaceText,
  parseGoogleMapsDetails,
  splitBilingualPlaceName,
} from "@/lib/location-input"
import {
  getSocialLinkExample,
  validateSocialLinkSync,
  verifySocialLinkForReels,
  type SocialPlatform,
} from "@/lib/social-links"
import {
  formatFacebookPageLabel,
  isFacebookPageOrProfileUrl,
} from "@/lib/comment-links"
import {
  getCurrentGpsPosition,
  getGpsErrorKey,
  GpsError,
  requestCompassPermission,
  watchDeviceCompass,
  watchGpsPosition,
  type GpsFix,
} from "@/lib/gps"
import { type NavVehicleType } from "@/lib/category-icons"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import {
  getProvinceCenter,
  inferProvinceFromCoords,
  isPointInCambodia,
  lookupNearbyPlace,
} from "@/lib/osm-lookup"
import {
  TrailerAudioPlayer,
  appendTrailerSongToNotes,
  extractTrailerSongFromNotes,
  getTrailerSongLabel,
} from "@/lib/reels-audio"
import { AudioEqualizerIcon } from "@/components/AudioEqualizerIcon"
import {
  extractImagesFromClipboardData,
  prepareImageFileForUpload,
  readImagesFromNavigatorClipboard,
} from "@/lib/clipboard-image"
import {
  appendKeywordsToNotes,
  extractKeywordsFromNotes,
  matchPlaceSearch,
} from "@/lib/place-search"
import { LanguageChanger } from "@/components/LanguageChanger"
import { ThemeChanger } from "@/components/ThemeChanger"
import { KhmerSongPicker } from "@/components/KhmerSongPicker"
import { KeywordTagsInput } from "@/components/KeywordTagsInput"
import {
  CommentAttachments,
  CommentTextWithLinks,
} from "@/components/CommentRichContent"
import { SignalCoveragePicker } from "@/components/SignalCoveragePicker"
import { HorizontalScroll } from "@/components/ui/horizontal-scroll"
import { useUserCheckpoints } from "@/hooks/useUserCheckpoints"
import {
  ensureOfflineAreaListener,
  startOfflineAreaDownload,
  subscribeOfflineAreasChanged,
} from "@/lib/offline-area-jobs"
import {
  boundsForRadius,
  clampZoomRange,
  countTiles,
  generateOfflineAreaId,
  getDownloadableTileTemplate,
  loadOfflineAreas,
  type OfflineArea,
} from "@/lib/offline-areas"
import { resolveDownloadableStyleId } from "@/lib/map-styles"
import {
  dataUrlToFile,
  isUserCheckpointId,
  toMapCheckpoint,
  userCheckpointIdFromMapId,
} from "@/lib/user-checkpoints"
import { setUserCheckpointSubmittedId } from "@/lib/user-checkpoint-sync"
import { MyCheckpointDialog } from "./MyCheckpointDialog"
import { OfflineMapDialog } from "./OfflineMapDialog"
import {
  CATEGORIES,
  PROVINCES,
  localize,
  type AccessType,
  type Checkpoint,
  type CheckpointCategory,
  type Facility,
  type GeoPoint,
  type Province,
  type SafetyLevel,
  type SignalCoverage,
  type SubmissionType,
  type UserCheckpoint,
} from "@/api/types"
import {
  CambodiaMap,
  type MapStyleId,
  type MapViewInfo,
} from "@/components/CambodiaMap"
import { CheckpointCard } from "@/components/catalog/CheckpointCard"
import { EmergencyContactsCard } from "@/components/catalog/EmergencyContactsCard"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { SafetyZoneAlert } from "@/components/catalog/SafetyZoneAlert"
import { SignalCoverageBadge } from "@/components/catalog/SignalCoverageBadge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ResponsiveModal } from "@/components/ui/responsive-modal"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

const LIST_PAGE_STEP = 20
const SELECTED_POINT_ZOOM = 15

const DEFAULT_SIGNAL_COVERAGE: SignalCoverage = {
  smart: "SIGNAL_STRENGTH_NONE",
  cellcard: "SIGNAL_STRENGTH_NONE",
  metfone: "SIGNAL_STRENGTH_NONE",
}

const BOOKMARKS_KEY = "dengler_guest_bookmarks_v1"
const DIRECTIONS_PREF_KEY = "dengler_directions_pref_v1"

type DirectionProvider = "web" | "google" | "apple" | "waze" | "osm"

interface RouteStep {
  instructionEn: string
  instructionKm: string
  modifier?: string
  type?: string
  distanceM: number
  location: GeoPoint
}

interface ActiveRouteInfo {
  path: [number, number][]
  origin: GeoPoint
  destination: GeoPoint
  distanceKm: number
  durationMin: number
  destinationName: string
  steps: RouteStep[]
  notice?: string
}

function formatOsrmStep(
  type: string | undefined,
  modifier: string | undefined,
  roadName: string | undefined
): { en: string; km: string } {
  const road = roadName && roadName.trim().length > 0 ? roadName.trim() : ""
  if (type === "arrive") {
    return { en: t("en", "navStepArrive"), km: t("km", "navStepArrive") }
  }
  if (type === "depart") {
    return road
      ? {
          en: t("en", "navStepHeadAlong", { road }),
          km: t("km", "navStepHeadAlong", { road }),
        }
      : {
          en: t("en", "navStepStartDriving"),
          km: t("km", "navStepStartDriving"),
        }
  }
  if (modifier?.includes("left")) {
    return road
      ? {
          en: t("en", "navStepTurnLeftOnto", { road }),
          km: t("km", "navStepTurnLeftOnto", { road }),
        }
      : { en: t("en", "navStepTurnLeft"), km: t("km", "navStepTurnLeft") }
  }
  if (modifier?.includes("right")) {
    return road
      ? {
          en: t("en", "navStepTurnRightOnto", { road }),
          km: t("km", "navStepTurnRightOnto", { road }),
        }
      : { en: t("en", "navStepTurnRight"), km: t("km", "navStepTurnRight") }
  }
  if (type === "roundabout" || type === "rotary") {
    return road
      ? {
          en: t("en", "navStepRoundaboutOnto", { road }),
          km: t("km", "navStepRoundaboutOnto", { road }),
        }
      : {
          en: t("en", "navStepRoundabout"),
          km: t("km", "navStepRoundabout"),
        }
  }
  return road
    ? {
        en: t("en", "navStepContinueOnto", { road }),
        km: t("km", "navStepContinueOnto", { road }),
      }
    : {
        en: t("en", "navStepContinueStraight"),
        km: t("km", "navStepContinueStraight"),
      }
}

function loadSavedDirectionPref(): DirectionProvider | null {
  try {
    const raw = localStorage.getItem(DIRECTIONS_PREF_KEY)
    if (
      raw === "web" ||
      raw === "google" ||
      raw === "apple" ||
      raw === "waze" ||
      raw === "osm"
    ) {
      return raw
    }
    return null
  } catch {
    return null
  }
}

function saveDirectionPref(pref: DirectionProvider | null): void {
  try {
    if (pref) {
      localStorage.setItem(DIRECTIONS_PREF_KEY, pref)
    } else {
      localStorage.removeItem(DIRECTIONS_PREF_KEY)
    }
  } catch {
    // ignore
  }
}

function computeBearing(from: GeoPoint, to: GeoPoint): number {
  const lat1 = (from.lat * Math.PI) / 180
  const lat2 = (to.lat * Math.PI) / 180
  const dLng = ((to.lng - from.lng) * Math.PI) / 180
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

function findLookaheadPoint(
  origin: GeoPoint,
  path: [number, number][],
  fallback: GeoPoint,
  minMeters = 22
): { base: GeoPoint; target: GeoPoint; distanceM: number } {
  if (path.length === 0) {
    return { base: origin, target: fallback, distanceM: Infinity }
  }
  if (path.length === 1) {
    const only = { lng: path[0][0], lat: path[0][1] }
    return {
      base: only,
      target: fallback,
      distanceM: haversineKm(origin, only) * 1000,
    }
  }

  const metersPerDegLat = 111320
  const metersPerDegLng = Math.max(
    1,
    Math.cos((origin.lat * Math.PI) / 180) * 111320
  )

  let bestSegIdx = 0
  let bestDistSqM = Infinity
  let bestLng = path[0][0]
  let bestLat = path[0][1]

  for (let i = 0; i < path.length - 1; i++) {
    const ax = (path[i][0] - origin.lng) * metersPerDegLng
    const ay = (path[i][1] - origin.lat) * metersPerDegLat
    const bx = (path[i + 1][0] - origin.lng) * metersPerDegLng
    const by = (path[i + 1][1] - origin.lat) * metersPerDegLat
    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy
    const t =
      lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0
    const px = ax + t * dx
    const py = ay + t * dy
    const distSqM = px * px + py * py
    if (distSqM < bestDistSqM) {
      bestDistSqM = distSqM
      bestSegIdx = i
      bestLng = path[i][0] + t * (path[i + 1][0] - path[i][0])
      bestLat = path[i][1] + t * (path[i + 1][1] - path[i][1])
    }
  }

  const base: GeoPoint = { lng: bestLng, lat: bestLat }
  let remainingM = minMeters
  let curLng = bestLng
  let curLat = bestLat

  for (let i = bestSegIdx; i < path.length - 1; i++) {
    const nextLng = path[i + 1][0]
    const nextLat = path[i + 1][1]
    const segLenM = Math.hypot(
      (nextLng - curLng) * metersPerDegLng,
      (nextLat - curLat) * metersPerDegLat
    )
    if (segLenM >= remainingM && segLenM > 0.5) {
      const frac = remainingM / segLenM
      return {
        base,
        target: {
          lng: curLng + frac * (nextLng - curLng),
          lat: curLat + frac * (nextLat - curLat),
        },
        distanceM: Math.sqrt(bestDistSqM),
      }
    }
    remainingM -= segLenM
    curLng = nextLng
    curLat = nextLat
  }

  return {
    base,
    target: { lng: path[path.length - 1][0], lat: path[path.length - 1][1] },
    distanceM: Math.sqrt(bestDistSqM),
  }
}

type TravelMode = "driving" | "cycling" | "foot"

function appendSocialLinksToNotes(
  notes: string,
  fb: string,
  yt: string,
  tt: string
): string {
  const lines = [notes.trim()]
  const fbUrl = normalizeExternalUrl(fb)
  const ytUrl = normalizeExternalUrl(yt)
  const ttUrl = normalizeExternalUrl(tt)
  if (fbUrl) lines.push(`Facebook: ${fbUrl}`)
  if (ytUrl) lines.push(`YouTube: ${ytUrl}`)
  if (ttUrl) lines.push(`TikTok: ${ttUrl}`)
  return lines.filter(Boolean).join("\n")
}

function parseNotesAndSocialLinks(raw?: string): {
  cleanNotes: string
  links: { facebook?: string; youtube?: string; tiktok?: string }
  keywords: string
  keywordList: string[]
} {
  if (!raw) return { cleanNotes: "", links: {}, keywords: "", keywordList: [] }
  const { keywords, keywordList, notesWithoutKeywords } =
    extractKeywordsFromNotes(raw)
  const links: { facebook?: string; youtube?: string; tiktok?: string } = {}
  const kept: string[] = []
  for (const line of notesWithoutKeywords.split("\n")) {
    const trimmed = line.trim()
    if (/^Facebook:\s*https?:\/\//i.test(trimmed)) {
      links.facebook = trimmed.replace(/^Facebook:\s*/i, "").trim()
    } else if (/^YouTube:\s*https?:\/\//i.test(trimmed)) {
      links.youtube = trimmed.replace(/^YouTube:\s*/i, "").trim()
    } else if (/^TikTok:\s*https?:\/\//i.test(trimmed)) {
      links.tiktok = trimmed.replace(/^TikTok:\s*/i, "").trim()
    } else {
      kept.push(line)
    }
  }
  return { cleanNotes: kept.join("\n").trim(), links, keywords, keywordList }
}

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
  const rateCheckpoint = useRateCheckpoint()

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  )
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null)
  const [sortByNearest, setSortByNearest] = useState(false)
  const [locatingUser, setLocatingUser] = useState(false)

  const {
    mapCheckpoints,
    ownedCheckpoints,
    userCheckpoints,
    pendingCount,
    upsert,
    remove: removeUserCheckpoint,
    syncNow,
    syncing,
    lastSyncedAt,
    lastSyncError,
  } = useUserCheckpoints(me, isOnline)

  const [myOnly, setMyOnly] = useState(false)
  const [myDialogOpen, setMyDialogOpen] = useState(false)
  const [editingMyCheckpointId, setEditingMyCheckpointId] = useState<
    string | null
  >(null)
  const [myDialogSeedPoint, setMyDialogSeedPoint] = useState<GeoPoint | null>(
    null
  )
  const [offlineDialogOpen, setOfflineDialogOpen] = useState(false)
  const [personalNotice, setPersonalNotice] = useState<string | null>(null)
  const [pendingDeleteMyCheckpoint, setPendingDeleteMyCheckpoint] = useState<{
    id: string
    name: string
  } | null>(null)
  const [submitForMyCheckpointId, setSubmitForMyCheckpointId] = useState<
    string | null
  >(null)
  const [submittingMyCheckpoint, setSubmittingMyCheckpoint] = useState(false)
  const [savedOfflineAreasCount, setSavedOfflineAreasCount] = useState(0)

  useEffect(() => {
    if (!personalNotice) return
    const timer = window.setTimeout(() => setPersonalNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [personalNotice])

  useEffect(() => {
    ensureOfflineAreaListener()
    let active = true
    const reload = () => {
      void loadOfflineAreas().then((rows) => {
        if (active) setSavedOfflineAreasCount(rows.length)
      })
    }
    reload()
    const unsubscribe = subscribeOfflineAreasChanged(reload)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    }
    const handleOffline = () => setIsOnline(false)
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [qc])

  // Auto-acquire GPS fix on load when permission is already granted (so offline refresh shows user GPS immediately)
  useEffect(() => {
    let active = true
    const tryAutoGps = async () => {
      try {
        let permissionGranted = false
        try {
          if (navigator.permissions?.query) {
            const status = await navigator.permissions.query({
              name: "geolocation",
            })
            if (status.state !== "granted") return
            permissionGranted = true
          }
        } catch {
          // Permissions API unsupported (e.g. older iOS Safari): fall through.
        }
        // Only auto-locate without a known permission grant when offline, so
        // online loads never trigger an unexpected geolocation prompt.
        if (!permissionGranted && navigator.onLine !== false) return
        const fix = await getCurrentGpsPosition({
          highAccuracyTimeoutMs: 5000,
          fallbackTimeoutMs: 7000,
        })
        if (active) {
          setUserLocation({ lat: fix.lat, lng: fix.lng })
        }
      } catch {
        // Ignore silent auto-locate errors
      }
    }
    void tryAutoGps()
    return () => {
      active = false
    }
  }, [])

  const { locale } = useLocale()
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const [provinceFilters, setProvinceFilters] = useState<string[]>([])
  const [safetyFilters, setSafetyFilters] = useState<string[]>([])
  const [categoryFilters, setCategoryFilters] = useState<string[]>([])
  const [cpListLimit, setCpListLimit] = useState<number>(LIST_PAGE_STEP)
  const [zoneListLimit, setZoneListLimit] = useState<number>(LIST_PAGE_STEP)
  const [mobileView, setMobileView] = useState<"map" | "list">("map")
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [directionsDialogOpen, setDirectionsDialogOpen] = useState(false)
  const [directionsAlways, setDirectionsAlways] = useState(false)
  const [savedDirectionPref, setSavedDirectionPref] =
    useState<DirectionProvider | null>(() => loadSavedDirectionPref())
  const [activeRoute, setActiveRoute] = useState<ActiveRouteInfo | null>(null)
  const [routeBusy, setRouteBusy] = useState(false)
  const [navActive, setNavActive] = useState(false)
  const [navVoice, setNavVoice] = useState(false)
  const [navFollow, setNavFollow] = useState(true)
  const [navArrived, setNavArrived] = useState(false)
  const [navMode, setNavMode] = useState<TravelMode>("driving")
  const [navVehicle, setNavVehicle] = useState<NavVehicleType>("car")
  const [navBearing, setNavBearing] = useState(0)
  const [currentStepIdx, setCurrentStepIdx] = useState(0)
  const routeCheckpointRef = useRef<Checkpoint | null>(null)
  const [navigationCamera, setNavigationCamera] = useState<{
    lng: number
    lat: number
    bearing?: number
    pitch?: number
    zoom?: number
  } | null>(null)
  const stopWatchRef = useRef<(() => void) | null>(null)
  const stopCompassRef = useRef<(() => void) | null>(null)
  const compassHeadingRef = useRef<number | null>(null)
  const [gpsNotice, setGpsNotice] = useState<string | null>(null)
  const lastSpokenStepRef = useRef<number>(-1)
  const activeRouteRef = useRef<ActiveRouteInfo | null>(null)
  useEffect(() => {
    activeRouteRef.current = activeRoute
  }, [activeRoute])
  const [savedOnly, setSavedOnly] = useState(false)
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks())
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [authMode, setAuthMode] = useState<"register" | "login">("register")
  const [authName, setAuthName] = useState("")
  const [authEmail, setAuthEmail] = useState("")
  const [authPassword, setAuthPassword] = useState("")
  const [authPhone, setAuthPhone] = useState("")
  const [authOtp, setAuthOtp] = useState("")
  const [phoneConfirmation, setPhoneConfirmation] =
    useState<ConfirmationResult | null>(null)
  const [phoneOtpSentTo, setPhoneOtpSentTo] = useState<string | null>(null)
  const [profilePhoneOpen, setProfilePhoneOpen] = useState(false)
  const [confirmFeedbackState, setConfirmFeedbackState] = useState<{
    id: string
    msg: string
    isError?: boolean
  } | null>(null)
  const [commentText, setCommentText] = useState("")
  const [commentLinkOpen, setCommentLinkOpen] = useState(false)
  const [commentLinkUrl, setCommentLinkUrl] = useState("")
  const [commentMediaUrls, setCommentMediaUrls] = useState<string[]>([])
  const [commentUploading, setCommentUploading] = useState(false)
  const commentFileInputRef = useRef<HTMLInputElement | null>(null)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [replyToId, setReplyToId] = useState<string | null>(null)
  const [replyText, setReplyText] = useState("")
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingCommentText, setEditingCommentText] = useState("")
  const [editingCommentLink, setEditingCommentLink] = useState("")
  const [showAllCommentsForId, setShowAllCommentsForId] = useState<
    string | null
  >(null)
  const [expandedReplyIds, setExpandedReplyIds] = useState<
    Record<string, boolean>
  >({})

  // When signed in and online, load cloud bookmarks and merge any offline/guest bookmarks.
  useEffect(() => {
    if (!me || !isOnline) return
    let active = true
    void (async () => {
      try {
        const local = loadBookmarks()
        const synced =
          local.length > 0 || hasDirtyBookmarks()
            ? await api.syncBookmarks(local)
            : await api.listBookmarks()
        if (active) {
          setBookmarks(synced)
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(synced))
          markBookmarksDirty(false)
        }
      } catch {
        // Offline / backend unavailable: keep local bookmarks
      }
    })()
    return () => {
      active = false
    }
  }, [me, isOnline])

  const handleGoogleSignIn = async () => {
    setAuthError(null)
    setAuthBusy(true)
    try {
      const idToken = await signInWithGooglePopup(me ? "link" : "explorer")
      if (!idToken) return // Redirect flow started smoothly
      const res = me
        ? await api.linkSocialAccount(idToken)
        : await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      setAuthDialogOpen(false)
      setProfileDialogOpen(false)
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setAuthError(
        isNetwork
          ? t(locale, "cannotReachServer")
          : err instanceof Error
            ? err.message
            : t(locale, "googleSignInFailed")
      )
    } finally {
      setAuthBusy(false)
    }
  }

  const handleSignOut = async () => {
    setAuthBusy(true)
    try {
      // Fire-and-forget: backend may be offline, still clear local session
      await Promise.allSettled([api.logout(), signOutFirebase()])
      qc.setQueryData(queryKeys.me, null)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleGuestSignIn = async () => {
    setAuthError(null)
    setAuthBusy(true)
    try {
      const res = await api.guestSignIn(authName.trim() || undefined)
      qc.setQueryData(queryKeys.me, res.user)
      setAuthDialogOpen(false)
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setAuthError(
        isNetwork
          ? t(locale, "cannotReachServer")
          : err instanceof Error
            ? err.message
            : t(locale, "guestSignInFailed")
      )
    } finally {
      setAuthBusy(false)
    }
  }

  const resetPhoneOtpState = () => {
    clearPhoneRecaptcha()
    setPhoneConfirmation(null)
    setPhoneOtpSentTo(null)
    setAuthOtp("")
  }

  const handleSendPhoneOtp = async (recaptchaContainerId: string) => {
    setAuthError(null)
    setAuthBusy(true)
    try {
      const normalized = normalizePhoneNumber(authPhone)
      const confirmation = await sendPhoneOtp(normalized, recaptchaContainerId)
      setPhoneConfirmation(confirmation)
      setPhoneOtpSentTo(normalized)
      setAuthOtp("")
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : t(locale, "failedSendSmsOtp")
      )
    } finally {
      setAuthBusy(false)
    }
  }

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!phoneConfirmation) return
    setAuthError(null)
    setAuthBusy(true)
    try {
      const idToken = await confirmPhoneOtp(
        phoneConfirmation,
        authOtp,
        authName
      )
      const res = me
        ? await api.linkSocialAccount(idToken)
        : await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      if (me?.email.endsWith("@guest.dengler.local")) {
        void qc.invalidateQueries({ queryKey: ["bookmarks"] })
      }
      resetPhoneOtpState()
      setProfilePhoneOpen(false)
      setAuthDialogOpen(false)
      setProfileDialogOpen(false)
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setAuthError(
        isNetwork
          ? t(locale, "cannotReachServer")
          : err instanceof Error
            ? err.message
            : t(locale, "phoneOtpVerificationFailed")
      )
    } finally {
      setAuthBusy(false)
    }
  }

  const handleDirectAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (authMode === "register") return
    setAuthError(null)
    setAuthBusy(true)
    try {
      const isGuestSession = Boolean(me?.email.endsWith("@guest.dengler.local"))
      const res = isGuestSession
        ? await api.comboRealAccount({
            email: authEmail,
            password: authPassword,
          })
        : await api.login(authEmail, authPassword)
      qc.setQueryData(queryKeys.me, res.user)
      if (isGuestSession) {
        void qc.invalidateQueries({ queryKey: ["bookmarks"] })
      }
      setAuthDialogOpen(false)
      setAuthPassword("")
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setAuthError(
        isNetwork
          ? t(locale, "cannotReachServer")
          : err instanceof Error
            ? err.message
            : t(locale, "authenticationFailed")
      )
    } finally {
      setAuthBusy(false)
    }
  }

  const [selectedCheckpoint, setSelectedCheckpoint] =
    useState<Checkpoint | null>(null)
  const activeCheckpoint = useMemo(
    () =>
      selectedCheckpoint
        ? (bundle?.checkpoints.find((c) => c.id === selectedCheckpoint.id) ??
          mapCheckpoints.find((c) => c.id === selectedCheckpoint.id) ??
          selectedCheckpoint)
        : null,
    [bundle?.checkpoints, mapCheckpoints, selectedCheckpoint]
  )
  const activeNotesMeta = useMemo(() => {
    if (!activeCheckpoint?.notes?.en && !activeCheckpoint?.notes?.km) {
      return null
    }
    const localizedNotes = localize(activeCheckpoint.notes, locale)
    const extractedLocal = extractTrailerSongFromNotes(localizedNotes)
    const song =
      extractedLocal.song ||
      extractTrailerSongFromNotes(activeCheckpoint.notes?.en).song
    const parsedEn = parseNotesAndSocialLinks(
      extractTrailerSongFromNotes(activeCheckpoint.notes?.en).notesWithoutSong
    )
    const parsedLocal = parseNotesAndSocialLinks(
      extractedLocal.notesWithoutSong
    )
    const links = {
      facebook: parsedLocal.links.facebook || parsedEn.links.facebook,
      youtube: parsedLocal.links.youtube || parsedEn.links.youtube,
      tiktok: parsedLocal.links.tiktok || parsedEn.links.tiktok,
    }
    const cleanNotes = parsedLocal.cleanNotes || parsedEn.cleanNotes
    const keywordList =
      parsedLocal.keywordList.length > 0
        ? parsedLocal.keywordList
        : parsedEn.keywordList
    return {
      cleanNotes,
      links,
      keywordList,
      song,
      hasLinks: Boolean(links.facebook || links.youtube || links.tiktok),
      hasSong: Boolean(song && song !== "https://"),
    }
  }, [activeCheckpoint, locale])
  const isActiveUserCheckpoint = Boolean(activeCheckpoint?.is_user_checkpoint)
  const activeUserRecord = useMemo(
    () =>
      activeCheckpoint?.is_user_checkpoint
        ? (ownedCheckpoints.find(
            (uc) => uc.id === userCheckpointIdFromMapId(activeCheckpoint.id)
          ) ?? null)
        : null,
    [activeCheckpoint, ownedCheckpoints]
  )
  const { data: checkpointRating } = useCheckpointRating(
    isActiveUserCheckpoint ? undefined : activeCheckpoint?.id,
    me?.id
  )
  const [hoverRating, setHoverRating] = useState(0)
  const [ratingFeedbackState, setRatingFeedbackState] = useState<{
    id: string
    msg: string
  } | null>(null)
  const ratingFeedback =
    ratingFeedbackState &&
    activeCheckpoint &&
    ratingFeedbackState.id === activeCheckpoint.id
      ? ratingFeedbackState.msg
      : null
  const confirmFeedback =
    confirmFeedbackState &&
    activeCheckpoint &&
    confirmFeedbackState.id === activeCheckpoint.id
      ? confirmFeedbackState
      : null
  const hasConfirmed = Boolean(
    me && !isActiveUserCheckpoint && checkpointRating?.user_confirmed
  )
  const [detailSongPlaying, setDetailSongPlaying] = useState(false)
  type DetailSheetDetent = "peek" | "half" | "full"
  const [detailSheetDetent, setDetailSheetDetent] = useState<DetailSheetDetent>(
    () => {
      try {
        const saved = localStorage.getItem("dengler_detail_sheet_detent")
        if (saved === "peek" || saved === "half" || saved === "full")
          return saved
      } catch {
        // ignore storage errors
      }
      return "half"
    }
  )
  useEffect(() => {
    try {
      localStorage.setItem("dengler_detail_sheet_detent", detailSheetDetent)
    } catch {
      // ignore storage errors
    }
  }, [detailSheetDetent])
  const [sheetDragHeightPx, setSheetDragHeightPx] = useState<number | null>(
    null
  )
  const detailSheetRef = useRef<HTMLDivElement | null>(null)
  const detailBodyScrollRef = useRef<HTMLDivElement | null>(null)
  const suppressHandleClickRef = useRef(false)
  const sheetDragStateRef = useRef<{
    startY: number
    startHeight: number
    currentHeight: number
    didDrag: boolean
    fromBody: boolean
  } | null>(null)
  const detailAudioPlayerRef = useRef<TrailerAudioPlayer | null>(null)
  /* eslint-disable react-hooks/set-state-in-effect -- reset detail audio and sheet drag layout when switching checkpoints */
  useEffect(() => {
    detailAudioPlayerRef.current?.stop()
    setDetailSongPlaying(false)
    setSheetDragHeightPx(null)
    sheetDragStateRef.current = null
    if (detailBodyScrollRef.current) {
      detailBodyScrollRef.current.scrollTop = 0
    }
  }, [activeCheckpoint?.id])
  /* eslint-enable react-hooks/set-state-in-effect */

  const getDetailDetentHeights = () => {
    const parentH =
      detailSheetRef.current?.parentElement?.clientHeight ||
      (typeof window !== "undefined" ? window.innerHeight : 800)
    const peekH = 164
    const halfH = Math.round(parentH * 0.52)
    const fullH = Math.min(
      Math.round(parentH * 0.84),
      Math.max(halfH + 80, parentH - 92)
    )
    return { peekH, halfH, fullH }
  }

  const handleDetailSheetTouchStart = (
    fromBody: boolean,
    e: React.TouchEvent
  ) => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) return
    const sheetEl = detailSheetRef.current
    const touch = e.touches[0]
    if (!sheetEl || !touch) return
    if (fromBody && detailSheetDetent === "full") {
      const currentScrollTop = detailBodyScrollRef.current?.scrollTop ?? 0
      if (currentScrollTop > 2) {
        sheetDragStateRef.current = null
        return
      }
    }
    const h = sheetEl.getBoundingClientRect().height
    sheetDragStateRef.current = {
      startY: touch.clientY,
      startHeight: h,
      currentHeight: h,
      didDrag: false,
      fromBody,
    }
  }

  const handleDetailSheetTouchMove = (e: React.TouchEvent) => {
    const st = sheetDragStateRef.current
    const touch = e.touches[0]
    if (!st || !touch) return
    const deltaY = touch.clientY - st.startY
    const target = e.target as HTMLElement | null
    const startedOnInteractive = Boolean(
      target?.closest("button, a, input, select, textarea")
    )
    const threshold = startedOnInteractive ? 12 : 6
    if (!st.didDrag && Math.abs(deltaY) < threshold) return

    if (st.fromBody && detailSheetDetent === "full") {
      const currentScrollTop = detailBodyScrollRef.current?.scrollTop ?? 0
      if (deltaY < 0 || currentScrollTop > 2) {
        if (!st.didDrag) {
          sheetDragStateRef.current = null
        }
        return
      }
    }

    st.didDrag = true
    const { fullH } = getDetailDetentHeights()
    const nextH = Math.max(96, Math.min(fullH + 18, st.startHeight - deltaY))
    st.currentHeight = nextH
    setSheetDragHeightPx(Math.round(nextH))
  }

  const handleDetailSheetTouchEnd = (e: React.TouchEvent) => {
    const st = sheetDragStateRef.current
    sheetDragStateRef.current = null
    setSheetDragHeightPx(null)
    if (!st || !st.didDrag) return

    suppressHandleClickRef.current = true
    window.setTimeout(() => {
      suppressHandleClickRef.current = false
    }, 60)

    const endY = e.changedTouches[0]?.clientY ?? st.startY
    const deltaY = endY - st.startY
    const { peekH, halfH, fullH } = getDetailDetentHeights()
    const finalH = st.currentHeight

    if (detailSheetDetent === "peek" && deltaY > 65) {
      setSelectedCheckpoint(null)
      return
    }
    if (finalH < 120 && deltaY > 95) {
      setSelectedCheckpoint(null)
      return
    }

    let next: DetailSheetDetent
    if (deltaY < -35) {
      if (detailSheetDetent === "peek") {
        next = finalH > (halfH + fullH) / 2 ? "full" : "half"
      } else {
        next = "full"
      }
    } else if (deltaY > 35) {
      if (detailSheetDetent === "full") {
        next = finalH < (peekH + halfH) / 2 ? "peek" : "half"
      } else {
        next = "peek"
      }
    } else {
      const distances: Array<[DetailSheetDetent, number]> = [
        ["peek", Math.abs(finalH - peekH)],
        ["half", Math.abs(finalH - halfH)],
        ["full", Math.abs(finalH - fullH)],
      ]
      distances.sort((a, b) => a[1] - b[1])
      next = distances[0][0]
    }
    if (next !== "full" && detailBodyScrollRef.current) {
      detailBodyScrollRef.current.scrollTop = 0
    }
    setDetailSheetDetent(next)
  }
  useEffect(() => {
    return () => {
      detailAudioPlayerRef.current?.dispose()
      detailAudioPlayerRef.current = null
    }
  }, [])
  const { data: checkpointComments = [] } = useCheckpointComments(
    isActiveUserCheckpoint ? undefined : activeCheckpoint?.id
  )
  const createCheckpointComment = useCreateCheckpointComment()
  const updateCheckpointComment = useUpdateCheckpointComment()
  const deleteCheckpointComment = useDeleteCheckpointComment()
  const [focusTarget, setFocusTarget] = useState<{
    lng: number
    lat: number
    zoom?: number
  } | null>(null)
  const [mainMapStyle, setMainMapStyle] = useState<MapStyleId>("bright")
  const mainMapViewRef = useRef<MapViewInfo | null>(null)
  const [mapBounds, setMapBounds] = useState<MapViewInfo["bounds"] | null>(null)
  const [inMapViewOnly, setInMapViewOnly] = useState(true)
  const [mapSearchOpen, setMapSearchOpen] = useState(false)
  const [mapSearchMaxHeightPx, setMapSearchMaxHeightPx] = useState<
    number | null
  >(null)
  const [mapFilterOpen, setMapFilterOpen] = useState(false)
  const mapSearchContainerRef = useRef<HTMLDivElement | null>(null)
  const mapFilterContainerRef = useRef<HTMLDivElement | null>(null)
  const mapSearchInputRef = useRef<HTMLInputElement | null>(null)
  const [directPublishBusy, setDirectPublishBusy] = useState(false)
  const subLookupAbortRef = useRef<AbortController | null>(null)
  const [reelsOpen, setReelsOpen] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(max-width: 767px)")
    const syncRootChrome = () => {
      if (reelsOpen) return
      const isMobileMap = mq.matches && mobileView === "map"
      document.documentElement.style.backgroundColor = isMobileMap
        ? "transparent"
        : ""
      document.body.style.backgroundColor = isMobileMap ? "transparent" : ""
      document.documentElement.style.overflow = isMobileMap ? "hidden" : ""
      document.body.style.overflow = isMobileMap ? "hidden" : ""
    }
    syncRootChrome()
    mq.addEventListener("change", syncRootChrome)
    return () => {
      mq.removeEventListener("change", syncRootChrome)
      if (!reelsOpen) {
        document.documentElement.style.backgroundColor = ""
        document.body.style.backgroundColor = ""
        document.documentElement.style.overflow = ""
        document.body.style.overflow = ""
      }
    }
  }, [mobileView, reelsOpen])
  const [reelsInitialId, setReelsInitialId] = useState<string | null>(null)
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<{
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
  } | null>(null)

  const [isInstalled, setIsInstalled] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        ("standalone" in window.navigator &&
          (window.navigator as Navigator & { standalone?: boolean })
            .standalone === true))
  )
  const [installHintVisible, setInstallHintVisible] = useState(false)

  const isIosSafari =
    typeof navigator !== "undefined" &&
    /iphone|ipad|ipod/i.test(navigator.userAgent) &&
    !/crios|fxios|edgios/i.test(navigator.userAgent) &&
    !isInstalled
  const canInstallPwa = Boolean(deferredInstallPrompt) && !isInstalled
  const showHomeInstallButton = !isInstalled && (canInstallPwa || isIosSafari)

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>
          userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
        }
      )
    }
    const onAppInstalled = () => {
      setIsInstalled(true)
      setDeferredInstallPrompt(null)
      setInstallHintVisible(false)
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall)
    window.addEventListener("appinstalled", onAppInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall)
      window.removeEventListener("appinstalled", onAppInstalled)
    }
  }, [])

  const handleInstallAppClick = () => {
    if (deferredInstallPrompt) {
      void deferredInstallPrompt.prompt().then(() => {
        setDeferredInstallPrompt(null)
      })
    } else if (isIosSafari) {
      setInstallHintVisible((v) => !v)
    }
  }

  const { data: trendingShelfData } = usePopularFeed({
    tab: "trending",
    limit: 8,
    enabled: !reelsOpen,
  })
  const trendingShelfItems = useMemo(
    () => trendingShelfData?.pages[0]?.items ?? [],
    [trendingShelfData?.pages]
  )

  // Public suggest / report dialog state
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [subMapExpanded, setSubMapExpanded] = useState(false)
  const [subType, setSubType] = useState<SubmissionType>(
    "SUBMISSION_TYPE_NEW_CHECKPOINT"
  )
  const [subProvince, setSubProvince] = useState<Province>("PROVINCE_KAMPOT")
  const [subCategory, setSubCategory] = useState<CheckpointCategory>(
    "CHECKPOINT_CATEGORY_ATTRACTION"
  )
  const [subSafety, setSubSafety] = useState<SafetyLevel>(
    "SAFETY_LEVEL_CAUTION"
  )
  const [subNameEn, setSubNameEn] = useState("")
  const [subNameKm, setSubNameKm] = useState("")
  const [subSummary, setSubSummary] = useState("")
  const [subNotes, setSubNotes] = useState("")
  const [subRadius, setSubRadius] = useState("1500")
  const [subPoint, setSubPoint] = useState<GeoPoint>({
    lng: 104.18,
    lat: 10.61,
  })
  const [subMapFocus, setSubMapFocus] = useState<{
    lng: number
    lat: number
    zoom?: number
  } | null>(null)
  const [subSubmitterName, setSubSubmitterName] = useState("")
  const [subSubmitterContact, setSubSubmitterContact] = useState("")
  const [subShowContactPublic, setSubShowContactPublic] = useState(true)
  const [subFacebookUrl, setSubFacebookUrl] = useState("")
  const [subYoutubeUrl, setSubYoutubeUrl] = useState("")
  const [subTiktokUrl, setSubTiktokUrl] = useState("")
  const [socialCheckStatus, setSocialCheckStatus] = useState<
    Record<
      SocialPlatform,
      {
        state: "idle" | "checking" | "ok" | "error"
        linkKind?: "video" | "page"
        message?: string
      }
    >
  >({
    facebook: { state: "idle" },
    youtube: { state: "idle" },
    tiktok: { state: "idle" },
  })
  const [socialPopupAlert, setSocialPopupAlert] = useState<{
    platform: SocialPlatform
    reason: string
    blockedUrl?: string
  } | null>(null)
  const socialVerifySeqRef = useRef<Record<SocialPlatform, number>>({
    facebook: 0,
    youtube: 0,
    tiktok: 0,
  })
  const [subTrailerSong, setSubTrailerSong] = useState("")
  const [subKeywords, setSubKeywords] = useState("")
  const [subAccessTypes, setSubAccessTypes] = useState<AccessType[]>([])
  const [subFacilities, setSubFacilities] = useState<Facility[]>([])
  const [subSignal, setSubSignal] = useState<SignalCoverage>(
    DEFAULT_SIGNAL_COVERAGE
  )
  const [subPhotos, setSubPhotos] = useState<string[]>([])
  const [subUploading, setSubUploading] = useState(false)
  const [subPhotoDragging, setSubPhotoDragging] = useState(false)
  const [subPhotoHint, setSubPhotoHint] = useState<string | null>(null)
  const subPhotoZoneRef = useRef<HTMLDivElement | null>(null)
  const [subLocationPaste, setSubLocationPaste] = useState("")
  const [subResolvingLocation, setSubResolvingLocation] = useState(false)
  const [subLocationMsg, setSubLocationMsg] = useState<string | null>(null)
  const [subLocationError, setSubLocationError] = useState<string | null>(null)
  const [subFeedback, setSubFeedback] = useState<string | null>(null)

  const uploadSubPhotoFiles = async (rawFiles: File[]) => {
    const remaining = 4 - subPhotos.length
    if (remaining <= 0 || rawFiles.length === 0) return
    setSubPhotoHint(null)
    setSubFeedback(null)
    setSubUploading(true)
    try {
      const uploaded: string[] = []
      for (const rawFile of rawFiles.slice(0, remaining)) {
        const prepared = await prepareImageFileForUpload(rawFile)
        const res = await api.uploadPublicMedia(prepared)
        uploaded.push(res.url)
      }
      if (uploaded.length > 0) {
        setSubPhotos((prev) => [...prev, ...uploaded].slice(0, 4))
      }
    } catch (err) {
      setSubFeedback(
        err instanceof Error ? err.message : t(locale, "photoUploadFailed")
      )
    } finally {
      setSubUploading(false)
    }
  }

  const handleSubPhotoPasteEvent = (e: React.ClipboardEvent) => {
    if (subUploading || subPhotos.length >= 4) return
    const imgs = extractImagesFromClipboardData(
      e.clipboardData,
      4 - subPhotos.length
    )
    if (imgs.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    void uploadSubPhotoFiles(imgs)
  }

  const handleSubPhotoPasteClick = async () => {
    if (subUploading || subPhotos.length >= 4) return
    setSubPhotoHint(null)
    try {
      const imgs = await readImagesFromNavigatorClipboard(4 - subPhotos.length)
      if (imgs.length === 0) {
        setSubPhotoHint(t(locale, "clipboardNoImage"))
        return
      }
      await uploadSubPhotoFiles(imgs)
    } catch {
      setSubPhotoHint(t(locale, "clipboardUseShortcut"))
      subPhotoZoneRef.current?.focus()
    }
  }

  const uploadCommentPhotoFiles = async (rawFiles: File[]) => {
    const remaining = 4 - commentMediaUrls.length
    if (remaining <= 0 || rawFiles.length === 0) return
    setCommentError(null)
    setCommentUploading(true)
    try {
      const uploaded: string[] = []
      for (const rawFile of rawFiles.slice(0, remaining)) {
        const prepared = await prepareImageFileForUpload(rawFile)
        const res = await api.uploadPublicMedia(prepared)
        uploaded.push(res.url)
      }
      if (uploaded.length > 0) {
        setCommentMediaUrls((prev) => [...prev, ...uploaded].slice(0, 4))
      }
    } catch (err) {
      setCommentError(
        err instanceof Error ? err.message : t(locale, "mediaUploadFailed")
      )
    } finally {
      setCommentUploading(false)
    }
  }

  const toggleBookmark = (id: string) => {
    // Personal checkpoints live in the user's private store and cannot be bookmarked.
    if (isUserCheckpointId(id)) return
    const removing = bookmarks.includes(id)
    setBookmarks((prev) => {
      const next = removing ? prev.filter((x) => x !== id) : [...prev, id]
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next))
      return next
    })
    if (me) {
      if (!isOnline) {
        markBookmarksDirty(true)
      } else {
        void (removing ? api.removeBookmark(id) : api.addBookmark(id)).catch(
          () => {
            markBookmarksDirty(true)
          }
        )
      }
    }
  }

  const handleToggleNearestSort = async () => {
    if (sortByNearest) {
      setSortByNearest(false)
      return
    }
    if (userLocation) {
      setSortByNearest(true)
      return
    }
    setLocatingUser(true)
    try {
      const fix = await getCurrentGpsPosition({
        highAccuracyTimeoutMs: 6000,
        fallbackTimeoutMs: 8000,
      })
      setUserLocation({ lat: fix.lat, lng: fix.lng })
      setSortByNearest(true)
    } catch {
      if (mainMapViewRef.current) {
        setUserLocation({
          lng: mainMapViewRef.current.lng,
          lat: mainMapViewRef.current.lat,
        })
        setSortByNearest(true)
      }
    } finally {
      setLocatingUser(false)
    }
  }

  const runDirections = async (
    provider: DirectionProvider,
    cp: Checkpoint,
    modeOverride?: TravelMode
  ) => {
    const dest = cp.location
    const activeMode = modeOverride ?? navMode
    // Online: redirect "web" preference to Google Maps; Offline: keep in-app direct compass navigation.
    if (provider !== "web" || isOnline) {
      const effectiveProvider: Exclude<DirectionProvider, "web"> =
        provider === "web" ? "google" : provider
      const urlMap: Record<Exclude<DirectionProvider, "web">, string> = {
        google: `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}`,
        apple: `https://maps.apple.com/?daddr=${dest.lat},${dest.lng}`,
        waze: `https://waze.com/ul?ll=${dest.lat},${dest.lng}&navigate=yes`,
        osm: `https://www.openstreetmap.org/directions?to=${dest.lat}%2C${dest.lng}`,
      }
      window.open(urlMap[effectiveProvider], "_blank", "noopener,noreferrer")
      return
    }

    routeCheckpointRef.current = cp
    setRouteBusy(true)
    if (window.innerWidth < 640) {
      setSelectedCheckpoint(null)
    }
    setMobileView("map")

    let origin: GeoPoint | null
    let notice: string | undefined

    try {
      const fix = await getCurrentGpsPosition({
        highAccuracyTimeoutMs: 5000,
        fallbackTimeoutMs: 8000,
        fallbackMaximumAgeMs: 300_000,
      })
      origin = { lat: fix.lat, lng: fix.lng }
    } catch {
      origin = null
    }

    if (!origin) {
      const view = mainMapViewRef.current
      origin = view
        ? { lat: view.lat, lng: view.lng }
        : { lat: 11.5564, lng: 104.9282 }
      notice = t(locale, "dirGpsDenied")
    }

    const defaultSpeedKmh =
      activeMode === "foot" ? 5 : activeMode === "cycling" ? 25 : 40
    let path: [number, number][] = [
      [origin.lng, origin.lat],
      [dest.lng, dest.lat],
    ]
    let distanceKm = haversineKm(origin, dest)
    let durationMin = Math.max(
      1,
      Math.round((distanceKm / defaultSpeedKmh) * 60)
    )
    let steps: RouteStep[] = [
      {
        instructionEn: `${t("en", "navFollowRoute")} ${cp.name.en}`,
        instructionKm: `${t("km", "navFollowRoute")} ${cp.name.km || cp.name.en}`,
        distanceM: Math.round(distanceKm * 1000),
        location: dest,
      },
    ]

    if (!isOnline) {
      notice = notice
        ? `${notice} · ${t(locale, "dirOfflineDirectRoute")}`
        : t(locale, "dirOfflineDirectRoute")
    } else {
      try {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 5000)
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/${activeMode}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true`,
          { signal: controller.signal }
        )
        window.clearTimeout(timer)
        if (res.ok) {
          const data = (await res.json()) as {
            routes?: Array<{
              distance?: number
              duration?: number
              geometry?: { coordinates?: [number, number][] }
              legs?: Array<{
                steps?: Array<{
                  distance?: number
                  name?: string
                  maneuver?: {
                    type?: string
                    modifier?: string
                    location?: [number, number]
                  }
                }>
              }>
            }>
          }
          const route = data.routes?.[0]
          if (
            route?.geometry?.coordinates &&
            route.geometry.coordinates.length >= 2
          ) {
            const coords = route.geometry.coordinates
            const first = coords[0]
            const distFromOriginM =
              haversineKm(origin, { lng: first[0], lat: first[1] }) * 1000
            if (distFromOriginM <= 300) {
              origin = { lng: first[0], lat: first[1] }
              path = coords
            } else {
              path = [[origin.lng, origin.lat], ...coords]
            }
            if (typeof route.distance === "number") {
              distanceKm = route.distance / 1000
            }
            if (typeof route.duration === "number") {
              durationMin = Math.max(1, Math.round(route.duration / 60))
            }
            const rawSteps = route.legs?.[0]?.steps ?? []
            if (rawSteps.length > 0) {
              steps = rawSteps
                .filter(
                  (s) => s.maneuver?.location && s.maneuver.location.length >= 2
                )
                .map((s) => {
                  const formatted = formatOsrmStep(
                    s.maneuver?.type,
                    s.maneuver?.modifier,
                    s.name
                  )
                  const loc = s.maneuver!.location!
                  return {
                    instructionEn: formatted.en,
                    instructionKm: formatted.km,
                    modifier: s.maneuver?.modifier,
                    type: s.maneuver?.type,
                    distanceM: Math.round(s.distance ?? 0),
                    location: { lng: loc[0], lat: loc[1] },
                  }
                })
            }
          }
        }
      } catch {
        // Fallback to straight-line route if OSRM is unreachable
      }
    }
    setRouteBusy(false)

    setNavActive(false)
    setNavArrived(false)
    setCurrentStepIdx(0)
    lastSpokenStepRef.current = -1
    setNavigationCamera(null)
    setActiveRoute({
      path,
      origin,
      destination: dest,
      distanceKm,
      durationMin,
      destinationName: localize(cp.name, locale),
      steps,
      notice,
    })
  }

  const stopLiveNavigation = (clearRoute = false) => {
    stopWatchRef.current?.()
    stopWatchRef.current = null
    stopCompassRef.current?.()
    stopCompassRef.current = null
    compassHeadingRef.current = null
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel()
    }
    setNavActive(false)
    setNavArrived(false)
    setNavigationCamera(null)
    if (clearRoute) {
      setActiveRoute(null)
    }
  }

  const speakInstruction = (text: string) => {
    if (
      !navVoice ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window)
    )
      return
    try {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = locale === "km" ? "km-KH" : "en-US"
      window.speechSynthesis.speak(utter)
    } catch {
      // ignore speech synthesis errors
    }
  }

  const startLiveNavigation = () => {
    if (!activeRoute) return
    stopWatchRef.current?.()
    stopWatchRef.current = null
    stopCompassRef.current?.()
    stopCompassRef.current = null
    void requestCompassPermission().then((granted) => {
      if (granted) {
        stopCompassRef.current = watchDeviceCompass((deg) => {
          compassHeadingRef.current = deg
        })
      }
    })

    setSelectedCheckpoint(null)
    setNavActive(true)
    setNavFollow(true)
    setNavArrived(false)
    setCurrentStepIdx(0)
    lastSpokenStepRef.current = 0

    const firstStep = activeRoute.steps[0]
    if (firstStep) {
      speakInstruction(
        locale === "km" ? firstStep.instructionKm : firstStep.instructionEn
      )
    }

    const routeStart: GeoPoint =
      activeRoute.path.length >= 1
        ? { lng: activeRoute.path[0][0], lat: activeRoute.path[0][1] }
        : activeRoute.origin
    const { base: startBase, target: firstTarget } = findLookaheadPoint(
      routeStart,
      activeRoute.path,
      activeRoute.destination,
      18
    )
    const initialBearing = computeBearing(startBase, firstTarget)
    setNavBearing(initialBearing)
    setNavigationCamera({
      lng: routeStart.lng,
      lat: routeStart.lat,
      zoom: navMode === "foot" ? 18.2 : 17.8,
      pitch: 60,
      bearing: initialBearing,
    })

    const handleWatchPosition = (fix: GpsFix) => {
      const userPt: GeoPoint = {
        lat: fix.lat,
        lng: fix.lng,
      }
      const gpsHeading =
        fix.heading !== null && fix.speed !== null && fix.speed >= 2.2
          ? fix.heading
          : undefined
      const fallbackSpeed =
        navMode === "foot" ? 5 : navMode === "cycling" ? 25 : 40
      const speedKmh =
        fix.speed !== null && fix.speed > 1.5 ? fix.speed * 3.6 : fallbackSpeed

      const routeSnap = activeRouteRef.current
      const {
        base: roadBase,
        target: roadAhead,
        distanceM: offRouteM,
      } = routeSnap
        ? findLookaheadPoint(userPt, routeSnap.path, routeSnap.destination, 22)
        : { base: userPt, target: activeRoute.destination, distanceM: Infinity }
      const onRoute = offRouteM <= 45
      const finalBearing = onRoute
        ? computeBearing(roadBase, roadAhead)
        : (gpsHeading ??
          compassHeadingRef.current ??
          computeBearing(userPt, roadAhead))
      const cameraCenter = onRoute ? roadBase : userPt

      setActiveRoute((prev) => {
        if (!prev) return prev
        const remKm = haversineKm(userPt, prev.destination)
        const remMin = Math.max(1, Math.round((remKm / speedKmh) * 60))

        if (remKm * 1000 <= 35) {
          setNavArrived(true)
        } else {
          let bestIdx = 0
          for (let i = 0; i < prev.steps.length - 1; i++) {
            const d = haversineKm(userPt, prev.steps[i].location) * 1000
            if (d <= 35) {
              bestIdx = Math.min(i + 1, prev.steps.length - 1)
            }
          }
          setCurrentStepIdx((curr) => {
            const nextIdx = Math.max(curr, bestIdx)
            if (nextIdx !== lastSpokenStepRef.current && prev.steps[nextIdx]) {
              lastSpokenStepRef.current = nextIdx
              speakInstruction(
                locale === "km"
                  ? prev.steps[nextIdx].instructionKm
                  : prev.steps[nextIdx].instructionEn
              )
            }
            return nextIdx
          })
        }

        return {
          ...prev,
          origin: userPt,
          distanceKm: remKm,
          durationMin: remMin,
        }
      })

      setNavBearing(finalBearing)
      setNavFollow((following) => {
        if (following) {
          setNavigationCamera({
            lng: cameraCenter.lng,
            lat: cameraCenter.lat,
            zoom: navMode === "foot" ? 18.2 : 17.8,
            pitch: 60,
            bearing: finalBearing,
          })
        }
        return following
      })
    }

    stopWatchRef.current = watchGpsPosition(handleWatchPosition)
  }

  useEffect(() => {
    return () => {
      stopWatchRef.current?.()
      stopWatchRef.current = null
      stopCompassRef.current?.()
      stopCompassRef.current = null
    }
  }, [])

  const handleSelectDirectionProvider = (provider: DirectionProvider) => {
    if (!activeCheckpoint) return
    if (directionsAlways) {
      saveDirectionPref(provider)
      setSavedDirectionPref(provider)
    }
    setDirectionsDialogOpen(false)
    void runDirections(provider, activeCheckpoint)
  }

  const allCheckpoints = useMemo(
    () => [...(bundle?.checkpoints ?? []), ...mapCheckpoints],
    [bundle?.checkpoints, mapCheckpoints]
  )

  const filteredCheckpoints = useMemo(() => {
    const list = myOnly ? mapCheckpoints : allCheckpoints
    const q = deferredSearch.trim().toLowerCase()
    return list.filter((cp) => {
      if (provinceFilters.length > 0 && !provinceFilters.includes(cp.province))
        return false
      if (safetyFilters.length > 0 && !safetyFilters.includes(cp.safety.status))
        return false
      if (
        categoryFilters.length > 0 &&
        !cp.is_user_checkpoint &&
        !categoryFilters.includes(cp.category)
      )
        return false
      if (savedOnly && (cp.is_user_checkpoint || !bookmarks.includes(cp.id)))
        return false
      if (q) {
        const res = matchPlaceSearch(
          {
            nameEn: cp.name.en,
            nameKm: cp.name.km,
            notesEn: cp.notes?.en,
            notesKm: cp.notes?.km,
            summaryEn: cp.safety.summary?.en,
            summaryKm: cp.safety.summary?.km,
            provinceEn: provinceLabel(cp.province, "en"),
            provinceKm: provinceLabel(cp.province, "km"),
            categoryEn: categoryLabel(cp.category, "en"),
            categoryKm: categoryLabel(cp.category, "km"),
          },
          q
        )
        if (!res.matched) return false
      }
      return true
    })
  }, [
    allCheckpoints,
    mapCheckpoints,
    myOnly,
    provinceFilters,
    safetyFilters,
    categoryFilters,
    savedOnly,
    bookmarks,
    deferredSearch,
  ])

  const filteredZones = useMemo(() => {
    const list = bundle?.safety_zones ?? []
    return list.filter((z) => {
      if (provinceFilters.length > 0 && !provinceFilters.includes(z.province))
        return false
      if (safetyFilters.length > 0 && !safetyFilters.includes(z.level))
        return false
      return true
    })
  }, [bundle?.safety_zones, provinceFilters, safetyFilters])

  const visibleCheckpoints = useMemo(() => {
    const base =
      !inMapViewOnly || !mapBounds || deferredSearch.trim()
        ? filteredCheckpoints
        : filteredCheckpoints.filter((cp) => {
            const { lng, lat } = cp.location
            return (
              lng >= mapBounds.west &&
              lng <= mapBounds.east &&
              lat >= mapBounds.south &&
              lat <= mapBounds.north
            )
          })
    if (!sortByNearest || !userLocation) return base
    return [...base].sort(
      (a, b) =>
        haversineKm(userLocation, a.location) -
        haversineKm(userLocation, b.location)
    )
  }, [
    filteredCheckpoints,
    inMapViewOnly,
    mapBounds,
    deferredSearch,
    sortByNearest,
    userLocation,
  ])

  const containingHazardZones = useMemo(() => {
    if (!userLocation) return []
    return findContainingSafetyZones(
      userLocation,
      bundle?.safety_zones ?? []
    ).filter(
      (z) =>
        z.level !== "SAFETY_LEVEL_SAFE" ||
        z.review_state === "REVIEW_STATE_EXPIRED_PENDING_REVIEW"
    )
  }, [userLocation, bundle?.safety_zones])

  const visibleZones = useMemo(() => {
    if (!inMapViewOnly || !mapBounds || deferredSearch.trim())
      return filteredZones
    return filteredZones.filter((z) => {
      const { lng, lat } = z.center
      return (
        lng >= mapBounds.west &&
        lng <= mapBounds.east &&
        lat >= mapBounds.south &&
        lat <= mapBounds.north
      )
    })
  }, [filteredZones, inMapViewOnly, mapBounds, deferredSearch])

  /* eslint-disable react-hooks/set-state-in-effect -- reset list pagination whenever filters change */
  useEffect(() => {
    setCpListLimit(LIST_PAGE_STEP)
    setZoneListLimit(LIST_PAGE_STEP)
  }, [
    search,
    provinceFilters,
    safetyFilters,
    categoryFilters,
    savedOnly,
    myOnly,
    inMapViewOnly,
  ])
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!mapSearchOpen && !mapFilterOpen) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (
        mapSearchOpen &&
        mapSearchContainerRef.current &&
        !mapSearchContainerRef.current.contains(target)
      ) {
        setMapSearchOpen(false)
        if (document.activeElement === mapSearchInputRef.current) {
          mapSearchInputRef.current?.blur()
        }
      }
      if (
        mapFilterOpen &&
        mapFilterContainerRef.current &&
        !mapFilterContainerRef.current.contains(target)
      ) {
        setMapFilterOpen(false)
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown, { passive: true })
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
    }
  }, [mapSearchOpen, mapFilterOpen])

  // Keep mobile map search dropdown sized above the virtual keyboard and lock page scroll on iOS Safari
  useEffect(() => {
    if (!mapSearchOpen || typeof window === "undefined") return
    const syncViewportLayout = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0)
      }
      const vv = window.visualViewport
      const container = mapSearchContainerRef.current
      if (!vv || !container) return
      const rect = container.getBoundingClientRect()
      const available = Math.floor(vv.height + vv.offsetTop - rect.bottom - 12)
      setMapSearchMaxHeightPx(Math.max(120, Math.min(380, available)))
    }
    const timer = window.setTimeout(syncViewportLayout, 50)
    const vv = window.visualViewport
    vv?.addEventListener("resize", syncViewportLayout)
    vv?.addEventListener("scroll", syncViewportLayout)
    return () => {
      window.clearTimeout(timer)
      vv?.removeEventListener("resize", syncViewportLayout)
      vv?.removeEventListener("scroll", syncViewportLayout)
    }
  }, [mapSearchOpen])

  const activeFilterCount =
    provinceFilters.length +
    safetyFilters.length +
    categoryFilters.length +
    (savedOnly ? 1 : 0) +
    (myOnly ? 1 : 0)

  const toggleMultiFilter = (list: string[], value: string): string[] =>
    list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value]

  const mapSearchResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    const allCps = myOnly ? mapCheckpoints : allCheckpoints
    if (!q) {
      return {
        provinces: [] as typeof PROVINCES,
        checkpoints: allCps.slice(0, 6),
      }
    }
    const matchingProvinces = PROVINCES.filter(
      (p) =>
        provinceLabel(p.value, "en").toLowerCase().includes(q) ||
        provinceLabel(p.value, "km").toLowerCase().includes(q)
    ).slice(0, 3)

    const scored: Array<{ cp: Checkpoint; score: number }> = []
    for (const cp of allCps) {
      const res = matchPlaceSearch(
        {
          nameEn: cp.name.en,
          nameKm: cp.name.km,
          notesEn: cp.notes?.en,
          notesKm: cp.notes?.km,
          summaryEn: cp.safety.summary?.en,
          summaryKm: cp.safety.summary?.km,
          provinceEn: provinceLabel(cp.province, "en"),
          provinceKm: provinceLabel(cp.province, "km"),
          categoryEn: categoryLabel(cp.category, "en"),
          categoryKm: categoryLabel(cp.category, "km"),
        },
        q
      )
      if (res.matched) {
        scored.push({ cp, score: res.score })
      }
    }
    scored.sort((a, b) => a.score - b.score)
    return {
      provinces: matchingProvinces,
      checkpoints: scored.slice(0, 8).map((x) => x.cp),
    }
  }, [allCheckpoints, mapCheckpoints, myOnly, search])

  const renderedCheckpoints = useMemo(
    () => visibleCheckpoints.slice(0, cpListLimit),
    [visibleCheckpoints, cpListLimit]
  )
  const renderedZones = useMemo(
    () => visibleZones.slice(0, zoneListLimit),
    [visibleZones, zoneListLimit]
  )

  const handleSubMapPick = (pt: GeoPoint) => {
    setSubPoint(pt)
    setSubProvince(inferProvinceFromCoords(pt.lng, pt.lat))
    subLookupAbortRef.current?.abort()
    const controller = new AbortController()
    subLookupAbortRef.current = controller
    void lookupNearbyPlace(pt, controller.signal).then((info) => {
      if (!controller.signal.aborted) {
        setSubProvince(info.province)
      }
    })
  }

  const requireAccountForAction = (): boolean => {
    if (me) return true
    setAuthError(t(locale, "authRequiredSuggest"))
    setAuthMode("register")
    setAuthDialogOpen(true)
    return false
  }

  const openSuggestFromCurrentView = () => {
    if (!requireAccountForAction()) return
    setSubmitForMyCheckpointId(null)
    setSubType("SUBMISSION_TYPE_NEW_CHECKPOINT")
    setSubAccessTypes([])
    setSubFacilities([])
    setSubSignal(DEFAULT_SIGNAL_COVERAGE)
    setSubFeedback(null)
    setSubLocationPaste("")
    setSubLocationMsg(null)
    setSubLocationError(null)
    setSubResolvingLocation(false)
    setSubMapExpanded(false)
    setSocialCheckStatus({
      facebook: { state: "idle" },
      youtube: { state: "idle" },
      tiktok: { state: "idle" },
    })
    if (mainMapViewRef.current) {
      const { lng, lat, zoom } = mainMapViewRef.current
      setSubPoint({ lng, lat })
      setSubProvince(inferProvinceFromCoords(lng, lat))
      setSubMapFocus({ lng, lat, zoom: Math.max(zoom, 17) })
    } else {
      setSubMapFocus({ ...subPoint, zoom: 17 })
    }
    setSuggestOpen(true)
  }

  const handleApplySubMapsLink = async (rawOverride?: string) => {
    const raw = (rawOverride ?? subLocationPaste).trim()
    if (!raw) return
    setSubLocationError(null)
    setSubLocationMsg(null)

    const local = parseGoogleMapsDetails(raw)
    if (local.point) {
      handleSubMapPick(local.point)
      setSubMapFocus({ ...local.point, zoom: 17 })
    }
    if (local.nameEn) {
      setSubNameEn((prev) => prev.trim() || local.nameEn)
    }
    if (local.nameKm) {
      setSubNameKm((prev) => prev.trim() || local.nameKm)
    }
    if (local.inferredCategory) {
      setSubCategory(local.inferredCategory)
    }

    const isHttpUrl = /^https?:\/\//i.test(raw)
    if (!local.point && !isHttpUrl) {
      setSubLocationError(t(locale, "suggestMapsInvalid"))
      return
    }

    if (isHttpUrl) {
      setSubResolvingLocation(true)
      try {
        const res = await api.resolveMapLocation(raw)
        if (Number.isFinite(res.lat) && Number.isFinite(res.lng)) {
          const pt = { lat: res.lat, lng: res.lng }
          handleSubMapPick(pt)
          setSubMapFocus({ ...pt, zoom: 17 })
        }
        const splitFromServer = res.place_name
          ? splitBilingualPlaceName(res.place_name)
          : null
        const resolvedEn = res.name_en || splitFromServer?.nameEn || ""
        const resolvedKm = res.name_km || splitFromServer?.nameKm || ""
        if (resolvedEn) {
          setSubNameEn((prev) => prev.trim() || resolvedEn)
        }
        if (resolvedKm) {
          setSubNameKm((prev) => prev.trim() || resolvedKm)
        }
        const cat =
          inferCategoryFromPlaceText(
            `${resolvedEn} ${resolvedKm} ${res.description ?? ""}`
          ) ?? local.inferredCategory
        if (cat) {
          setSubCategory(cat)
        }
        const foundPhoto = res.image_url || res.image_urls?.[0] || ""
        if (foundPhoto) {
          setSubPhotos((prev) => {
            if (prev.includes(foundPhoto) || prev.length >= 4) return prev
            return [...prev, foundPhoto]
          })
          setSubLocationMsg(t(locale, "suggestMapsFilledWithPhoto"))
        } else {
          setSubLocationMsg(t(locale, "suggestMapsFilled"))
        }
      } catch (err) {
        if (!local.point) {
          setSubLocationError(
            err instanceof Error
              ? err.message
              : t(locale, "checkpointsAdminPasteLocationResolveFailed")
          )
        } else {
          setSubLocationMsg(t(locale, "suggestMapsFilled"))
        }
      } finally {
        setSubResolvingLocation(false)
      }
      return
    }

    setSubLocationMsg(t(locale, "suggestMapsFilled"))
  }

  const setSocialFieldValue = (platform: SocialPlatform, value: string) => {
    if (platform === "facebook") setSubFacebookUrl(value)
    else if (platform === "youtube") setSubYoutubeUrl(value)
    else setSubTiktokUrl(value)
  }

  const getSocialFieldValue = (platform: SocialPlatform): string => {
    if (platform === "facebook") return subFacebookUrl
    if (platform === "youtube") return subYoutubeUrl
    return subTiktokUrl
  }

  const runSocialReelsVerification = async (
    platform: SocialPlatform,
    rawValue: string
  ): Promise<boolean> => {
    const trimmed = rawValue.trim()
    const seq = ++socialVerifySeqRef.current[platform]
    if (!trimmed) {
      setSocialCheckStatus((prev) => ({
        ...prev,
        [platform]: { state: "idle" },
      }))
      return true
    }

    const sync = validateSocialLinkSync(platform, trimmed, locale)
    if (sync.status === "invalid") {
      setSocialFieldValue(platform, "")
      setSocialCheckStatus((prev) => ({
        ...prev,
        [platform]: { state: "error", message: sync.reason },
      }))
      setSocialPopupAlert({
        platform,
        reason: sync.reason ?? t(locale, "socialPopupHint"),
        blockedUrl: trimmed,
      })
      return false
    }

    setSocialCheckStatus((prev) => ({
      ...prev,
      [platform]: { state: "checking" },
    }))
    const result = await verifySocialLinkForReels(platform, trimmed, locale)
    if (socialVerifySeqRef.current[platform] !== seq) {
      return result.playable
    }

    if (!result.playable) {
      const reason = result.reason ?? t(locale, "socialPopupHint")
      setSocialFieldValue(platform, "")
      setSocialCheckStatus((prev) => ({
        ...prev,
        [platform]: { state: "error", message: reason },
      }))
      setSocialPopupAlert({
        platform,
        reason,
        blockedUrl: trimmed,
      })
      return false
    }

    if (result.resolvedUrl && result.resolvedUrl !== trimmed) {
      setSocialFieldValue(platform, result.resolvedUrl)
    }
    setSocialCheckStatus((prev) => ({
      ...prev,
      [platform]: { state: "ok", linkKind: result.linkKind },
    }))
    return true
  }

  const handleSocialPaste = (
    platform: SocialPlatform,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    const pasted = e.clipboardData.getData("text").trim()
    if (!pasted) return
    const sync = validateSocialLinkSync(platform, pasted, locale)
    if (sync.status === "invalid") {
      e.preventDefault()
      setSocialCheckStatus((prev) => ({
        ...prev,
        [platform]: { state: "error", message: sync.reason },
      }))
      setSocialPopupAlert({
        platform,
        reason: sync.reason ?? t(locale, "socialPopupHint"),
        blockedUrl: pasted,
      })
      return
    }
    e.preventDefault()
    setSocialFieldValue(platform, pasted)
    void runSocialReelsVerification(platform, pasted)
  }

  const handleSocialChange = (platform: SocialPlatform, nextVal: string) => {
    setSocialFieldValue(platform, nextVal)
    socialVerifySeqRef.current[platform]++
    if (!nextVal.trim()) {
      setSocialCheckStatus((prev) => ({
        ...prev,
        [platform]: { state: "idle" },
      }))
      return
    }
    setSocialCheckStatus((prev) => ({ ...prev, [platform]: { state: "idle" } }))
  }

  const validateAllSocialLinksBeforeSave = async (): Promise<boolean> => {
    const platforms: SocialPlatform[] = ["facebook", "youtube", "tiktok"]
    for (const p of platforms) {
      const val = getSocialFieldValue(p).trim()
      if (!val) continue
      const ok = await runSocialReelsVerification(p, val)
      if (!ok) return false
    }
    return true
  }

  const isPrivilegedUser =
    me?.role === "USER_ROLE_ADMIN" || me?.role === "USER_ROLE_APPROVER"

  const handleDirectPublish = async () => {
    if (!isPrivilegedUser || !subNameEn.trim()) return
    setSubFeedback(null)
    if (!(await validateAllSocialLinksBeforeSave())) return
    setDirectPublishBusy(true)
    try {
      const mergedNotes = appendTrailerSongToNotes(
        appendKeywordsToNotes(
          appendSocialLinksToNotes(
            subNotes,
            subFacebookUrl,
            subYoutubeUrl,
            subTiktokUrl
          ),
          subKeywords
        ),
        subTrailerSong
      )
      await api.createCheckpoint({
        name: { en: subNameEn.trim(), km: subNameKm.trim() },
        notes: { en: mergedNotes },
        province: subProvince,
        category: subCategory,
        location: subPoint,
        safety_level: subSafety,
        safety_summary: { en: subSummary.trim() },
        access_types: subAccessTypes,
        facilities: subFacilities,
        signal_coverage: subSignal,
        photos: subPhotos.map((url) => ({
          url,
          caption: { en: subNameEn.trim() },
        })),
        is_published: true,
      })
      await qc.invalidateQueries({ queryKey: ["map-bundle"] })
      setSubFeedback(t(locale, "publishedLiveSuccess"))
      setSubNameEn("")
      setSubNameKm("")
      setSubSummary("")
      setSubNotes("")
      setSubFacebookUrl("")
      setSubYoutubeUrl("")
      setSubTiktokUrl("")
      setSubTrailerSong("")
      setSubKeywords("")
      setSubAccessTypes([])
      setSubFacilities([])
      setSubSignal(DEFAULT_SIGNAL_COVERAGE)
      setSubPhotos([])
    } catch (err) {
      setSubFeedback(
        err instanceof Error
          ? err.message
          : t(locale, "failedToPublishCheckpoint")
      )
    } finally {
      setDirectPublishBusy(false)
    }
  }

  const handleSubmitRequest = async () => {
    if (!requireAccountForAction() || !subNameEn.trim()) return
    setSubFeedback(null)
    if (!(await validateAllSocialLinksBeforeSave())) return
    try {
      const mergedNotes = appendTrailerSongToNotes(
        appendKeywordsToNotes(
          appendSocialLinksToNotes(
            subNotes,
            subFacebookUrl,
            subYoutubeUrl,
            subTiktokUrl
          ),
          subKeywords
        ),
        subTrailerSong
      )
      const trimmedContact = subSubmitterContact.trim()
      const looksLikePhone =
        trimmedContact.length > 0 &&
        !trimmedContact.includes("@") &&
        trimmedContact.replace(/\D/g, "").length >= 6
      const personalSource = submitForMyCheckpointId
        ? ownedCheckpoints.find((uc) => uc.id === submitForMyCheckpointId)
        : null
      const existingContacts =
        subType === "SUBMISSION_TYPE_UPDATE_CHECKPOINT"
          ? (selectedCheckpoint?.emergency_contacts ?? [])
          : (personalSource?.emergency_contacts ?? [])
      const mergedContacts = [...existingContacts]
      if (subShowContactPublic && looksLikePhone) {
        const cleanDigits = trimmedContact.replace(/\D/g, "")
        const alreadyIncluded = mergedContacts.some(
          (c) => c.phone.replace(/\D/g, "") === cleanDigits
        )
        if (!alreadyIncluded) {
          const contactName = subSubmitterName.trim()
          mergedContacts.unshift({
            label: {
              en: contactName || t("en", "placeCreatorContact"),
              km: contactName || t("km", "placeCreatorContact"),
            },
            phone: trimmedContact,
            type: "EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY",
          })
        }
      }

      const created = await createSubmission.mutateAsync({
        type: subType,
        target_id:
          subType === "SUBMISSION_TYPE_UPDATE_CHECKPOINT"
            ? selectedCheckpoint?.id
            : undefined,
        province: subProvince,
        payload: {
          name: { en: subNameEn.trim(), km: subNameKm.trim() },
          category: subCategory,
          location: subPoint,
          radius_m:
            subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE"
              ? Number(subRadius) || 1500
              : undefined,
          safety_level: subSafety,
          safety_summary: { en: subSummary.trim() },
          notes: { en: mergedNotes },
          access_types: subAccessTypes,
          facilities: subFacilities,
          signal_coverage:
            subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE"
              ? undefined
              : subSignal,
          emergency_contacts:
            subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE" ||
            mergedContacts.length === 0
              ? undefined
              : mergedContacts,
          photos: subPhotos.map((url) => ({
            url,
            caption: { en: subNameEn.trim() },
          })),
        },
        submitter: {
          name: subSubmitterName.trim(),
          contact: subSubmitterContact.trim(),
          note: subSummary.trim(),
        },
      })
      if (submitForMyCheckpointId) {
        const submittedPersonalId = submitForMyCheckpointId
        setSubmitForMyCheckpointId(null)
        void setUserCheckpointSubmittedId(
          submittedPersonalId,
          created.id
        ).catch(() => {})
      }
      if (created.status === "SUBMISSION_STATUS_APPROVED") {
        await qc.refetchQueries({ queryKey: ["map-bundle"] })
        void qc.invalidateQueries({ queryKey: ["popular-feed"] })
        void qc.invalidateQueries({ queryKey: ["checkpoints"] })
        setSubFeedback(t(locale, "publishedVerifiedSuccess"))
        setSuggestOpen(false)
      } else {
        setSubFeedback(t(locale, "submittedForReviewSuccess"))
      }
      setSubNameEn("")
      setSubNameKm("")
      setSubSummary("")
      setSubNotes("")
      setSubFacebookUrl("")
      setSubYoutubeUrl("")
      setSubTiktokUrl("")
      setSubTrailerSong("")
      setSubKeywords("")
      setSubAccessTypes([])
      setSubFacilities([])
      setSubSignal(DEFAULT_SIGNAL_COVERAGE)
      setSubPhotos([])
    } catch (err) {
      setSubFeedback(
        err instanceof Error ? err.message : t(locale, "failedToSubmitRequest")
      )
    }
  }

  const editingMyCheckpoint = useMemo(
    () =>
      editingMyCheckpointId
        ? (ownedCheckpoints.find((uc) => uc.id === editingMyCheckpointId) ??
          null)
        : null,
    [editingMyCheckpointId, ownedCheckpoints]
  )

  const openMyCheckpointDialog = (
    editingId?: string | null,
    seed?: GeoPoint | null
  ) => {
    setEditingMyCheckpointId(editingId ?? null)
    const view = mainMapViewRef.current
    setMyDialogSeedPoint(
      seed ??
        (view && isPointInCambodia(view.lng, view.lat)
          ? { lng: view.lng, lat: view.lat }
          : null)
    )
    setMyDialogOpen(true)
  }

  const handleMyCheckpointSaved = (
    checkpoint: UserCheckpoint,
    warning?: string
  ) => {
    const mapped = toMapCheckpoint(checkpoint)
    setSelectedCheckpoint(mapped)
    setFocusTarget({
      lng: mapped.location.lng,
      lat: mapped.location.lat,
      zoom: SELECTED_POINT_ZOOM,
    })
    setMobileView("map")
    setPersonalNotice(
      warning ??
        (me && !isOnline
          ? t(locale, "myCheckpointSavedPending")
          : t(locale, "myCheckpointSaved"))
    )
  }

  const handleConfirmDeleteMyCheckpoint = async () => {
    const target = pendingDeleteMyCheckpoint
    if (!target) return
    setPendingDeleteMyCheckpoint(null)
    const ok = await removeUserCheckpoint(target.id)
    if (
      ok &&
      selectedCheckpoint &&
      userCheckpointIdFromMapId(selectedCheckpoint.id) === target.id
    ) {
      setSelectedCheckpoint(null)
    }
  }

  const handleSaveMapAroundCheckpoint = async (uc: UserCheckpoint) => {
    const downloadStyle = resolveDownloadableStyleId(mainMapStyle)
    const template = getDownloadableTileTemplate(downloadStyle)
    if (!template) {
      setPersonalNotice(t(locale, "offlineMapUnavailable"))
      return
    }
    const bounds = boundsForRadius(uc.location, 250)
    const zoom = clampZoomRange(14, 16)
    const area: OfflineArea = {
      id: generateOfflineAreaId(),
      label: (uc.name.en || uc.name.km || t(locale, "myCheckpoint")).slice(
        0,
        80
      ),
      styleId: downloadStyle,
      bounds,
      minZoom: zoom.minZoom,
      maxZoom: zoom.maxZoom,
      tileCount: countTiles(bounds, zoom.minZoom, zoom.maxZoom),
      urlTemplate: template,
      created_at: new Date().toISOString(),
      downloaded_tiles: 0,
    }
    const res = await startOfflineAreaDownload(area)
    if (!res.ok) {
      setPersonalNotice(
        t(
          locale,
          res.error === "too_many_tiles"
            ? "offlineMapTooManyTiles"
            : "offlineMapUnavailable"
        )
      )
      return
    }
    setPersonalNotice(t(locale, "mapAroundCheckpointSaved"))
  }

  const handleSubmitMyCheckpointForReview = async (uc: UserCheckpoint) => {
    if (!me) {
      setAuthError(t(locale, "authRequiredSuggest"))
      setAuthMode("register")
      setAuthDialogOpen(true)
      return
    }
    if (!isOnline) {
      setPersonalNotice(t(locale, "submitNeedsOnlineAccount"))
      return
    }
    setSubmittingMyCheckpoint(true)
    try {
      const photoUrls: string[] = []
      const sourcePhotos = uc.photos ?? []
      for (let i = 0; i < sourcePhotos.length; i++) {
        const photo = sourcePhotos[i]
        if (photo.url) {
          photoUrls.push(photo.url)
          continue
        }
        if (photo.data_url) {
          const file = await dataUrlToFile(
            photo.data_url,
            `${uc.client_id}-${i + 1}`
          )
          const uploaded = await api.uploadPublicMedia(file)
          photoUrls.push(uploaded.url)
        }
      }
      const { song, notesWithoutSong } = extractTrailerSongFromNotes(
        uc.notes?.en ?? ""
      )
      const extractedUcKw = extractKeywordsFromNotes(notesWithoutSong)
      setSubType("SUBMISSION_TYPE_NEW_CHECKPOINT")
      setSubProvince(uc.province)
      setSubCategory(uc.category)
      setSubSafety(uc.safety_level)
      setSubNameEn(uc.name.en)
      setSubNameKm(uc.name.km ?? "")
      setSubSummary(uc.safety_summary?.en ?? "")
      setSubNotes(extractedUcKw.notesWithoutKeywords)
      setSubKeywords(extractedUcKw.keywords)
      setSubFacebookUrl("")
      setSubYoutubeUrl("")
      setSubTiktokUrl("")
      setSubTrailerSong(song)
      setSubAccessTypes(uc.access_types ?? [])
      setSubFacilities(uc.facilities ?? [])
      setSubSignal(uc.signal_coverage ?? DEFAULT_SIGNAL_COVERAGE)
      setSubPhotos(photoUrls)
      setSubPoint(uc.location)
      setSubMapFocus({ lng: uc.location.lng, lat: uc.location.lat, zoom: 17 })
      setSubSubmitterName(me.display_name ?? "")
      setSubSubmitterContact(
        me.email.endsWith("@guest.dengler.local") ? "" : me.email
      )
      setSubShowContactPublic(true)
      setSubFeedback(null)
      setSubmitForMyCheckpointId(uc.id)
      setSelectedCheckpoint(null)
      setSuggestOpen(true)
    } catch (err) {
      setPersonalNotice(
        err instanceof Error
          ? err.message
          : t(locale, "submitNeedsOnlineAccount")
      )
    } finally {
      setSubmittingMyCheckpoint(false)
    }
  }

  return (
    <div
      className={`explorer-shell flex flex-col overflow-hidden text-foreground ${
        mobileView === "map"
          ? "bg-transparent md:bg-background"
          : "bg-background"
      }`}
    >
      {/* Top Bar: full-bleed map underneath + floating pill below safe-area on mobile (< md); docked bar on desktop */}
      <div
        role="banner"
        className="absolute top-[max(1.25rem,calc(env(safe-area-inset-top)+0.65rem))] right-[max(0.5rem,env(safe-area-inset-right))] left-[max(0.5rem,env(safe-area-inset-left))] z-30 flex shrink-0 items-center justify-between gap-1.5 rounded-full border border-border/60 bg-background/95 px-2.5 py-1.5 shadow-lg ring-1 ring-black/5 backdrop-blur-sm md:static md:inset-auto md:z-10 md:gap-2 md:rounded-none md:border-x-0 md:border-t-0 md:border-b md:border-border/70 md:bg-background md:py-2 md:pr-[max(1rem,env(safe-area-inset-right))] md:pl-[max(1rem,env(safe-area-inset-left))] md:shadow-none md:ring-0 md:backdrop-blur-none lg:gap-3 dark:ring-white/10"
      >
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="hidden size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground md:inline-flex"
            onClick={() => setSidebarOpen((v) => !v)}
            title={
              sidebarOpen ? t(locale, "hideSidebar") : t(locale, "showSidebar")
            }
            aria-label={
              sidebarOpen ? t(locale, "hideSidebar") : t(locale, "showSidebar")
            }
          >
            {sidebarOpen ? (
              <PanelLeftClose className="size-4" />
            ) : (
              <PanelLeftOpen className="size-4" />
            )}
          </Button>
          <Link
            to="/admin/approvals"
            title={t(locale, "adminPortal")}
            aria-label={t(locale, "adminPortal")}
            className="flex shrink-0 items-center gap-1.5 rounded-xl transition hover:opacity-85 active:scale-95 sm:gap-2"
          >
            <img
              src="/icons/icon-192.png"
              alt="Dengler"
              className="size-8 shrink-0 rounded-xl shadow-sm sm:size-9"
            />
            <h1 className="text-sm font-bold tracking-tight whitespace-nowrap sm:text-base">
              Dengler
            </h1>
          </Link>
          <div className="flex flex-col items-start gap-1">
            <Badge
              variant="secondary"
              className="hidden rounded-full px-2 py-0.5 text-xs font-medium text-black lg:inline"
            >
              {t(locale, "badgeRegion")}
            </Badge>
            <span className="-mt-2 ml-1 hidden text-xs text-muted-foreground lg:inline">
              · {t(locale, "appSubtitle")}
            </span>
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-1 sm:gap-1.5 lg:gap-2">
          <LanguageChanger />
          <ThemeChanger />
          {showHomeInstallButton && (
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 rounded-full bg-blue-600 px-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 sm:h-9 lg:px-3"
              onClick={handleInstallAppClick}
              title={t(locale, "installApp")}
              aria-label={t(locale, "installApp")}
            >
              <Download className="size-3.5 lg:mr-1.5" />
              <span className="hidden lg:inline">
                {t(locale, "installApp")}
              </span>
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            className="hidden h-9 shrink-0 rounded-full bg-linear-to-r from-orange-500/15 to-rose-500/15 px-3 text-xs font-semibold text-orange-600 hover:from-orange-500/25 hover:to-rose-500/25 sm:inline-flex lg:px-3.5 dark:text-orange-400"
            onClick={() => {
              setReelsInitialId(null)
              setReelsOpen(true)
            }}
            title={t(locale, "popularReels")}
          >
            <Flame className="mr-1.5 size-3.5 text-orange-500" />
            <span>{t(locale, "popularReels")}</span>
          </Button>
          <Button
            size="sm"
            className="h-8 shrink-0 rounded-full px-2.5 text-xs shadow-sm sm:h-9 lg:px-3.5"
            onClick={openSuggestFromCurrentView}
            title={t(locale, "suggestSpot")}
          >
            <MapPinPlus className="size-3.5 lg:mr-1.5" />
            <span className="hidden lg:inline">{t(locale, "suggestSpot")}</span>
          </Button>
          {/* <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 rounded-full border-violet-500/40 px-2.5 text-xs text-violet-700 shadow-sm hover:bg-violet-500/10 sm:h-9 lg:px-3.5 dark:text-violet-300"
            onClick={() => openMyCheckpointDialog(null)}
            title={t(locale, "addMyCheckpoint")}
          >
            <MapPinPlus className="size-3.5 lg:mr-1.5" />
            <span className="hidden lg:inline">
              {t(locale, "addMyCheckpoint")}
            </span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 rounded-full px-2.5 text-xs shadow-sm sm:h-9 lg:px-3.5"
            onClick={() => setOfflineDialogOpen(true)}
            title={t(locale, "saveOfflineMap")}
          >
            <Download className="size-3.5 lg:mr-1.5" />
            <span className="hidden lg:inline">
              {t(locale, "saveOfflineMap")}
            </span>
          </Button> */}
          {me ? (
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1.5 rounded-full pr-2.5 pl-1.5 sm:h-9"
              disabled={authBusy}
              onClick={() => {
                setAuthError(null)
                setProfileDialogOpen(true)
              }}
            >
              {me.avatar_url ? (
                <img
                  src={me.avatar_url}
                  alt={me.display_name}
                  className="size-5 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                  {(me.display_name || "U").slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="max-w-19.5 truncate text-xs sm:max-w-27.5 sm:text-sm">
                {me.display_name}
              </span>
              {me.email.endsWith("@guest.dengler.local") && (
                <Badge
                  variant="secondary"
                  className="hidden h-4 px-1.5 text-[10px] xl:inline-flex"
                >
                  {t(locale, "guest")}
                </Badge>
              )}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 rounded-full px-2.5 text-xs sm:h-9 lg:px-3"
              disabled={authBusy}
              title={t(locale, "account")}
              onClick={() => {
                setAuthError(null)
                setAuthMode("register")
                setAuthDialogOpen(true)
              }}
            >
              <UserPlus className="size-3.5 lg:mr-1.5" />
              <span className="hidden lg:inline">{t(locale, "account")}</span>
            </Button>
          )}
        </div>
      </div>

      {/* iOS Safari Add-to-Home-Screen Hint Banner */}
      {installHintVisible && !isInstalled && (
        <div className="absolute top-[calc(env(safe-area-inset-top)+4.5rem)] right-[max(0.75rem,env(safe-area-inset-right))] left-[max(0.75rem,env(safe-area-inset-left))] z-30 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-blue-500/30 bg-background/95 px-3 py-2 text-xs text-blue-900 shadow-lg backdrop-blur-md md:static md:inset-auto md:rounded-none md:border-x-0 md:border-t-0 md:border-blue-500/20 md:bg-blue-600/10 md:px-4 md:shadow-none dark:text-blue-100">
          <div className="flex items-center gap-2">
            <Download className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>{t(locale, "installAppIosHint")}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 shrink-0 rounded-full"
            onClick={() => setInstallHintVisible(false)}
            aria-label={t(locale, "closeInstallHint")}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}

      {/* Main Split View */}
      <div
        className={`relative grid min-h-0 flex-1 grid-cols-1 ${
          sidebarOpen
            ? "md:grid-cols-[calc(290px+env(safe-area-inset-left))_1fr] lg:grid-cols-[calc(360px+env(safe-area-inset-left))_1fr]"
            : "md:grid-cols-1"
        }`}
      >
        {/* Left Sidebar */}
        <aside
          className={`explorer-sidebar ${mobileView === "list" ? "flex" : "hidden"} ${
            sidebarOpen ? "md:flex" : "md:hidden"
          } min-h-0 flex-col border-r border-border/70 bg-background pt-[calc(env(safe-area-inset-top)+4.5rem)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:pt-0 md:pr-0`}
        >
          <div className="space-y-2.5 border-b border-border/60 p-3.5">
            {authError && (
              <Alert variant="destructive" className="rounded-2xl py-2.5">
                <AlertDescription className="text-xs">
                  {authError}
                </AlertDescription>
              </Alert>
            )}
            {(!isOnline || bundle?.is_offline_cache) && !bundle?.is_demo && (
              <Alert className="rounded-2xl border-amber-500/40 bg-amber-500/10 py-2.5 text-amber-900 dark:text-amber-200">
                <CloudOff className="size-4 text-amber-600 dark:text-amber-400" />
                <AlertDescription className="text-xs">
                  <span className="block">
                    {t(locale, "offlineUsingSavedMap")} ·{" "}
                    {formatRelativeSyncTime(bundle?.synced_at, locale)}
                  </span>
                  {(userCheckpoints.length > 0 ||
                    savedOfflineAreasCount > 0) && (
                    <span className="mt-0.5 block text-[11px]">
                      {userCheckpoints.length > 0
                        ? `${userCheckpoints.length} ${t(locale, "offlineMyCheckpointsSaved")}`
                        : ""}
                      {userCheckpoints.length > 0 && savedOfflineAreasCount > 0
                        ? " · "
                        : ""}
                      {savedOfflineAreasCount > 0
                        ? `${savedOfflineAreasCount} ${t(locale, "offlineMapAreasSaved")}`
                        : ""}
                    </span>
                  )}
                </AlertDescription>
              </Alert>
            )}
            {containingHazardZones.length > 0 && (
              <Alert variant="destructive" className="rounded-2xl py-2.5">
                <AlertTriangle className="size-4" />
                <AlertDescription className="text-xs">
                  <span className="font-semibold">
                    {t(locale, "zoneProximityAlert")}:
                  </span>{" "}
                  {localize(containingHazardZones[0].name, locale)}
                </AlertDescription>
              </Alert>
            )}
            {bundle?.is_demo && (
              <Alert className="rounded-2xl py-2.5">
                <Sparkles className="size-4" />
                <AlertDescription className="text-xs">
                  {t(locale, "demoBanner")}
                </AlertDescription>
              </Alert>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(locale, "searchPlaceholder")}
                className="h-9 rounded-full bg-muted/50 pr-8 pl-9 text-base shadow-none focus-visible:bg-background md:text-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t(locale, "clearSearch")}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 rounded-full border-violet-500/40 px-2 text-xs text-violet-700 hover:bg-violet-500/10 dark:text-violet-300"
                onClick={() => openMyCheckpointDialog(null)}
              >
                <MapPinPlus className="mr-1.5 size-3.5" />
                <span className="truncate">{t(locale, "addMyCheckpoint")}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 rounded-full px-2 text-xs"
                onClick={() => setOfflineDialogOpen(true)}
              >
                <Download className="mr-1.5 size-3.5" />
                <span className="truncate">{t(locale, "saveOfflineMap")}</span>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Select
                multiple
                value={provinceFilters}
                onValueChange={(vals) => {
                  const hadAll =
                    !provinceFilters.includes("ALL") && vals.includes("ALL")
                  if (hadAll) {
                    setProvinceFilters([])
                    setFocusTarget({ lng: 104.9, lat: 12.1, zoom: 6.4 })
                    return
                  }
                  const cleaned = vals.filter((x) => x !== "ALL")
                  setProvinceFilters(cleaned)
                  if (cleaned.length === 1 && provinceFilters.length === 0) {
                    const center = getProvinceCenter(cleaned[0] as Province)
                    if (center) setFocusTarget(center)
                  }
                }}
              >
                <SelectTrigger className="h-8.5 w-full text-xs">
                  <SelectValue>
                    {provinceFilters.length === 0
                      ? t(locale, "allProvinces")
                      : provinceFilters.length === 1
                        ? (() => {
                            const found = PROVINCES.find(
                              (p) => p.value === provinceFilters[0]
                            )
                            return found
                              ? provinceLabel(found.value, locale)
                              : provinceFilters[0]
                          })()
                        : t(locale, "provincesCount", {
                            n: provinceFilters.length,
                          })}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    {t(locale, "allProvinces")}
                  </SelectItem>
                  {PROVINCES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {provinceLabel(p.value, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                multiple
                value={safetyFilters}
                onValueChange={(vals) => {
                  if (!safetyFilters.includes("ALL") && vals.includes("ALL")) {
                    setSafetyFilters([])
                    return
                  }
                  setSafetyFilters(vals.filter((x) => x !== "ALL"))
                }}
              >
                <SelectTrigger className="h-8.5 w-full text-xs">
                  <SelectValue>
                    {safetyFilters.length === 0
                      ? t(locale, "allSafety")
                      : safetyFilters.length === 1
                        ? safetyFilters[0] === "SAFETY_LEVEL_SAFE"
                          ? t(locale, "safe")
                          : safetyFilters[0] === "SAFETY_LEVEL_CAUTION"
                            ? t(locale, "caution")
                            : t(locale, "restricted")
                        : t(locale, "safetyLevelsCount", {
                            n: safetyFilters.length,
                          })}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t(locale, "allSafety")}</SelectItem>
                  <SelectItem value="SAFETY_LEVEL_SAFE">
                    {t(locale, "safe")}
                  </SelectItem>
                  <SelectItem value="SAFETY_LEVEL_CAUTION">
                    {t(locale, "caution")}
                  </SelectItem>
                  <SelectItem value="SAFETY_LEVEL_RESTRICTED">
                    {t(locale, "restricted")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Select
              multiple
              value={categoryFilters}
              onValueChange={(vals) => {
                if (!categoryFilters.includes("ALL") && vals.includes("ALL")) {
                  setCategoryFilters([])
                  return
                }
                setCategoryFilters(vals.filter((x) => x !== "ALL"))
              }}
            >
              <SelectTrigger className="h-8.5 w-full text-xs">
                <SelectValue>
                  {categoryFilters.length === 0 ? (
                    t(locale, "allCategories")
                  ) : categoryFilters.length === 1 ? (
                    <span className="inline-flex items-center gap-2">
                      <CategoryPinIcon
                        category={categoryFilters[0]}
                        size={16}
                      />
                      {(() => {
                        const found = CATEGORIES.find(
                          (c) => c.value === categoryFilters[0]
                        )
                        return found
                          ? categoryLabel(found.value, locale)
                          : categoryFilters[0]
                      })()}
                    </span>
                  ) : (
                    <span>
                      {t(locale, "categoriesCount", {
                        n: categoryFilters.length,
                      })}
                    </span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  {t(locale, "allCategories")}
                </SelectItem>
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

            <HorizontalScroll
              className="min-w-0"
              contentClassName="justify-between gap-1.5"
            >
              <span className="shrink-0 self-center text-xs whitespace-nowrap text-muted-foreground">
                {isLoading
                  ? t(locale, "loading")
                  : `${visibleCheckpoints.length} ${t(locale, "checkpoints")} · ${visibleZones.length} ${t(locale, "zones")}`}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  size="sm"
                  variant={sortByNearest ? "secondary" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  disabled={locatingUser}
                  onClick={handleToggleNearestSort}
                  title={t(locale, "nearestSort")}
                >
                  <Crosshair className="mr-1 size-3" />
                  {locatingUser
                    ? t(locale, "nearestSorting")
                    : t(locale, "nearestSort")}
                </Button>
                <Button
                  size="sm"
                  variant={inMapViewOnly ? "secondary" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() => setInMapViewOnly((v) => !v)}
                  title={t(locale, "filterByMapViewTitle")}
                >
                  {inMapViewOnly ? t(locale, "inView") : t(locale, "allAreas")}
                </Button>
                <Button
                  size="sm"
                  variant={savedOnly ? "default" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() => setSavedOnly((s) => !s)}
                >
                  <Bookmark
                    className={`mr-1 size-3 ${savedOnly ? "fill-current" : ""}`}
                  />
                  {t(locale, "saved")} ({bookmarks.length})
                </Button>
                <Button
                  size="sm"
                  variant={myOnly ? "default" : "outline"}
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() => setMyOnly((v) => !v)}
                  title={t(locale, "myCheckpointsOnly")}
                >
                  <Users className="mr-1 size-3" />
                  {t(locale, "myCheckpoints")} ({userCheckpoints.length})
                </Button>
              </div>
            </HorizontalScroll>
          </div>

          <Tabs
            defaultValue="checkpoints"
            className="explorer-sidebar-tabs flex min-h-0 flex-1 flex-col"
          >
            <div className="shrink-0 border-b border-border/60 bg-background/95 px-3.5 pt-2.5 pb-2.5">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="checkpoints" className="text-xs sm:text-sm">
                  {t(locale, "checkpoints")} (
                  {visibleCheckpoints.length.toLocaleString()})
                </TabsTrigger>
                <TabsTrigger value="zones" className="text-xs sm:text-sm">
                  {t(locale, "safetyZones")} (
                  {visibleZones.length.toLocaleString()})
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent
              value="checkpoints"
              className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-4"
            >
              {trendingShelfItems.length > 0 && (
                <div className="mb-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Flame className="size-3.5 text-orange-500" />
                      {t(locale, "trendingNow")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReelsInitialId(null)
                        setReelsOpen(true)
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {t(locale, "popularReels")} →
                    </button>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {trendingShelfItems.map(({ checkpoint: itemCp, stats }) => {
                      const rawUrl = itemCp.photos?.[0]?.url
                      const thumbUrl = rawUrl
                        ? rawUrl.startsWith("http") ||
                          rawUrl.startsWith("data:")
                          ? rawUrl
                          : `${API_BASE}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`
                        : null
                      return (
                        <button
                          key={itemCp.id}
                          type="button"
                          onClick={() => {
                            setReelsInitialId(itemCp.id)
                            setReelsOpen(true)
                          }}
                          className="group relative h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-zinc-900 text-left shadow-sm transition hover:scale-[1.02]"
                        >
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={localize(itemCp.name, locale)}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-blue-600/80 to-indigo-800/90">
                              <Compass className="size-6 text-white/80" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/20 to-transparent" />
                          <div className="absolute inset-x-2 bottom-2 space-y-0.5">
                            <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                              {localize(itemCp.name, locale)}
                            </p>
                            <p className="text-[10px] text-white/75">
                              {stats.view_count} {t(locale, "views")}
                            </p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {renderedCheckpoints.map((cp) => (
                <CheckpointCard
                  key={cp.id}
                  checkpoint={cp}
                  locale={locale}
                  distanceKm={
                    userLocation
                      ? haversineKm(userLocation, cp.location)
                      : undefined
                  }
                  isBookmarked={
                    !cp.is_user_checkpoint && bookmarks.includes(cp.id)
                  }
                  isSelected={activeCheckpoint?.id === cp.id}
                  onAction={(action) => {
                    if (action === "toggle_bookmark") {
                      toggleBookmark(cp.id)
                    } else {
                      setSelectedCheckpoint(cp)
                      setFocusTarget({
                        lng: cp.location.lng,
                        lat: cp.location.lat,
                        zoom: SELECTED_POINT_ZOOM,
                      })
                      setMobileView("map")
                    }
                  }}
                />
              ))}
              {visibleCheckpoints.length > renderedCheckpoints.length && (
                <div className="flex flex-col items-center gap-1.5 pt-2 pb-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full rounded-full text-xs"
                    onClick={() =>
                      setCpListLimit((prev) => prev + LIST_PAGE_STEP)
                    }
                  >
                    {t(locale, "loadMoreItems", {
                      n: Math.min(
                        LIST_PAGE_STEP,
                        visibleCheckpoints.length - renderedCheckpoints.length
                      ),
                      shown: renderedCheckpoints.length.toLocaleString(),
                      total: visibleCheckpoints.length.toLocaleString(),
                    })}
                  </Button>
                </div>
              )}
              {visibleCheckpoints.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {inMapViewOnly
                    ? t(locale, "noCheckpointsInView")
                    : t(locale, "noCheckpoints")}
                </p>
              )}
            </TabsContent>

            <TabsContent
              value="zones"
              className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-4"
            >
              {renderedZones.map((zone) => (
                <SafetyZoneAlert
                  key={zone.id}
                  zone={zone}
                  locale={locale}
                  onAction={() => {
                    setFocusTarget({
                      lng: zone.center.lng,
                      lat: zone.center.lat,
                      zoom: 10,
                    })
                    setMobileView("map")
                  }}
                />
              ))}
              {visibleZones.length > renderedZones.length && (
                <div className="flex flex-col items-center gap-1.5 pt-2 pb-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full rounded-full text-xs"
                    onClick={() =>
                      setZoneListLimit((prev) => prev + LIST_PAGE_STEP)
                    }
                  >
                    {t(locale, "loadMoreItems", {
                      n: Math.min(
                        LIST_PAGE_STEP,
                        visibleZones.length - renderedZones.length
                      ),
                      shown: renderedZones.length.toLocaleString(),
                      total: visibleZones.length.toLocaleString(),
                    })}
                  </Button>
                </div>
              )}
              {visibleZones.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {inMapViewOnly
                    ? t(locale, "noZonesInView")
                    : t(locale, "noZones")}
                </p>
              )}
            </TabsContent>
          </Tabs>
        </aside>

        {/* Interactive MapLibre Map */}
        <main
          className={`explorer-map-pane ${!sidebarOpen ? "explorer-map-full-left" : ""}${
            mobileView === "map" ? "relative" : "hidden"
          } h-full min-h-0 md:relative md:block`}
        >
          {gpsNotice && (
            <div className="pointer-events-auto absolute top-14 left-1/2 z-30 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-500/40 bg-background/95 px-3 py-2 text-xs text-foreground shadow-lg backdrop-blur-md">
              <AlertTriangle className="size-4 shrink-0 text-amber-500" />
              <span className="min-w-0 flex-1 leading-snug">{gpsNotice}</span>
              <button
                type="button"
                onClick={() => setGpsNotice(null)}
                className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={t(locale, "uiClose")}
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          <CambodiaMap
            defaultStyle="bright"
            locale={locale}
            onContextAddCheckpoint={(pt) => {
              handleSubMapPick(pt)
              setSubMapFocus({ ...pt, zoom: 16 })
              setSuggestOpen(true)
            }}
            onContextAddMyCheckpoint={(pt) => openMyCheckpointDialog(null, pt)}
            onUserLocationChange={(fix) => {
              setGpsNotice(null)
              setUserLocation({ lat: fix.lat, lng: fix.lng })
            }}
            onGeolocateError={(code) => {
              setGpsNotice(t(locale, getGpsErrorKey(code)))
            }}
            checkpoints={filteredCheckpoints}
            safetyZones={filteredZones}
            routePath={activeRoute?.path}
            routeOrigin={activeRoute?.origin}
            navActive={navActive}
            navVehicle={navVehicle}
            navBearing={navBearing}
            navigationCamera={navigationCamera}
            selectedCheckpoint={
              activeCheckpoint && !navActive ? activeCheckpoint : null
            }
            focusTarget={focusTarget}
            bottomSheetOpen={Boolean(activeCheckpoint && !navActive)}
            bottomSheetDetent={detailSheetDetent}
            topToolbarSlot={
              !navActive ? (
                <div className="flex w-full items-center gap-1.5 sm:w-auto">
                  <div
                    ref={mapFilterContainerRef}
                    className="relative shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMapFilterOpen((o) => !o)
                        setMapSearchOpen(false)
                      }}
                      className={`inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-2xl px-2.5 text-[11px] font-medium shadow-md ring-1 backdrop-blur-md transition sm:h-8 sm:px-3 sm:text-xs ${
                        activeFilterCount > 0 || mapFilterOpen
                          ? "bg-primary text-primary-foreground ring-primary"
                          : "bg-card/90 text-foreground ring-border hover:bg-card"
                      }`}
                      title={t(locale, "filterPlaces")}
                      aria-expanded={mapFilterOpen}
                    >
                      <SlidersHorizontal className="size-3.5 shrink-0" />
                      <span>{t(locale, "filter")}</span>
                      {activeFilterCount > 0 && (
                        <span
                          className={`inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-4 font-bold ${
                            activeFilterCount > 0 || mapFilterOpen
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-primary text-primary-foreground"
                          }`}
                        >
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    {mapFilterOpen && (
                      <div className="absolute top-full left-0 mt-1.5 max-h-[65dvh] w-[min(320px,calc(100vw-4rem))] space-y-3 overflow-y-auto rounded-2xl border border-border/70 bg-background p-3 shadow-xl ring-1 ring-black/5 dark:ring-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {t(locale, "mapFilters")}
                          </span>
                          {activeFilterCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setProvinceFilters([])
                                setSafetyFilters([])
                                setCategoryFilters([])
                                setSavedOnly(false)
                                setMyOnly(false)
                                setFocusTarget({
                                  lng: 104.9,
                                  lat: 12.1,
                                  zoom: 6.4,
                                })
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                            >
                              <RotateCcw className="size-3" />
                              {t(locale, "reset")}
                            </button>
                          )}
                        </div>

                        {/* Safety Status (multi-select) */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                            {t(locale, "allSafety")}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSafetyFilters([])}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                                safetyFilters.length === 0
                                  ? "border-primary bg-primary/10 font-semibold text-primary"
                                  : "border-border/70 bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              <span className="size-2 shrink-0 rounded-full bg-slate-400" />
                              <span className="truncate">
                                {t(locale, "allSafety")}
                              </span>
                            </button>
                            {(
                              [
                                {
                                  value: "SAFETY_LEVEL_SAFE",
                                  label: t(locale, "safe"),
                                  dot: "bg-emerald-500",
                                },
                                {
                                  value: "SAFETY_LEVEL_CAUTION",
                                  label: t(locale, "caution"),
                                  dot: "bg-amber-500",
                                },
                                {
                                  value: "SAFETY_LEVEL_RESTRICTED",
                                  label: t(locale, "restricted"),
                                  dot: "bg-red-500",
                                },
                              ] as const
                            ).map((opt) => {
                              const selected = safetyFilters.includes(opt.value)
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() =>
                                    setSafetyFilters((prev) =>
                                      toggleMultiFilter(prev, opt.value)
                                    )
                                  }
                                  className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                                    selected
                                      ? "border-primary bg-primary/10 font-semibold text-primary"
                                      : "border-border/70 bg-card text-foreground hover:bg-muted"
                                  }`}
                                >
                                  <span
                                    className={`size-2 shrink-0 rounded-full ${opt.dot}`}
                                  />
                                  <span className="truncate">{opt.label}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* Province (multi-select) */}
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                            <Compass className="size-3" />
                            <span>
                              {t(locale, "allProvinces")}
                              {provinceFilters.length > 0
                                ? ` (${provinceFilters.length})`
                                : ""}
                            </span>
                          </div>
                          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pr-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setProvinceFilters([])
                                setFocusTarget({
                                  lng: 104.9,
                                  lat: 12.1,
                                  zoom: 6.4,
                                })
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition ${
                                provinceFilters.length === 0
                                  ? "border-primary bg-primary/10 font-semibold text-primary"
                                  : "border-border/70 bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              {t(locale, "allProvinces")}
                            </button>
                            {PROVINCES.map((p) => {
                              const selected = provinceFilters.includes(p.value)
                              return (
                                <button
                                  key={p.value}
                                  type="button"
                                  onClick={() => {
                                    const adding = !selected
                                    const next = toggleMultiFilter(
                                      provinceFilters,
                                      p.value
                                    )
                                    setProvinceFilters(next)
                                    if (adding) {
                                      const center = getProvinceCenter(
                                        p.value as Province
                                      )
                                      if (center) setFocusTarget(center)
                                    } else if (next.length === 0) {
                                      setFocusTarget({
                                        lng: 104.9,
                                        lat: 12.1,
                                        zoom: 6.4,
                                      })
                                    }
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition ${
                                    selected
                                      ? "border-primary bg-primary/10 font-semibold text-primary"
                                      : "border-border/70 bg-card text-foreground hover:bg-muted"
                                  }`}
                                >
                                  <span>{provinceLabel(p.value, locale)}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* Category with icons (multi-select) */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                            {t(locale, "allCategories")}
                            {categoryFilters.length > 0
                              ? ` (${categoryFilters.length})`
                              : ""}
                          </div>
                          <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto pr-0.5">
                            <button
                              type="button"
                              onClick={() => setCategoryFilters([])}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition ${
                                categoryFilters.length === 0
                                  ? "border-primary bg-primary/10 font-semibold text-primary"
                                  : "border-border/70 bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              {t(locale, "allCategories")}
                            </button>
                            {CATEGORIES.map((c) => {
                              const selected = categoryFilters.includes(c.value)
                              return (
                                <button
                                  key={c.value}
                                  type="button"
                                  onClick={() =>
                                    setCategoryFilters((prev) =>
                                      toggleMultiFilter(prev, c.value)
                                    )
                                  }
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition ${
                                    selected
                                      ? "border-primary bg-primary/10 font-semibold text-primary"
                                      : "border-border/70 bg-card text-foreground hover:bg-muted"
                                  }`}
                                >
                                  <CategoryPinIcon
                                    category={c.value}
                                    size={14}
                                  />
                                  <span>{categoryLabel(c.value, locale)}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* Saved & personal toggles */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSavedOnly((v) => !v)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                                savedOnly
                                  ? "border-primary bg-primary/10 font-semibold text-primary"
                                  : "border-border/70 bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              <Bookmark
                                className={`size-3 ${savedOnly ? "fill-current" : ""}`}
                              />
                              {t(locale, "saved")} ({bookmarks.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setMyOnly((v) => !v)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                                myOnly
                                  ? "border-violet-500 bg-violet-500/10 font-semibold text-violet-700 dark:text-violet-300"
                                  : "border-border/70 bg-card text-foreground hover:bg-muted"
                              }`}
                            >
                              <Users className="size-3" />
                              {t(locale, "myCheckpoints")} (
                              {userCheckpoints.length})
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setMapFilterOpen(false)}
                            className="cursor-pointer rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground"
                          >
                            {t(locale, "done")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    ref={mapSearchContainerRef}
                    className="relative min-w-0 flex-1 sm:w-64 sm:flex-initial"
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const firstCp = mapSearchResults.checkpoints[0]
                        if (firstCp) {
                          setSelectedCheckpoint(firstCp)
                          setFocusTarget({
                            lng: firstCp.location.lng,
                            lat: firstCp.location.lat,
                            zoom: SELECTED_POINT_ZOOM,
                          })
                          setMobileView("map")
                          setMapSearchOpen(false)
                          mapSearchInputRef.current?.blur()
                          return
                        }
                        const firstProv = mapSearchResults.provinces[0]
                        if (firstProv) {
                          const center = getProvinceCenter(firstProv.value)
                          if (center) setFocusTarget(center)
                          setSearch("")
                          setMapSearchOpen(false)
                          mapSearchInputRef.current?.blur()
                          return
                        }
                        mapSearchInputRef.current?.blur()
                      }}
                      className="flex h-7.5 items-center gap-1.5 rounded-2xl bg-card/90 px-2.5 shadow-md ring-1 ring-border backdrop-blur-md transition focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/50 sm:h-8"
                    >
                      <Search className="size-3.5 shrink-0 text-muted-foreground" />
                      <input
                        ref={mapSearchInputRef}
                        type="search"
                        inputMode="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={search}
                        onClick={() => {
                          setMapSearchOpen(true)
                          setMapFilterOpen(false)
                        }}
                        onFocus={() => {
                          setMapSearchOpen(true)
                          setMapFilterOpen(false)
                        }}
                        onChange={(e) => {
                          setSearch(e.target.value)
                          setMapSearchOpen(true)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setMapSearchOpen(false)
                            mapSearchInputRef.current?.blur()
                          }
                        }}
                        placeholder={t(locale, "searchPlacesPlaceholder")}
                        aria-label={t(locale, "searchPlacesOnMap")}
                        className="min-w-0 flex-1 bg-transparent text-base leading-none text-foreground outline-none placeholder:text-muted-foreground sm:text-xs [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                      />
                      {search && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSearch("")
                            setMapSearchOpen(true)
                            mapSearchInputRef.current?.focus()
                          }}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                          title={t(locale, "clearSearch")}
                          aria-label={t(locale, "clearSearch")}
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </form>

                    {mapSearchOpen && (
                      <div
                        onTouchStart={(e) => e.stopPropagation()}
                        style={{
                          maxHeight: mapSearchMaxHeightPx
                            ? `${mapSearchMaxHeightPx}px`
                            : "52dvh",
                          WebkitOverflowScrolling: "touch",
                        }}
                        className="absolute top-full right-0 left-auto mt-1.5 w-[min(320px,calc(100vw-4rem))] touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-border/70 bg-background p-1.5 shadow-xl ring-1 ring-black/5 sm:right-auto sm:left-0 dark:ring-white/10"
                      >
                        {mapSearchResults.provinces.map((prov) => (
                          <button
                            key={prov.value}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const center = getProvinceCenter(prov.value)
                              if (center) setFocusTarget(center)
                              setSearch("")
                              setMapSearchOpen(false)
                              mapSearchInputRef.current?.blur()
                            }}
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted"
                          >
                            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                              <Compass className="size-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-foreground">
                                {provinceLabel(prov.value, locale)}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {t(locale, "provinceRegion")}
                              </div>
                            </div>
                          </button>
                        ))}

                        {mapSearchResults.checkpoints.map((cp) => {
                          const pLabel = provinceLabel(cp.province, locale)
                          const cLabel = categoryLabel(cp.category, locale)
                          const dotClass =
                            cp.safety.status === "SAFETY_LEVEL_RESTRICTED"
                              ? "bg-red-500"
                              : cp.safety.status === "SAFETY_LEVEL_CAUTION"
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                          return (
                            <button
                              key={cp.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setSelectedCheckpoint(cp)
                                setFocusTarget({
                                  lng: cp.location.lng,
                                  lat: cp.location.lat,
                                  zoom: SELECTED_POINT_ZOOM,
                                })
                                setMobileView("map")
                                setMapSearchOpen(false)
                                mapSearchInputRef.current?.blur()
                              }}
                              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted"
                            >
                              <div className="shrink-0">
                                <CategoryPinIcon
                                  category={cp.category}
                                  size={22}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-foreground">
                                  {localize(cp.name, locale)}
                                </div>
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {pLabel} · {cLabel}
                                </div>
                              </div>
                              <span
                                className={`size-2 shrink-0 rounded-full ${dotClass}`}
                              />
                            </button>
                          )
                        })}

                        {mapSearchResults.provinces.length === 0 &&
                          mapSearchResults.checkpoints.length === 0 && (
                            <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                              {t(locale, "noCheckpoints")}
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openMyCheckpointDialog(null)}
                    className="inline-flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-card/90 text-violet-600 shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card sm:size-8 dark:text-violet-300"
                    title={t(locale, "addMyCheckpoint")}
                    aria-label={t(locale, "addMyCheckpoint")}
                  >
                    <MapPinPlus className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfflineDialogOpen(true)}
                    className="inline-flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-card/90 text-foreground shadow-md ring-1 ring-border backdrop-blur-md transition hover:bg-card sm:size-8"
                    title={t(locale, "saveOfflineMap")}
                    aria-label={t(locale, "saveOfflineMap")}
                  >
                    <Download className="size-4" />
                  </button>
                </div>
              ) : null
            }
            onStyleChange={setMainMapStyle}
            onViewChange={(v) => {
              mainMapViewRef.current = v
              setMapBounds(v.bounds)
            }}
            onSelectCheckpoint={(cp) => {
              setSelectedCheckpoint(cp)
              setFocusTarget({
                lng: cp.location.lng,
                lat: cp.location.lat,
                zoom: SELECTED_POINT_ZOOM,
              })
            }}
          />

          {/* In-App Route Preview Pill (with Travel Mode, SVG Vehicle & Start button) */}
          {(routeBusy || (activeRoute && !navActive)) && (
            <div
              className={`absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-20 flex flex-col gap-2 rounded-2xl border border-border/70 bg-background/95 px-3 py-2.5 text-xs shadow-xl backdrop-blur-md sm:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] sm:left-[max(1rem,env(safe-area-inset-left))] ${
                sidebarOpen
                  ? "md:left-4"
                  : "md:left-[max(1rem,env(safe-area-inset-left))]"
              } ${
                activeCheckpoint
                  ? "max-w-[calc(100%-1.5rem)] sm:max-w-[calc(100%-27rem)]"
                  : "max-w-[calc(100%-1.5rem)]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Navigation className="size-4 shrink-0 text-blue-600" />
                {routeBusy ? (
                  <span className="font-medium">
                    {t(locale, "dirCalculatingRoute")}
                  </span>
                ) : activeRoute ? (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-semibold">
                      <span className="max-w-32.5 truncate sm:max-w-50">
                        {activeRoute.destinationName}
                      </span>
                      <span className="shrink-0 text-blue-600">
                        {t(locale, "routeDistanceDuration", {
                          km: activeRoute.distanceKm.toFixed(1),
                          min: activeRoute.durationMin,
                        })}
                      </span>
                    </div>
                    {activeRoute.notice && (
                      <p className="truncate text-[10px] text-muted-foreground">
                        {activeRoute.notice}
                      </p>
                    )}
                  </div>
                ) : null}
                {activeRoute && (
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 rounded-full bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      onClick={startLiveNavigation}
                    >
                      <Play className="mr-1 size-3 fill-current" />
                      {t(locale, "navStart")}
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="size-7 shrink-0 rounded-full"
                      title={t(locale, "dirClearRoute")}
                      onClick={() => stopLiveNavigation(true)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              {activeRoute && (
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/50 pt-1.5">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        {
                          mode: "driving",
                          vehicle: "car",
                          icon: Car,
                          label: t(locale, "modeCar"),
                        },
                        {
                          mode: "cycling",
                          vehicle: "moto",
                          icon: Bike,
                          label: t(locale, "modeMoto"),
                        },
                        {
                          mode: "foot",
                          vehicle: "walk",
                          icon: Footprints,
                          label: t(locale, "modeWalk"),
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon
                      const active = navMode === opt.mode
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => {
                            setNavMode(opt.mode)
                            setNavVehicle(opt.vehicle)
                            if (routeCheckpointRef.current) {
                              void runDirections(
                                "web",
                                routeCheckpointRef.current,
                                opt.mode
                              )
                            }
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Icon className="size-3" />
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setNavVehicle((v) =>
                        v === "car"
                          ? "moto"
                          : v === "moto"
                            ? "walk"
                            : v === "walk"
                              ? "arrow"
                              : "car"
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground"
                    title={t(locale, "changeVehicle")}
                  >
                    {navVehicle === "car" ? (
                      <Car className="size-3 text-blue-600" />
                    ) : navVehicle === "moto" ? (
                      <Bike className="size-3 text-emerald-600" />
                    ) : navVehicle === "walk" ? (
                      <Footprints className="size-3 text-blue-600" />
                    ) : (
                      <Navigation className="size-3 text-blue-600" />
                    )}
                    <span>
                      {navVehicle === "car"
                        ? t(locale, "modeCar")
                        : navVehicle === "moto"
                          ? t(locale, "modeMoto")
                          : navVehicle === "walk"
                            ? t(locale, "modeWalk")
                            : t(locale, "vehicleArrow")}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Car-GPS Live Navigation HUD */}
          {activeRoute &&
            navActive &&
            (() => {
              const step =
                activeRoute.steps[
                  Math.min(
                    currentStepIdx,
                    Math.max(0, activeRoute.steps.length - 1)
                  )
                ]
              const mod = step?.modifier ?? ""
              const TurnIcon = navArrived
                ? Flag
                : mod.includes("left")
                  ? CornerUpLeft
                  : mod.includes("right")
                    ? CornerUpRight
                    : ArrowUp
              const stepText = navArrived
                ? t(locale, "navArrived")
                : step
                  ? locale === "km"
                    ? step.instructionKm
                    : step.instructionEn
                  : activeRoute.destinationName
              const stepDistText =
                !navArrived && step && step.distanceM > 0
                  ? step.distanceM >= 1000
                    ? `${(step.distanceM / 1000).toFixed(1)} km`
                    : `${step.distanceM} m`
                  : null

              return (
                <>
                  <div className="absolute top-[calc(env(safe-area-inset-top)+7.5rem)] right-3 left-13 z-20 mx-auto flex max-w-md items-center gap-3 rounded-3xl border border-emerald-500/40 bg-emerald-700/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur-md sm:left-14 md:top-13">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-white/15 sm:size-10">
                      <TurnIcon className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {stepDistText && (
                        <p className="text-xs font-semibold text-emerald-100">
                          {stepDistText}
                        </p>
                      )}
                      <p className="truncate text-sm font-bold">{stepText}</p>
                    </div>
                  </div>

                  <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex w-[min(420px,calc(100%-max(1.5rem,env(safe-area-inset-left)+env(safe-area-inset-right)+1rem)))] -translate-x-1/2 items-center justify-between gap-2 rounded-3xl border border-border/70 bg-background/95 px-4 py-2.5 shadow-2xl backdrop-blur-md sm:bottom-[max(1rem,env(safe-area-inset-bottom))]">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                        {t(locale, "navSummaryDuration", {
                          min: activeRoute.durationMin,
                          km: activeRoute.distanceKm.toFixed(1),
                        })}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {activeRoute.destinationName}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="outline"
                        className="rounded-full"
                        title={t(locale, "changeVehicle")}
                        onClick={() =>
                          setNavVehicle((v) =>
                            v === "car"
                              ? "moto"
                              : v === "moto"
                                ? "walk"
                                : v === "walk"
                                  ? "arrow"
                                  : "car"
                          )
                        }
                      >
                        {navVehicle === "car" ? (
                          <Car className="size-4 text-blue-600" />
                        ) : navVehicle === "moto" ? (
                          <Bike className="size-4 text-emerald-600" />
                        ) : navVehicle === "walk" ? (
                          <Footprints className="size-4 text-blue-600" />
                        ) : (
                          <Navigation className="size-4 text-blue-600" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant={navVoice ? "secondary" : "outline"}
                        className="rounded-full"
                        title={t(locale, "navVoiceToggle")}
                        onClick={() => setNavVoice((v) => !v)}
                      >
                        {navVoice ? (
                          <Volume2 className="size-4" />
                        ) : (
                          <VolumeX className="size-4" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant={navFollow ? "secondary" : "outline"}
                        className="rounded-full"
                        title={t(locale, "navRecenter")}
                        onClick={() => {
                          setNavFollow(true)
                          const { base, target, distanceM } =
                            findLookaheadPoint(
                              activeRoute.origin,
                              activeRoute.path,
                              activeRoute.destination,
                              22
                            )
                          const nextBearing = computeBearing(base, target)
                          const centerPt =
                            distanceM <= 45 ? base : activeRoute.origin
                          setNavBearing(nextBearing)
                          setNavigationCamera({
                            lng: centerPt.lng,
                            lat: centerPt.lat,
                            zoom: navMode === "foot" ? 18.2 : 17.8,
                            pitch: 60,
                            bearing: nextBearing,
                          })
                        }}
                      >
                        <Crosshair className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        className="h-8 rounded-full px-3.5 text-xs font-semibold"
                        onClick={() => stopLiveNavigation(true)}
                      >
                        {t(locale, "navEnd")}
                      </Button>
                    </div>
                  </div>
                </>
              )
            })()}

          {/* Offline / Hazard Proximity Floating Map Pill */}
          {!navActive &&
            (!isOnline ||
              bundle?.is_offline_cache ||
              containingHazardZones.length > 0) && (
              <div
                className={`pointer-events-auto absolute bottom-[calc(3.1rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-18 flex flex-wrap items-center gap-1.5 sm:bottom-[calc(3.4rem+env(safe-area-inset-bottom))] sm:left-[max(1rem,env(safe-area-inset-left))] ${
                  sidebarOpen
                    ? "md:left-4"
                    : "md:left-[max(1rem,env(safe-area-inset-left))]"
                } ${activeCheckpoint ? "hidden sm:flex" : "flex"}`}
              >
                {(!isOnline || bundle?.is_offline_cache) && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur-sm">
                    <WifiOff className="size-3" />
                    <span>
                      {t(locale, "offlineMode")} ·{" "}
                      {formatRelativeSyncTime(bundle?.synced_at, locale)}
                    </span>
                  </div>
                )}
                {containingHazardZones.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur-sm">
                    <AlertTriangle className="size-3 shrink-0" />
                    <span className="max-w-50 truncate">
                      {localize(containingHazardZones[0].name, locale)}
                    </span>
                  </div>
                )}
              </div>
            )}

          {/* Map Legend */}
          {!navActive && (
            <div
              className={`pointer-events-auto absolute bottom-[max(0.875rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] max-w-[calc(100vw-162px-env(safe-area-inset-left)-env(safe-area-inset-right))] items-center gap-2 overflow-x-auto rounded-full border border-border/50 bg-background/90 px-2.5 py-1.5 text-[10.5px] font-medium whitespace-nowrap shadow-xl ring-1 ring-black/5 backdrop-blur-sm sm:pointer-events-none sm:bottom-[max(1rem,env(safe-area-inset-bottom))] sm:left-[max(1rem,env(safe-area-inset-left))] sm:max-w-none sm:gap-2.5 sm:px-3.5 sm:text-xs dark:ring-white/10 ${
                sidebarOpen
                  ? "md:left-4"
                  : "md:left-[max(1rem,env(safe-area-inset-left))]"
              } ${activeCheckpoint ? "hidden sm:flex" : "flex"}`}
            >
              <span className="inline-flex shrink-0 items-center gap-1">
                <span className="size-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]" />{" "}
                {t(locale, "safe")}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1">
                <span className="size-2 rounded-full bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.7)]" />{" "}
                {t(locale, "caution")}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 sm:hidden">
                <span className="size-2 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.7)]" />{" "}
                {t(locale, "restricted")}
              </span>
              <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
                <span className="size-2 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.7)]" />{" "}
                {t(locale, "restrictedExpired")}
              </span>
            </div>
          )}

          {/* Floating Checkpoint Detail Panel (3-detent draggable sheet on mobile, right panel on desktop) */}
          {activeCheckpoint && !navActive && (
            <div
              ref={detailSheetRef}
              style={
                sheetDragHeightPx !== null
                  ? { height: `${sheetDragHeightPx}px` }
                  : undefined
              }
              className={`absolute top-auto right-[max(0.5rem,env(safe-area-inset-right))] bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] z-20 flex flex-col overflow-hidden rounded-3xl border border-border/70 bg-background shadow-2xl sm:inset-auto sm:top-16 sm:right-[max(0.75rem,env(safe-area-inset-right))] sm:bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:h-auto sm:max-h-none sm:w-[min(390px,calc(100%-4.25rem))] md:top-3 ${
                sheetDragHeightPx !== null
                  ? "transition-none"
                  : "transition-[height] duration-200 ease-out"
              } ${
                detailSheetDetent === "full"
                  ? "h-[84%] max-h-[calc(100%-env(safe-area-inset-top)-4.25rem)]"
                  : detailSheetDetent === "half"
                    ? "h-[52%]"
                    : "h-41"
              }`}
            >
              {/* Mobile Drag Zone (Handle + Header) */}
              <div
                onTouchStart={(e) => handleDetailSheetTouchStart(false, e)}
                onTouchMove={handleDetailSheetTouchMove}
                onTouchEnd={handleDetailSheetTouchEnd}
                onTouchCancel={handleDetailSheetTouchEnd}
                className="shrink-0 touch-none sm:touch-auto"
              >
                {/* Drag Handle */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={
                    detailSheetDetent === "full"
                      ? t(locale, "collapseDetails")
                      : t(locale, "expandDetails")
                  }
                  onClick={() => {
                    if (suppressHandleClickRef.current) {
                      suppressHandleClickRef.current = false
                      return
                    }
                    setDetailSheetDetent((v) => {
                      const next =
                        v === "peek" ? "half" : v === "half" ? "full" : "half"
                      if (next !== "full" && detailBodyScrollRef.current) {
                        detailBodyScrollRef.current.scrollTop = 0
                      }
                      return next
                    })
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setDetailSheetDetent((v) =>
                        v === "peek" ? "half" : v === "half" ? "full" : "half"
                      )
                    }
                  }}
                  className="flex cursor-pointer items-center justify-center pt-2 pb-1 sm:hidden"
                >
                  <span className="h-1.5 w-11 rounded-full bg-muted-foreground/30" />
                </div>

                <div className="flex items-start justify-between gap-2 border-b border-border/60 px-4 py-2 sm:px-5 sm:py-4">
                  <div className="min-w-0">
                    <h2 className="truncate py-0.5 text-lg leading-snug font-semibold tracking-tight">
                      {localize(activeCheckpoint.name, locale)}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CategoryPinIcon
                        category={activeCheckpoint.category}
                        size={17}
                      />
                      <span className="truncate">
                        {`${provinceLabel(activeCheckpoint.province, locale)} · ${categoryLabel(activeCheckpoint.category, locale)}`}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isActiveUserCheckpoint && (
                      <Button
                        size="sm"
                        variant={
                          bookmarks.includes(activeCheckpoint.id)
                            ? "default"
                            : "outline"
                        }
                        className="rounded-full"
                        onClick={() => toggleBookmark(activeCheckpoint.id)}
                      >
                        <Bookmark
                          className={`mr-1.5 size-3.5 ${bookmarks.includes(activeCheckpoint.id) ? "fill-current" : ""}`}
                        />
                        {bookmarks.includes(activeCheckpoint.id)
                          ? t(locale, "saved")
                          : t(locale, "save")}
                      </Button>
                    )}
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="rounded-full"
                      onClick={() => setSelectedCheckpoint(null)}
                      title={t(locale, "closeDetails")}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>

              <div
                ref={detailBodyScrollRef}
                onTouchStart={(e) => handleDetailSheetTouchStart(true, e)}
                onTouchMove={handleDetailSheetTouchMove}
                onTouchEnd={handleDetailSheetTouchEnd}
                onTouchCancel={handleDetailSheetTouchEnd}
                className={`min-h-0 flex-1 space-y-3 sm:touch-auto sm:overflow-y-auto sm:p-4 ${
                  detailSheetDetent === "full"
                    ? "touch-pan-y overflow-y-auto overscroll-contain p-3.5"
                    : detailSheetDetent === "half"
                      ? "touch-none overflow-hidden p-3.5"
                      : "touch-none overflow-hidden p-0"
                }`}
              >
                <div className="space-y-2 rounded-xl border border-border/60 bg-card/90 p-2.5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <SafetyBadge
                        level={activeCheckpoint.safety.status}
                        isStale={activeCheckpoint.safety.is_stale}
                        locale={locale}
                      />
                      {!isActiveUserCheckpoint && (
                        <Badge
                          variant="secondary"
                          className="gap-1 px-2 py-0 text-[10.5px]"
                        >
                          {activeCheckpoint.safety.trust_level !==
                          "TRUST_LEVEL_COMMUNITY_REPORTED" ? (
                            <ShieldCheck className="size-2.5 text-emerald-600" />
                          ) : (
                            <Users className="size-2.5 text-blue-600" />
                          )}
                          {activeCheckpoint.safety.trust_level !==
                          "TRUST_LEVEL_COMMUNITY_REPORTED"
                            ? t(locale, "verified")
                            : t(locale, "communityReported")}
                        </Badge>
                      )}
                    </div>
                    {!isActiveUserCheckpoint && (
                      <span className="text-[11px] text-muted-foreground">
                        {t(locale, "verified")}:{" "}
                        {activeCheckpoint.safety.last_verified_at
                          ? new Date(
                              activeCheckpoint.safety.last_verified_at
                            ).toLocaleDateString()
                          : t(locale, "unverified")}
                      </span>
                    )}
                  </div>
                  {isActiveUserCheckpoint && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="secondary"
                        className="gap-1 border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10.5px] font-medium text-violet-700 dark:text-violet-300"
                      >
                        <Users className="size-2.5" />
                        {t(locale, "myCheckpointBadge")}
                      </Badge>
                      {activeUserRecord && (
                        <Badge
                          variant="outline"
                          className="gap-1 px-2 py-0 text-[10.5px] text-muted-foreground"
                        >
                          {activeUserRecord.sync_state === "synced"
                            ? t(locale, "offlineSynced")
                            : activeUserRecord.sync_state === "local"
                              ? t(locale, "syncStateLocal")
                              : t(locale, "syncStatePending")}
                        </Badge>
                      )}
                      {activeUserRecord?.submitted_submission_id && (
                        <Badge
                          variant="outline"
                          className="gap-1 border-blue-500/30 bg-blue-500/10 px-2 py-0 text-[10.5px] text-blue-700 dark:text-blue-300"
                        >
                          {t(locale, "submittedPendingReview")}
                        </Badge>
                      )}
                    </div>
                  )}
                  {activeCheckpoint.safety.summary?.en && (
                    <p className="text-xs leading-relaxed">
                      {localize(activeCheckpoint.safety.summary, locale)}
                    </p>
                  )}
                  {isActiveUserCheckpoint && activeUserRecord && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 rounded-full px-2.5 text-[11px]"
                        onClick={() =>
                          openMyCheckpointDialog(
                            activeUserRecord.id,
                            activeUserRecord.location
                          )
                        }
                      >
                        <Pencil className="mr-1 size-3" />
                        {t(locale, "editMyCheckpoint")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 rounded-full px-2.5 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() =>
                          setPendingDeleteMyCheckpoint({
                            id: activeUserRecord.id,
                            name: localize(activeUserRecord.name, locale),
                          })
                        }
                      >
                        <Trash2 className="mr-1 size-3" />
                        {t(locale, "delete")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 rounded-full px-2.5 text-[11px]"
                        disabled={
                          submittingMyCheckpoint ||
                          Boolean(activeUserRecord.submitted_submission_id)
                        }
                        onClick={() =>
                          void handleSubmitMyCheckpointForReview(
                            activeUserRecord
                          )
                        }
                      >
                        <Upload className="mr-1 size-3" />
                        {activeUserRecord.submitted_submission_id
                          ? t(locale, "submittedPendingReview")
                          : submittingMyCheckpoint
                            ? t(locale, "pleaseWait")
                            : t(locale, "submitForReview")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 rounded-full px-2.5 text-[11px]"
                        onClick={() =>
                          void handleSaveMapAroundCheckpoint(activeUserRecord)
                        }
                      >
                        <Download className="mr-1 size-3" />
                        {t(locale, "saveMapAroundCheckpoint")}
                      </Button>
                    </div>
                  )}
                  {!isActiveUserCheckpoint && (
                    <>
                      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                        <span className="text-[11px] text-muted-foreground">
                          {activeCheckpoint.safety.confirm_count ?? 0}{" "}
                          {t(locale, "travelerConfirmations")}
                        </span>
                        <Button
                          size="xs"
                          variant={hasConfirmed ? "secondary" : "outline"}
                          className={`h-7 rounded-full px-2.5 text-[11px] ${
                            hasConfirmed
                              ? "border border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : ""
                          }`}
                          disabled={
                            hasConfirmed ||
                            confirmCheckpoint.isPending ||
                            authBusy ||
                            bundle?.is_demo
                          }
                          onClick={async () => {
                            setConfirmFeedbackState(null)
                            try {
                              if (!me) {
                                setAuthError(null)
                                setAuthMode("register")
                                setAuthDialogOpen(true)
                                return
                              }
                              const updated =
                                await confirmCheckpoint.mutateAsync(
                                  activeCheckpoint.id
                                )
                              setSelectedCheckpoint(updated)
                              qc.setQueryData<
                                import("@/api/types").CheckpointRatingSummary
                              >(
                                queryKeys.rating(activeCheckpoint.id, me.id),
                                (prev) => ({
                                  average_rating: prev?.average_rating ?? 0,
                                  rating_count: prev?.rating_count ?? 0,
                                  user_rating: prev?.user_rating ?? 0,
                                  user_confirmed: true,
                                })
                              )
                              setConfirmFeedbackState({
                                id: activeCheckpoint.id,
                                msg: t(locale, "confirmThanks"),
                              })
                            } catch (err) {
                              if (
                                err instanceof ApiError &&
                                err.status === 409
                              ) {
                                qc.setQueryData<
                                  import("@/api/types").CheckpointRatingSummary
                                >(
                                  queryKeys.rating(activeCheckpoint.id, me?.id),
                                  (prev) => ({
                                    average_rating: prev?.average_rating ?? 0,
                                    rating_count: prev?.rating_count ?? 0,
                                    user_rating: prev?.user_rating ?? 0,
                                    user_confirmed: true,
                                  })
                                )
                                setConfirmFeedbackState({
                                  id: activeCheckpoint.id,
                                  msg: t(locale, "alreadyConfirmedMsg"),
                                })
                                return
                              }
                              setConfirmFeedbackState({
                                id: activeCheckpoint.id,
                                msg:
                                  err instanceof Error
                                    ? err.message
                                    : t(locale, "confirmFailed"),
                                isError: true,
                              })
                            }
                          }}
                        >
                          {hasConfirmed ? (
                            <Check className="mr-1 size-3" />
                          ) : (
                            <ThumbsUp className="mr-1 size-3" />
                          )}
                          {!me
                            ? t(locale, "signInAndConfirm")
                            : hasConfirmed
                              ? t(locale, "alreadyConfirmed")
                              : t(locale, "confirmAccurate")}
                        </Button>
                      </div>
                      {confirmFeedback && (
                        <p
                          className={`text-[11px] ${
                            confirmFeedback.isError
                              ? "text-destructive"
                              : "text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {confirmFeedback.msg}
                        </p>
                      )}
                    </>
                  )}

                  {/* 1-5 Star Place Rating */}
                  {!isActiveUserCheckpoint && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <Star className="size-3.5 fill-amber-400 text-amber-500" />
                          {checkpointRating &&
                          checkpointRating.rating_count > 0 ? (
                            <span className="font-semibold text-foreground">
                              {checkpointRating.average_rating.toFixed(1)}
                              <span className="ml-1 font-normal text-muted-foreground">
                                ({checkpointRating.rating_count})
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              {t(locale, "noRatingsYet")}
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-0.5"
                          onMouseLeave={() => setHoverRating(0)}
                          aria-label={t(locale, "rateThisPlace")}
                        >
                          <span className="mr-1 text-[10.5px] text-muted-foreground">
                            {t(locale, "rateThisPlace")}:
                          </span>
                          {[1, 2, 3, 4, 5].map((star) => {
                            const activeScore =
                              hoverRating || checkpointRating?.user_rating || 0
                            const filled = star <= activeScore
                            return (
                              <button
                                key={star}
                                type="button"
                                disabled={
                                  rateCheckpoint.isPending ||
                                  authBusy ||
                                  bundle?.is_demo
                                }
                                onMouseEnter={() => setHoverRating(star)}
                                onClick={async () => {
                                  setRatingFeedbackState(null)
                                  try {
                                    if (!me) {
                                      setAuthError(null)
                                      setAuthMode("register")
                                      setAuthDialogOpen(true)
                                      return
                                    }
                                    await rateCheckpoint.mutateAsync({
                                      checkpointId: activeCheckpoint.id,
                                      score: star,
                                    })
                                    setRatingFeedbackState({
                                      id: activeCheckpoint.id,
                                      msg: t(locale, "ratingThanks", {
                                        star,
                                      }),
                                    })
                                  } catch (err) {
                                    setRatingFeedbackState({
                                      id: activeCheckpoint.id,
                                      msg:
                                        err instanceof Error
                                          ? err.message
                                          : t(locale, "confirmFailed"),
                                    })
                                  }
                                }}
                                className="cursor-pointer rounded p-0.5 transition hover:scale-110 disabled:cursor-not-allowed disabled:opacity-50"
                                title={`${star}★`}
                                aria-label={t(locale, "ratingStarAria", {
                                  star,
                                })}
                              >
                                <Star
                                  className={`size-3.5 transition-colors ${
                                    filled
                                      ? "fill-amber-400 text-amber-500"
                                      : "text-muted-foreground/45 hover:text-amber-400"
                                  }`}
                                />
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      {ratingFeedback && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {ratingFeedback}
                        </p>
                      )}
                    </>
                  )}
                </div>

                {activeCheckpoint.photos &&
                  activeCheckpoint.photos.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      {activeCheckpoint.photos.map((ph, idx) => (
                        <img
                          key={idx}
                          src={
                            ph.url.startsWith("http") ||
                            ph.url.startsWith("data:")
                              ? ph.url
                              : `${API_BASE}${ph.url}`
                          }
                          alt={ph.caption?.en || activeCheckpoint.name.en}
                          referrerPolicy="no-referrer"
                          className="h-24 w-full rounded-2xl border object-cover"
                        />
                      ))}
                    </div>
                  )}

                {activeNotesMeta &&
                  (activeNotesMeta.hasSong || activeNotesMeta.hasLinks) && (
                    <div className="space-y-2">
                      {activeNotesMeta.hasSong && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-500/20 bg-blue-500/5 px-2.5 py-1.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                              <AudioEqualizerIcon
                                playing={detailSongPlaying}
                                className="size-3"
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[10px] leading-tight font-medium text-muted-foreground">
                                {t(locale, "soundtrack")}
                              </p>
                              <p className="truncate text-[11px] leading-tight font-semibold">
                                {getTrailerSongLabel(
                                  activeNotesMeta.song,
                                  locale
                                )}
                              </p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant={detailSongPlaying ? "default" : "outline"}
                            className="h-6.5 shrink-0 rounded-full px-2.5 text-[11px]"
                            onClick={() => {
                              if (!detailAudioPlayerRef.current) {
                                detailAudioPlayerRef.current =
                                  new TrailerAudioPlayer()
                              }
                              if (detailSongPlaying) {
                                detailAudioPlayerRef.current.stop()
                                setDetailSongPlaying(false)
                              } else {
                                detailAudioPlayerRef.current.play(
                                  activeNotesMeta.song,
                                  false
                                )
                                setDetailSongPlaying(true)
                              }
                            }}
                          >
                            {detailSongPlaying ? (
                              <>
                                <Square className="size-2.5 fill-current" />
                                <span>{t(locale, "stop")}</span>
                              </>
                            ) : (
                              <>
                                <Play className="size-2.5 fill-current" />
                                <span>{t(locale, "listen")}</span>
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                      {activeNotesMeta.hasLinks && (
                        <div>
                          <h3 className="mb-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                            {t(locale, "socialVideoLinks")}
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {activeNotesMeta.links.facebook && (
                              <a
                                href={activeNotesMeta.links.facebook}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 transition hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                              >
                                <ExternalLink className="size-2.5" />
                                {isFacebookPageOrProfileUrl(
                                  activeNotesMeta.links.facebook
                                )
                                  ? `Facebook (${formatFacebookPageLabel(activeNotesMeta.links.facebook)})`
                                  : "Facebook"}
                              </a>
                            )}
                            {activeNotesMeta.links.youtube && (
                              <a
                                href={activeNotesMeta.links.youtube}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700 transition hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
                              >
                                <ExternalLink className="size-2.5" />
                                YouTube
                              </a>
                            )}
                            {activeNotesMeta.links.tiktok && (
                              <a
                                href={activeNotesMeta.links.tiktok}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground transition hover:bg-muted/80"
                              >
                                <ExternalLink className="size-2.5" />
                                TikTok
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                {!isActiveUserCheckpoint && (
                  <>
                    {/* Community Feedback & Comments (Primary Focus) */}
                    <div className="space-y-2.5 rounded-2xl border border-primary/20 bg-muted/15 p-3 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-foreground uppercase">
                          <MessageSquare className="size-3.5 text-primary" />
                          <span>{t(locale, "feedbackComments")}</span>
                          <Badge
                            variant="secondary"
                            className="h-5 rounded-full px-1.5 text-[10px] font-semibold"
                          >
                            {checkpointComments.length}
                          </Badge>
                        </h3>
                      </div>

                      {me ? (
                        <form
                          className="space-y-2.5 rounded-2xl border border-border/60 bg-muted/30 p-3"
                          onPaste={(e) => {
                            if (commentUploading || commentMediaUrls.length >= 4)
                              return
                            const imgs = extractImagesFromClipboardData(
                              e.clipboardData,
                              4 - commentMediaUrls.length
                            )
                            if (imgs.length === 0) return
                            e.preventDefault()
                            e.stopPropagation()
                            void uploadCommentPhotoFiles(imgs)
                          }}
                          onSubmit={async (e) => {
                            e.preventDefault()
                            const trimmed = commentText.trim()
                            const link = normalizeExternalUrl(commentLinkUrl)
                            if (
                              !trimmed &&
                              !link &&
                              commentMediaUrls.length === 0
                            )
                              return
                            setCommentError(null)
                            try {
                              await createCheckpointComment.mutateAsync({
                                checkpointId: activeCheckpoint.id,
                                content: trimmed,
                                linkUrl: link || undefined,
                                mediaUrls:
                                  commentMediaUrls.length > 0
                                    ? commentMediaUrls
                                    : undefined,
                              })
                              setCommentText("")
                              setCommentLinkUrl("")
                              setCommentLinkOpen(false)
                              setCommentMediaUrls([])
                            } catch (err) {
                              setCommentError(
                                err instanceof Error
                                  ? err.message
                                  : t(locale, "failedToPostComment")
                              )
                            }
                          }}
                        >
                          <div className="flex gap-2">
                            <Input
                              value={commentText}
                              onChange={(e) => setCommentText(e.target.value)}
                              placeholder={t(locale, "feedbackPlaceholder")}
                              maxLength={500}
                              className="h-9 rounded-full bg-background text-xs"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              className="h-9 rounded-full px-3.5"
                              disabled={
                                createCheckpointComment.isPending ||
                                commentUploading ||
                                (!commentText.trim() &&
                                  !commentLinkUrl.trim() &&
                                  commentMediaUrls.length === 0)
                              }
                            >
                              <Send className="size-3.5" />
                            </Button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              ref={commentFileInputRef}
                              type="file"
                              multiple
                              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                              className="hidden"
                              onChange={async (e) => {
                                const files = Array.from(
                                  e.target.files ?? []
                                ).slice(0, 4 - commentMediaUrls.length)
                                if (files.length === 0) return
                                setCommentError(null)
                                setCommentUploading(true)
                                try {
                                  const uploaded: string[] = []
                                  for (const file of files) {
                                    const res =
                                      await api.uploadPublicMedia(file)
                                    uploaded.push(res.url)
                                  }
                                  setCommentMediaUrls((prev) => [
                                    ...prev,
                                    ...uploaded,
                                  ])
                                } catch (err) {
                                  setCommentError(
                                    err instanceof Error
                                      ? err.message
                                      : t(locale, "mediaUploadFailed")
                                  )
                                } finally {
                                  setCommentUploading(false)
                                  e.target.value = ""
                                }
                              }}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-[11px]"
                              disabled={
                                commentUploading || commentMediaUrls.length >= 4
                              }
                              onClick={() =>
                                commentFileInputRef.current?.click()
                              }
                            >
                              <ImagePlus className="mr-1 size-3" />
                              {commentUploading
                                ? t(locale, "uploading")
                                : `${t(locale, "photoVideo")} (${commentMediaUrls.length}/4)`}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-[11px]"
                              disabled={
                                commentUploading || commentMediaUrls.length >= 4
                              }
                              onClick={async () => {
                                if (commentUploading || commentMediaUrls.length >= 4)
                                  return
                                setCommentError(null)
                                try {
                                  const imgs =
                                    await readImagesFromNavigatorClipboard(
                                      4 - commentMediaUrls.length
                                    )
                                  if (imgs.length === 0) {
                                    setCommentError(t(locale, "clipboardNoImage"))
                                    return
                                  }
                                  await uploadCommentPhotoFiles(imgs)
                                } catch {
                                  setCommentError(
                                    t(locale, "clipboardUseShortcut")
                                  )
                                }
                              }}
                              title={t(locale, "pastePhotoHint")}
                            >
                              <ClipboardPaste className="mr-1 size-3" />
                              {t(locale, "pastePhoto")}
                            </Button>
                            <Button
                              type="button"
                              variant={
                                commentLinkOpen ? "secondary" : "outline"
                              }
                              size="sm"
                              className="h-7 rounded-full px-2.5 text-[11px]"
                              onClick={() => setCommentLinkOpen((o) => !o)}
                            >
                              <Link2 className="mr-1 size-3" />
                              {t(locale, "linkLabel")}
                            </Button>
                          </div>

                          {commentLinkOpen && (
                            <Input
                              value={commentLinkUrl}
                              onChange={(e) =>
                                setCommentLinkUrl(e.target.value)
                              }
                              placeholder={t(locale, "socialUrlPlaceholder")}
                              className="h-8 rounded-full text-base sm:text-xs"
                            />
                          )}

                          {commentMediaUrls.length > 0 && (
                            <div className="grid grid-cols-4 gap-1.5">
                              {commentMediaUrls.map((rawUrl, idx) => {
                                const src = rawUrl.startsWith("http")
                                  ? rawUrl
                                  : `${API_BASE}${rawUrl}`
                                return (
                                  <div
                                    key={idx}
                                    className="relative overflow-hidden rounded-xl border bg-muted"
                                  >
                                    {isVideoUrl(rawUrl) ? (
                                      <video
                                        src={src}
                                        className="h-14 w-full object-cover"
                                        muted
                                      />
                                    ) : (
                                      <img
                                        src={src}
                                        alt=""
                                        className="h-14 w-full object-cover"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCommentMediaUrls((prev) =>
                                          prev.filter((_, i) => i !== idx)
                                        )
                                      }
                                      className="absolute top-0.5 right-0.5 rounded-full bg-black/70 p-0.5 text-white"
                                    >
                                      <X className="size-3" />
                                    </button>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </form>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full rounded-full text-xs"
                          onClick={() => {
                            setAuthError(t(locale, "authRequiredFeedback"))
                            setAuthMode("register")
                            setAuthDialogOpen(true)
                          }}
                        >
                          <MessageSquare className="mr-1.5 size-3.5" />
                          {t(locale, "signInToFeedback")}
                        </Button>
                      )}

                      {commentError && (
                        <p className="text-xs text-destructive">
                          {commentError}
                        </p>
                      )}

                      {checkpointComments.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground">
                          {t(locale, "noFeedbackYet")}
                        </div>
                      ) : (
                        (() => {
                          const COMMENTS_PREVIEW_LIMIT = 6
                          const REPLIES_PREVIEW_LIMIT = 2
                          const topLevelComments = checkpointComments.filter(
                            (c) => !c.parent_id
                          )
                          const isShowingAllComments =
                            showAllCommentsForId === activeCheckpoint.id
                          const visibleTopLevelComments = isShowingAllComments
                            ? topLevelComments
                            : topLevelComments.slice(0, COMMENTS_PREVIEW_LIMIT)
                          return (
                            <div className="space-y-2.5">
                              {visibleTopLevelComments.map((c) => {
                                const replies = checkpointComments
                                  .filter((r) => r.parent_id === c.id)
                                  .slice()
                                  .reverse()
                                const repliesExpanded = Boolean(
                                  expandedReplyIds[c.id]
                                )
                                const visibleReplies = repliesExpanded
                                  ? replies
                                  : replies.slice(-REPLIES_PREVIEW_LIMIT)
                                return (
                                  <div
                                    key={c.id}
                                    className="space-y-2 rounded-2xl border border-border/50 bg-muted/30 p-3"
                                  >
                                    <div className="flex gap-2.5">
                                      {c.user_avatar ? (
                                        <img
                                          src={c.user_avatar}
                                          alt={c.user_name}
                                          className="size-7 shrink-0 rounded-full object-cover"
                                          referrerPolicy="no-referrer"
                                        />
                                      ) : (
                                        <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
                                          {(c.user_name || "U")
                                            .slice(0, 1)
                                            .toUpperCase()}
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="truncate text-xs font-semibold">
                                            {c.user_name}
                                          </span>
                                          <span className="shrink-0 text-[10px] text-muted-foreground">
                                            {new Date(
                                              c.created_at
                                            ).toLocaleDateString()}
                                            {c.updated_at
                                              ? ` ${t(locale, "edited")}`
                                              : ""}
                                          </span>
                                        </div>
                                        {editingCommentId === c.id ? (
                                          <form
                                            className="mt-1.5 space-y-1.5"
                                            onSubmit={async (e) => {
                                              e.preventDefault()
                                              setCommentError(null)
                                              try {
                                                await updateCheckpointComment.mutateAsync(
                                                  {
                                                    checkpointId:
                                                      activeCheckpoint.id,
                                                    commentId: c.id,
                                                    content:
                                                      editingCommentText.trim(),
                                                    linkUrl:
                                                      normalizeExternalUrl(
                                                        editingCommentLink
                                                      ),
                                                  }
                                                )
                                                setEditingCommentId(null)
                                              } catch (err) {
                                                setCommentError(
                                                  err instanceof Error
                                                    ? err.message
                                                    : t(
                                                        locale,
                                                        "failedToUpdateFeedback"
                                                      )
                                                )
                                              }
                                            }}
                                          >
                                            <Input
                                              value={editingCommentText}
                                              onChange={(e) =>
                                                setEditingCommentText(
                                                  e.target.value
                                                )
                                              }
                                              placeholder={t(
                                                locale,
                                                "editCommentPlaceholder"
                                              )}
                                              maxLength={500}
                                              className="h-8 rounded-xl text-base sm:text-xs"
                                              autoFocus
                                            />
                                            <Input
                                              value={editingCommentLink}
                                              onChange={(e) =>
                                                setEditingCommentLink(
                                                  e.target.value
                                                )
                                              }
                                              placeholder={t(
                                                locale,
                                                "linkOptionalPlaceholder"
                                              )}
                                              className="h-8 rounded-xl text-base sm:text-xs"
                                            />
                                            <div className="flex gap-1.5">
                                              <Button
                                                type="submit"
                                                size="sm"
                                                className="h-7 rounded-full px-3 text-[11px]"
                                                disabled={
                                                  updateCheckpointComment.isPending
                                                }
                                              >
                                                {t(locale, "save")}
                                              </Button>
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 rounded-full px-2.5 text-[11px]"
                                                onClick={() =>
                                                  setEditingCommentId(null)
                                                }
                                              >
                                                {t(locale, "cancel")}
                                              </Button>
                                            </div>
                                          </form>
                                        ) : (
                                          <>
                                            {c.content && (
                                              <p className="mt-0.5 text-xs leading-relaxed whitespace-pre-wrap text-foreground/90">
                                                <CommentTextWithLinks
                                                  text={c.content}
                                                />
                                              </p>
                                            )}
                                            <CommentAttachments
                                              comment={c}
                                              locale={locale}
                                            />
                                          </>
                                        )}
                                        <div className="mt-1.5 flex flex-wrap items-center gap-3">
                                          <button
                                            type="button"
                                            className="cursor-pointer text-[11px] font-medium text-primary hover:underline"
                                            onClick={() => {
                                              if (!me) {
                                                setAuthError(
                                                  t(locale, "authRequiredReply")
                                                )
                                                setAuthMode("register")
                                                setAuthDialogOpen(true)
                                                return
                                              }
                                              setReplyToId((prev) =>
                                                prev === c.id ? null : c.id
                                              )
                                              setReplyText("")
                                            }}
                                          >
                                            {t(locale, "reply")}
                                          </button>
                                          {me &&
                                            (me.id === c.user_id ||
                                              me.role ===
                                                "USER_ROLE_ADMIN") && (
                                              <>
                                                <button
                                                  type="button"
                                                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                                                  onClick={() => {
                                                    setEditingCommentId(c.id)
                                                    setEditingCommentText(
                                                      c.content
                                                    )
                                                    setEditingCommentLink(
                                                      c.link_url ?? ""
                                                    )
                                                  }}
                                                >
                                                  <Pencil className="size-3" />
                                                  {t(locale, "edit")}
                                                </button>
                                                <button
                                                  type="button"
                                                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
                                                  disabled={
                                                    deleteCheckpointComment.isPending
                                                  }
                                                  onClick={() => {
                                                    void deleteCheckpointComment.mutateAsync(
                                                      {
                                                        checkpointId:
                                                          activeCheckpoint.id,
                                                        commentId: c.id,
                                                      }
                                                    )
                                                  }}
                                                >
                                                  <Trash2 className="size-3" />
                                                  {t(locale, "delete")}
                                                </button>
                                              </>
                                            )}
                                          {replies.length > 0 && (
                                            <span className="text-[11px] text-muted-foreground">
                                              {replies.length}{" "}
                                              {replies.length === 1
                                                ? t(locale, "replyCount")
                                                : t(locale, "repliesCount")}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {replies.length > 0 && (
                                      <div className="ml-8 space-y-2 border-l-2 border-border/60 pl-3">
                                        {visibleReplies.map((r) => (
                                          <div
                                            key={r.id}
                                            className="flex gap-2"
                                          >
                                            {r.user_avatar ? (
                                              <img
                                                src={r.user_avatar}
                                                alt={r.user_name}
                                                className="size-6 shrink-0 rounded-full object-cover"
                                                referrerPolicy="no-referrer"
                                              />
                                            ) : (
                                              <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                                                {(r.user_name || "U")
                                                  .slice(0, 1)
                                                  .toUpperCase()}
                                              </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="truncate text-[11px] font-semibold">
                                                  {r.user_name}
                                                </span>
                                                <span className="shrink-0 text-[10px] text-muted-foreground">
                                                  {new Date(
                                                    r.created_at
                                                  ).toLocaleDateString()}
                                                  {r.updated_at
                                                    ? ` ${t(locale, "edited")}`
                                                    : ""}
                                                </span>
                                              </div>
                                              {editingCommentId === r.id ? (
                                                <form
                                                  className="mt-1 space-y-1.5"
                                                  onSubmit={async (e) => {
                                                    e.preventDefault()
                                                    setCommentError(null)
                                                    try {
                                                      await updateCheckpointComment.mutateAsync(
                                                        {
                                                          checkpointId:
                                                            activeCheckpoint.id,
                                                          commentId: r.id,
                                                          content:
                                                            editingCommentText.trim(),
                                                          linkUrl:
                                                            normalizeExternalUrl(
                                                              editingCommentLink
                                                            ),
                                                        }
                                                      )
                                                      setEditingCommentId(null)
                                                    } catch (err) {
                                                      setCommentError(
                                                        err instanceof Error
                                                          ? err.message
                                                          : t(
                                                              locale,
                                                              "failedToUpdateReply"
                                                            )
                                                      )
                                                    }
                                                  }}
                                                >
                                                  <Input
                                                    value={editingCommentText}
                                                    onChange={(e) =>
                                                      setEditingCommentText(
                                                        e.target.value
                                                      )
                                                    }
                                                    maxLength={500}
                                                    className="h-7 rounded-xl text-base sm:text-xs"
                                                    autoFocus
                                                  />
                                                  <div className="flex gap-1.5">
                                                    <Button
                                                      type="submit"
                                                      size="sm"
                                                      className="h-6 rounded-full px-2.5 text-[10px]"
                                                      disabled={
                                                        updateCheckpointComment.isPending
                                                      }
                                                    >
                                                      {t(locale, "save")}
                                                    </Button>
                                                    <Button
                                                      type="button"
                                                      size="sm"
                                                      variant="ghost"
                                                      className="h-6 rounded-full px-2 text-[10px]"
                                                      onClick={() =>
                                                        setEditingCommentId(
                                                          null
                                                        )
                                                      }
                                                    >
                                                      {t(locale, "cancel")}
                                                    </Button>
                                                  </div>
                                                </form>
                                              ) : (
                                                <>
                                                  {r.content && (
                                                    <p className="mt-0.5 text-xs leading-relaxed whitespace-pre-wrap text-foreground/90">
                                                      <CommentTextWithLinks
                                                        text={r.content}
                                                      />
                                                    </p>
                                                  )}
                                                  <CommentAttachments
                                                    comment={r}
                                                    locale={locale}
                                                  />
                                                  {me &&
                                                    (me.id === r.user_id ||
                                                      me.role ===
                                                        "USER_ROLE_ADMIN") && (
                                                      <div className="mt-1 flex items-center gap-2.5">
                                                        <button
                                                          type="button"
                                                          className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                                                          onClick={() => {
                                                            setEditingCommentId(
                                                              r.id
                                                            )
                                                            setEditingCommentText(
                                                              r.content
                                                            )
                                                            setEditingCommentLink(
                                                              r.link_url ?? ""
                                                            )
                                                          }}
                                                        >
                                                          <Pencil className="size-2.5" />
                                                          {t(locale, "edit")}
                                                        </button>
                                                        <button
                                                          type="button"
                                                          className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-muted-foreground hover:text-destructive"
                                                          disabled={
                                                            deleteCheckpointComment.isPending
                                                          }
                                                          onClick={() => {
                                                            void deleteCheckpointComment.mutateAsync(
                                                              {
                                                                checkpointId:
                                                                  activeCheckpoint.id,
                                                                commentId: r.id,
                                                              }
                                                            )
                                                          }}
                                                        >
                                                          <Trash2 className="size-2.5" />
                                                          {t(locale, "delete")}
                                                        </button>
                                                      </div>
                                                    )}
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                        {replies.length >
                                          REPLIES_PREVIEW_LIMIT && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedReplyIds((prev) => ({
                                                ...prev,
                                                [c.id]: !prev[c.id],
                                              }))
                                            }
                                            className="cursor-pointer text-[11px] font-medium text-primary hover:underline"
                                          >
                                            {repliesExpanded
                                              ? t(locale, "hideReplies")
                                              : `${t(locale, "viewMoreReplies")} (${replies.length - REPLIES_PREVIEW_LIMIT})`}
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {me && replyToId === c.id && (
                                      <form
                                        className="ml-8 flex gap-1.5 pt-1"
                                        onSubmit={async (e) => {
                                          e.preventDefault()
                                          const trimmed = replyText.trim()
                                          if (!trimmed) return
                                          setCommentError(null)
                                          try {
                                            await createCheckpointComment.mutateAsync(
                                              {
                                                checkpointId:
                                                  activeCheckpoint.id,
                                                content: trimmed,
                                                parentId: c.id,
                                              }
                                            )
                                            setExpandedReplyIds((prev) => ({
                                              ...prev,
                                              [c.id]: true,
                                            }))
                                            setReplyText("")
                                            setReplyToId(null)
                                          } catch (err) {
                                            setCommentError(
                                              err instanceof Error
                                                ? err.message
                                                : t(locale, "failedToPostReply")
                                            )
                                          }
                                        }}
                                      >
                                        <Input
                                          value={replyText}
                                          onChange={(e) =>
                                            setReplyText(e.target.value)
                                          }
                                          placeholder={`${t(locale, "replyToPlaceholder")} ${c.user_name}...`}
                                          maxLength={500}
                                          className="h-8 rounded-full text-base sm:text-xs"
                                          autoFocus
                                        />
                                        <Button
                                          type="submit"
                                          size="sm"
                                          className="h-8 rounded-full px-3"
                                          disabled={
                                            createCheckpointComment.isPending ||
                                            !replyText.trim()
                                          }
                                        >
                                          <Send className="size-3" />
                                        </Button>
                                      </form>
                                    )}
                                  </div>
                                )
                              })}
                              {topLevelComments.length >
                                COMMENTS_PREVIEW_LIMIT && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 w-full rounded-full text-xs font-medium"
                                  onClick={() =>
                                    setShowAllCommentsForId((prev) =>
                                      prev === activeCheckpoint.id
                                        ? null
                                        : activeCheckpoint.id
                                    )
                                  }
                                >
                                  {isShowingAllComments
                                    ? t(locale, "showLessComments")
                                    : `${t(locale, "showAllComments")} (${topLevelComments.length})`}
                                </Button>
                              )}
                            </div>
                          )
                        })()
                      )}
                    </div>
                  </>
                )}

                {activeNotesMeta &&
                  (activeNotesMeta.cleanNotes ||
                    activeNotesMeta.keywordList.length > 0) && (
                    <div className="space-y-2.5">
                      {activeNotesMeta.cleanNotes && (
                        <div>
                          <h3 className="mb-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                            {t(locale, "overviewNotes")}
                          </h3>
                          <p className="text-xs leading-relaxed whitespace-pre-line">
                            {activeNotesMeta.cleanNotes}
                          </p>
                        </div>
                      )}
                      {activeNotesMeta.keywordList.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeNotesMeta.keywordList.map((kw) => (
                            <span
                              key={kw}
                              className="rounded-full border border-blue-500/20 bg-blue-500/8 px-2 py-0.5 text-[10.5px] font-medium text-blue-700 dark:text-blue-300"
                            >
                              #{kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                <div>
                  <h3 className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {t(locale, "mobileSignal")}
                  </h3>
                  <SignalCoverageBadge
                    coverage={activeCheckpoint.signal_coverage}
                    locale={locale}
                  />
                </div>

                {(activeCheckpoint.access_types?.length ||
                  activeCheckpoint.facilities?.length) && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        {t(locale, "access")}
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {(activeCheckpoint.access_types ?? []).map((a) => (
                          <Badge key={a} variant="secondary">
                            {enumLabel(a, locale)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        {t(locale, "facilities")}
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {(activeCheckpoint.facilities ?? []).map((f) => (
                          <Badge key={f} variant="outline">
                            {enumLabel(f, locale)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeCheckpoint.entry_fee && (
                  <div className="rounded-2xl border p-3 text-xs">
                    <span className="font-semibold">
                      {t(locale, "entryFee")}:{" "}
                    </span>
                    {t(locale, "localFee")}{" "}
                    {activeCheckpoint.entry_fee.local_khr?.toLocaleString() ??
                      0}{" "}
                    KHR · {t(locale, "foreignerFee")} $
                    {activeCheckpoint.entry_fee.foreigner_usd ?? 0} USD
                  </div>
                )}

                <EmergencyContactsCard
                  contacts={activeCheckpoint.emergency_contacts ?? []}
                  province={activeCheckpoint.province}
                  locale={locale}
                />
              </div>

              <div className="space-y-2 border-t border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur-sm sm:px-5 sm:py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <Compass className="size-3 text-muted-foreground/70" />
                    {activeCheckpoint.location.lat.toFixed(4)},{" "}
                    {activeCheckpoint.location.lng.toFixed(4)}
                  </span>
                  {!isActiveUserCheckpoint && (
                    <Button
                      variant="ghost"
                      size="xs"
                      className="h-7 rounded-full px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => {
                        if (!requireAccountForAction()) return
                        setSubmitForMyCheckpointId(null)
                        const { song, notesWithoutSong } =
                          extractTrailerSongFromNotes(
                            activeCheckpoint.notes?.en
                          )
                        const { cleanNotes, links, keywords } =
                          parseNotesAndSocialLinks(notesWithoutSong)
                        setSubType("SUBMISSION_TYPE_UPDATE_CHECKPOINT")
                        setSubProvince(activeCheckpoint.province)
                        setSubCategory(activeCheckpoint.category)
                        setSubSafety(activeCheckpoint.safety.status)
                        setSubNameEn(activeCheckpoint.name.en)
                        setSubNameKm(activeCheckpoint.name.km ?? "")
                        setSubSummary(activeCheckpoint.safety.summary?.en ?? "")
                        setSubNotes(cleanNotes)
                        setSubKeywords(keywords)
                        setSubFacebookUrl(links.facebook ?? "")
                        setSubYoutubeUrl(links.youtube ?? "")
                        setSubTiktokUrl(links.tiktok ?? "")
                        setSubTrailerSong(song)
                        setSubAccessTypes(activeCheckpoint.access_types ?? [])
                        setSubFacilities(activeCheckpoint.facilities ?? [])
                        setSubSignal({
                          smart:
                            activeCheckpoint.signal_coverage?.smart ??
                            "SIGNAL_STRENGTH_NONE",
                          cellcard:
                            activeCheckpoint.signal_coverage?.cellcard ??
                            "SIGNAL_STRENGTH_NONE",
                          metfone:
                            activeCheckpoint.signal_coverage?.metfone ??
                            "SIGNAL_STRENGTH_NONE",
                        })
                        setSubPhotos(
                          (activeCheckpoint.photos ?? []).map((p) => p.url)
                        )
                        setSubPoint(activeCheckpoint.location)
                        setSubMapFocus({
                          lng: activeCheckpoint.location.lng,
                          lat: activeCheckpoint.location.lat,
                          zoom: 17,
                        })
                        setSubFeedback(null)
                        setSuggestOpen(true)
                      }}
                    >
                      <Pencil className="mr-1 size-3" />
                      {t(locale, "reportUpdate")}
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="h-9 flex-1 rounded-full font-semibold shadow-sm"
                    onClick={() => {
                      if (savedDirectionPref) {
                        void runDirections(savedDirectionPref, activeCheckpoint)
                      } else {
                        setDirectionsAlways(false)
                        setDirectionsDialogOpen(true)
                      }
                    }}
                  >
                    <Navigation className="mr-1.5 size-3.5" />
                    {t(locale, "getDirections")}
                  </Button>
                  {savedDirectionPref && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      className="size-9 shrink-0 rounded-full"
                      title={t(locale, "dirChangeDefault")}
                      onClick={() => {
                        saveDirectionPref(null)
                        setSavedDirectionPref(null)
                        setDirectionsAlways(false)
                        setDirectionsDialogOpen(true)
                      }}
                    >
                      <RotateCcw className="size-3.5" />
                    </Button>
                  )}
                  {!isActiveUserCheckpoint && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-9 shrink-0 rounded-full border-orange-500/30 bg-linear-to-r from-orange-500/10 to-rose-500/10 px-4 font-semibold text-orange-600 shadow-xs hover:from-orange-500/20 hover:to-rose-500/20 dark:border-orange-400/30 dark:text-orange-400"
                      onClick={() => {
                        setReelsInitialId(activeCheckpoint.id)
                        setReelsOpen(true)
                      }}
                    >
                      <Flame className="mr-1.5 size-3.5 text-orange-500" />
                      {t(locale, "popularReels")}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Mobile Portrait / Landscape Unified Bottom-Right Action Capsule (Reels + Map <-> List) */}
        {!navActive && !(mobileView === "map" && activeCheckpoint) && (
          <div className="absolute right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.875rem,env(safe-area-inset-bottom))] z-30 flex items-center gap-1 rounded-full border border-border/50 bg-background/90 p-1 shadow-xl ring-1 ring-black/5 backdrop-blur-sm md:hidden dark:ring-white/10">
            {mobileView === "map" && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                title={t(locale, "popularReels")}
                aria-label={t(locale, "popularReels")}
                className="size-8 rounded-full bg-linear-to-tr from-orange-500/15 to-rose-500/15 text-orange-500 hover:from-orange-500/25 hover:to-rose-500/25 hover:text-orange-600"
                onClick={() => {
                  setReelsInitialId(null)
                  setReelsOpen(true)
                }}
              >
                <Flame className="size-4 fill-orange-500/20" />
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="h-8 rounded-full px-3 text-xs font-semibold shadow-sm"
              onClick={() =>
                setMobileView((v) => (v === "map" ? "list" : "map"))
              }
            >
              {mobileView === "map" ? (
                <>
                  <List className="mr-1.5 size-3.5" />
                  {t(locale, "listView")} ({visibleCheckpoints.length})
                </>
              ) : (
                <>
                  <MapIcon className="mr-1.5 size-3.5" />
                  {t(locale, "mapView")}
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Public Suggest / Report Dialog (Maker-Checker Submission) */}
      <ResponsiveModal
        open={suggestOpen}
        onOpenChange={(open) => {
          setSuggestOpen(open)
          if (!open) {
            setSubMapExpanded(false)
            setSubmitForMyCheckpointId(null)
          }
        }}
        disabled={createSubmission.isPending || directPublishBusy}
        maxWidthClass={
          subMapExpanded
            ? "h-dvh max-h-dvh w-screen max-w-none rounded-none border-0 sm:max-w-none"
            : "sm:max-w-4xl lg:h-[88dvh] lg:max-w-5xl"
        }
        headerClassName={subMapExpanded ? "py-2" : undefined}
        bodyClassName={
          subMapExpanded
            ? "flex flex-col overflow-hidden p-2.5 sm:p-4"
            : "overflow-y-auto p-4 sm:p-5 lg:flex lg:flex-col lg:overflow-hidden lg:p-5"
        }
        title={
          subMapExpanded
            ? t(locale, "pickExactLocation")
            : t(locale, "suggestTitle")
        }
        subtitle={!subMapExpanded ? t(locale, "suggestDesc") : undefined}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              className="flex-1 rounded-full sm:flex-none"
              onClick={() => setSuggestOpen(false)}
            >
              {t(locale, "cancel")}
            </Button>
            {isPrivilegedUser &&
              subType === "SUBMISSION_TYPE_NEW_CHECKPOINT" && (
                <Button
                  type="button"
                  variant="secondary"
                  className="rounded-full"
                  disabled={
                    directPublishBusy ||
                    !subNameEn.trim() ||
                    !isPointInCambodia(subPoint.lng, subPoint.lat)
                  }
                  onClick={handleDirectPublish}
                >
                  {directPublishBusy
                    ? t(locale, "publishing")
                    : t(locale, "publishImmediately")}
                </Button>
              )}
            <Button
              type="button"
              className="flex-2 rounded-full sm:flex-none"
              disabled={
                createSubmission.isPending ||
                !subNameEn.trim() ||
                !isPointInCambodia(subPoint.lng, subPoint.lat)
              }
              onClick={handleSubmitRequest}
            >
              {createSubmission.isPending
                ? t(locale, "submitting")
                : t(locale, "submitForVerification")}
            </Button>
          </>
        }
      >
        <div
          onPaste={handleSubPhotoPasteEvent}
          className={
            subMapExpanded
              ? "flex min-h-0 flex-1 flex-col"
              : "grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:gap-5 lg:overflow-hidden"
          }
        >
          {/* Left Column: Details Form (scrolls independently on desktop) */}
          <div
            className={
              subMapExpanded
                ? "hidden"
                : "space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2"
            }
          >
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="min-w-0 space-y-1">
                <Label className="block truncate text-xs leading-normal font-medium">
                  {t(locale, "requestType")}
                </Label>
                <Select
                  value={subType}
                  onValueChange={(v) => v && setSubType(v as SubmissionType)}
                >
                  <SelectTrigger className="w-full text-xs sm:text-sm">
                    <SelectValue>
                      {subType === "SUBMISSION_TYPE_NEW_CHECKPOINT"
                        ? t(locale, "newCheckpoint")
                        : subType === "SUBMISSION_TYPE_UPDATE_CHECKPOINT"
                          ? t(locale, "updateCheckpointSafety")
                          : t(locale, "newSafetyZone")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUBMISSION_TYPE_NEW_CHECKPOINT">
                      {t(locale, "newCheckpoint")}
                    </SelectItem>
                    <SelectItem value="SUBMISSION_TYPE_UPDATE_CHECKPOINT">
                      {t(locale, "updateCheckpointSafety")}
                    </SelectItem>
                    <SelectItem value="SUBMISSION_TYPE_NEW_SAFETY_ZONE">
                      {t(locale, "newSafetyZone")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="block truncate text-xs leading-normal font-medium">
                  {t(locale, "province")}
                </Label>
                <Select
                  value={subProvince}
                  onValueChange={(v) => v && setSubProvince(v as Province)}
                >
                  <SelectTrigger className="w-full text-xs sm:text-sm">
                    <SelectValue>
                      {(() => {
                        return provinceLabel(subProvince, locale)
                      })()}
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
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="min-w-0 space-y-1">
                <Label className="block truncate text-xs leading-normal font-medium">
                  {t(locale, "placeNameEn")}
                </Label>
                <Input
                  className="text-base sm:text-sm"
                  value={subNameEn}
                  onChange={(e) => setSubNameEn(e.target.value)}
                  placeholder={t(locale, "placeNameEnPlaceholder")}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label className="block truncate text-xs leading-normal font-medium">
                  {t(locale, "placeNameKm")}
                </Label>
                <Input
                  className="text-base sm:text-sm"
                  value={subNameKm}
                  onChange={(e) => setSubNameKm(e.target.value)}
                  placeholder={t(locale, "placeNameKmPlaceholder")}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="min-w-0 space-y-1">
                <Label className="block truncate text-xs leading-normal font-medium">
                  {t(locale, "safetyLevel")}
                </Label>
                <Select
                  value={subSafety}
                  onValueChange={(v) => v && setSubSafety(v as SafetyLevel)}
                >
                  <SelectTrigger className="w-full text-xs sm:text-sm">
                    <SelectValue>
                      {subSafety === "SAFETY_LEVEL_SAFE"
                        ? t(locale, "safe")
                        : subSafety === "SAFETY_LEVEL_CAUTION"
                          ? t(locale, "caution")
                          : t(locale, "restrictedDanger")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SAFETY_LEVEL_SAFE">
                      {t(locale, "safe")}
                    </SelectItem>
                    <SelectItem value="SAFETY_LEVEL_CAUTION">
                      {t(locale, "caution")}
                    </SelectItem>
                    <SelectItem value="SAFETY_LEVEL_RESTRICTED">
                      {t(locale, "restrictedDanger")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE" ? (
                <div className="space-y-1.5">
                  <Label>{t(locale, "zoneRadiusMeters")}</Label>
                  <Input
                    type="number"
                    min={10}
                    max={50000}
                    value={subRadius}
                    onChange={(e) => setSubRadius(e.target.value)}
                  />
                </div>
              ) : (
                <div className="min-w-0 space-y-1">
                  <Label className="block truncate text-xs leading-normal font-medium">
                    {t(locale, "category")}
                  </Label>
                  <Select
                    value={subCategory}
                    onValueChange={(v) =>
                      v && setSubCategory(v as CheckpointCategory)
                    }
                  >
                    <SelectTrigger className="w-full text-xs sm:text-sm">
                      <SelectValue>
                        <span className="inline-flex items-center gap-2">
                          <CategoryPinIcon category={subCategory} size={16} />
                          {categoryLabel(subCategory, locale)}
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
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium">
                  {t(locale, "safetySummaryLabel")}
                </Label>
                <Textarea
                  className="text-base sm:text-sm"
                  value={subSummary}
                  onChange={(e) => setSubSummary(e.target.value)}
                  placeholder={t(locale, "safetySummaryPlaceholder")}
                  rows={2}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium">
                  {t(locale, "fieldNotesTravelTips")}
                </Label>
                <Textarea
                  className="text-base sm:text-sm"
                  value={subNotes}
                  onChange={(e) => setSubNotes(e.target.value)}
                  placeholder={t(locale, "fieldNotesTravelTipsPlaceholder")}
                  rows={2}
                />
              </div>
            </div>

            {subType !== "SUBMISSION_TYPE_NEW_SAFETY_ZONE" && (
              <KeywordTagsInput
                value={subKeywords}
                onChange={setSubKeywords}
                locale={locale}
              />
            )}

            {subType !== "SUBMISSION_TYPE_NEW_SAFETY_ZONE" && (
              <div className="grid grid-cols-1 gap-2.5 rounded-2xl border bg-muted/20 p-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    {t(locale, "access")}
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {ACCESS_TYPE_OPTIONS.map((opt) => {
                      const active = subAccessTypes.includes(opt.value)
                      return (
                        <Button
                          key={opt.value}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-7 rounded-full px-2.5 text-[11px]"
                          onClick={() =>
                            setSubAccessTypes((prev) =>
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
                      const active = subFacilities.includes(opt.value)
                      return (
                        <Button
                          key={opt.value}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-7 rounded-full px-2.5 text-[11px]"
                          onClick={() =>
                            setSubFacilities((prev) =>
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
            )}

            {subType !== "SUBMISSION_TYPE_NEW_SAFETY_ZONE" && (
              <SignalCoveragePicker
                value={subSignal}
                onChange={setSubSignal}
                locale={locale}
              />
            )}

            <div
              ref={subPhotoZoneRef}
              tabIndex={0}
              onPaste={handleSubPhotoPasteEvent}
              onDragOver={(e) => {
                if (subUploading || subPhotos.length >= 4) return
                if (
                  e.dataTransfer?.types?.includes("Files") ||
                  (e.dataTransfer?.items?.length ?? 0) > 0
                ) {
                  e.preventDefault()
                  setSubPhotoDragging(true)
                }
              }}
              onDragLeave={() => setSubPhotoDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setSubPhotoDragging(false)
                if (subUploading || subPhotos.length >= 4) return
                const dropped = extractImagesFromClipboardData(
                  e.dataTransfer,
                  4 - subPhotos.length
                )
                if (dropped.length > 0) {
                  void uploadSubPhotoFiles(dropped)
                }
              }}
              className={`space-y-2 rounded-2xl border p-3 transition outline-none focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/20 ${
                subPhotoDragging
                  ? "border-dashed border-blue-500 bg-blue-500/8"
                  : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2 text-xs leading-relaxed">
                    <Upload className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      {subUploading
                        ? t(locale, "uploadingPhotos")
                        : `${t(locale, "attachPhotoEvidence")} (${subPhotos.length}/4, ${t(locale, "max5MbEach")})`}
                    </span>
                  </div>
                  <p className="pl-6 text-[10.5px] leading-snug text-muted-foreground">
                    {t(locale, "pastePhotoHint")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={subUploading || subPhotos.length >= 4}
                    onClick={() => void handleSubPhotoPasteClick()}
                    title={t(locale, "pastePhotoHint")}
                    className="h-8 gap-1.5 rounded-full px-3 text-xs font-medium shadow-xs"
                  >
                    <ClipboardPaste className="size-3.5" />
                    <span>{t(locale, "pastePhoto")}</span>
                  </Button>
                  <label
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium shadow-xs transition hover:bg-muted ${
                      subUploading || subPhotos.length >= 4
                        ? "pointer-events-none opacity-50"
                        : ""
                    }`}
                  >
                    <ImagePlus className="size-3.5" />
                    <span>{t(locale, "choose")}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      disabled={subUploading || subPhotos.length >= 4}
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []).slice(
                          0,
                          4 - subPhotos.length
                        )
                        e.target.value = ""
                        await uploadSubPhotoFiles(files)
                      }}
                    />
                  </label>
                </div>
              </div>
              {subPhotoHint && (
                <p className="pl-6 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {subPhotoHint}
                </p>
              )}
              {subPhotos.length > 0 && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {subPhotos.map((url, idx) => (
                    <div
                      key={idx}
                      className="relative overflow-hidden rounded-xl border"
                    >
                      <img
                        src={url.startsWith("http") ? url : `${API_BASE}${url}`}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-16 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSubPhotos((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-2xl border bg-muted/30 p-3">
              <Label className="text-xs font-medium">
                {t(locale, "socialLinksOptional")}
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    {
                      platform: "facebook" as const,
                      value: subFacebookUrl,
                      placeholder: t(locale, "facebookLinkPlaceholder"),
                    },
                    {
                      platform: "youtube" as const,
                      value: subYoutubeUrl,
                      placeholder: t(locale, "youtubeLinkPlaceholder"),
                    },
                    {
                      platform: "tiktok" as const,
                      value: subTiktokUrl,
                      placeholder: t(locale, "tiktokLinkPlaceholder"),
                    },
                  ] as const
                ).map((item) => {
                  const st = socialCheckStatus[item.platform]
                  return (
                    <div key={item.platform} className="min-w-0 space-y-1">
                      <Input
                        value={item.value}
                        onChange={(e) =>
                          handleSocialChange(item.platform, e.target.value)
                        }
                        onPaste={(e) => handleSocialPaste(item.platform, e)}
                        onBlur={(e) => {
                          if (e.target.value.trim() && st.state !== "ok") {
                            void runSocialReelsVerification(
                              item.platform,
                              e.target.value
                            )
                          }
                        }}
                        placeholder={item.placeholder}
                        aria-invalid={st.state === "error"}
                        className={`h-8 text-base sm:text-xs ${
                          st.state === "ok"
                            ? "border-emerald-500/60 focus-visible:ring-emerald-500/30"
                            : st.state === "error"
                              ? "border-destructive focus-visible:ring-destructive/30"
                              : ""
                        }`}
                      />
                      {st.state === "checking" && (
                        <p className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                          <RefreshCw className="size-2.5 animate-spin" />
                          <span>{t(locale, "socialCheckingReels")}</span>
                        </p>
                      )}
                      {st.state === "ok" && (
                        <p className="flex items-center gap-1 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
                          <Check className="size-2.5" />
                          <span>
                            {st.linkKind === "page"
                              ? t(locale, "socialReadyPage")
                              : t(locale, "socialReadyReels")}
                          </span>
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="pt-1">
                <KhmerSongPicker
                  value={subTrailerSong}
                  onChange={setSubTrailerSong}
                  locale={locale}
                  onError={(msg) => setSubFeedback(msg)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                <div className="min-w-0 space-y-1">
                  <Label className="text-xs leading-normal font-medium">
                    {t(locale, "yourNameOptional")}
                  </Label>
                  <Input
                    className="text-base sm:text-sm"
                    value={subSubmitterName}
                    onChange={(e) => setSubSubmitterName(e.target.value)}
                    placeholder={t(locale, "submitterNamePlaceholder")}
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label className="text-xs leading-normal font-medium">
                    {t(locale, "phoneEmailOptional")}
                  </Label>
                  <Input
                    className="text-base sm:text-sm"
                    value={subSubmitterContact}
                    onChange={(e) => setSubSubmitterContact(e.target.value)}
                    placeholder={t(locale, "submitterContactPlaceholder")}
                  />
                </div>
              </div>
              {subType !== "SUBMISSION_TYPE_NEW_SAFETY_ZONE" && (
                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-muted-foreground select-none">
                  <input
                    type="checkbox"
                    checked={subShowContactPublic}
                    onChange={(e) => setSubShowContactPublic(e.target.checked)}
                    className="size-3.5 rounded border-border accent-emerald-600"
                  />
                  <span>{t(locale, "showContactPublic")}</span>
                </label>
              )}
            </div>
          </div>

          {/* Right Column: Fixed Map Pin Picker on Desktop (shown first on mobile) */}
          <div
            className={`order-first flex flex-col lg:order-last ${
              subMapExpanded
                ? "min-h-0 flex-1 space-y-2"
                : "space-y-2 lg:h-full lg:min-h-0 lg:space-y-2.5 lg:overflow-hidden"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-semibold sm:text-sm">
                {t(locale, "pickExactLocation")}
              </Label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const fix = await getCurrentGpsPosition({
                        highAccuracyTimeoutMs: 6000,
                        fallbackTimeoutMs: 8000,
                        fallbackMaximumAgeMs: 600_000,
                      })
                      const pt = { lat: fix.lat, lng: fix.lng }
                      handleSubMapPick(pt)
                      setSubMapFocus({ ...pt, zoom: 17 })
                    } catch (err) {
                      const key =
                        err instanceof GpsError
                          ? getGpsErrorKey(err.code)
                          : "gpsError"
                      setSubFeedback(t(locale, key))
                    }
                  }}
                >
                  <Crosshair className="mr-1.5 size-3.5" />
                  {t(locale, "useMyGps")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={subMapExpanded ? "default" : "outline"}
                  onClick={() => setSubMapExpanded((v) => !v)}
                  title={
                    subMapExpanded
                      ? t(locale, "doneShrinkMap")
                      : t(locale, "extendMap")
                  }
                  aria-label={
                    subMapExpanded
                      ? t(locale, "shrinkMap")
                      : t(locale, "extendMap")
                  }
                >
                  {subMapExpanded ? (
                    <>
                      <Minimize2 className="mr-1.5 size-3.5" />
                      <span>{t(locale, "done")}</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="mr-1.5 size-3.5" />
                      <span>{t(locale, "extend")}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5 rounded-2xl border bg-muted/30 p-2.5">
              <Label className="block text-[11px] font-medium text-muted-foreground">
                {t(locale, "suggestMapsPasteLabel")}
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  value={subLocationPaste}
                  onChange={(e) => {
                    setSubLocationPaste(e.target.value)
                    if (subLocationError) setSubLocationError(null)
                    if (subLocationMsg) setSubLocationMsg(null)
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text").trim()
                    if (pasted) {
                      setSubLocationPaste(pasted)
                      e.preventDefault()
                      void handleApplySubMapsLink(pasted)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      void handleApplySubMapsLink()
                    }
                  }}
                  placeholder={t(locale, "suggestMapsPastePlaceholder")}
                  className="h-8 flex-1 text-base sm:text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={subResolvingLocation || !subLocationPaste.trim()}
                  onClick={() => void handleApplySubMapsLink()}
                  className="h-8 shrink-0 px-2.5 text-xs"
                >
                  {subResolvingLocation ? (
                    <Loader2 className="mr-1 size-3.5 animate-spin" />
                  ) : (
                    <MapPinPlus className="mr-1 size-3.5" />
                  )}
                  {t(locale, "suggestMapsApply")}
                </Button>
              </div>
              {subResolvingLocation && (
                <p className="text-[11px] text-muted-foreground">
                  {t(locale, "suggestMapsResolving")}
                </p>
              )}
              {subLocationMsg && !subResolvingLocation && (
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {subLocationMsg}
                </p>
              )}
              {subLocationError && (
                <p className="text-[11px] text-destructive">
                  {subLocationError}
                </p>
              )}
            </div>

            <div
              className={`relative overflow-hidden rounded-2xl border ${
                subMapExpanded
                  ? "min-h-0 flex-1"
                  : "h-52.5 shrink-0 sm:h-80 lg:min-h-0 lg:flex-1"
              }`}
            >
              {gpsNotice && (
                <div className="pointer-events-auto absolute top-14 left-1/2 z-30 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-500/40 bg-background/95 px-3 py-2 text-xs text-foreground shadow-lg backdrop-blur-md">
                  <AlertTriangle className="size-4 shrink-0 text-amber-500" />
                  <span className="min-w-0 flex-1 leading-snug">
                    {gpsNotice}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGpsNotice(null)}
                    className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={t(locale, "uiClose")}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}

              <CambodiaMap
                defaultStyle={mainMapStyle}
                locale={locale}
                selectedPoint={subPoint}
                selectedCategory={
                  subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE"
                    ? "CHECKPOINT_CATEGORY_HAZARD"
                    : subCategory
                }
                selectedSafetyLevel={subSafety}
                focusTarget={subMapFocus}
                previewRadiusM={
                  subType === "SUBMISSION_TYPE_NEW_SAFETY_ZONE"
                    ? Number(subRadius)
                    : undefined
                }
                onPickLocation={handleSubMapPick}
              />
              <button
                type="button"
                onClick={() => setSubMapExpanded((v) => !v)}
                className="absolute top-2.5 right-2.5 z-20 flex size-8 cursor-pointer items-center justify-center rounded-xl border border-border bg-card/90 text-foreground shadow-md backdrop-blur-md transition hover:bg-card"
                title={
                  subMapExpanded
                    ? t(locale, "shrinkMap")
                    : t(locale, "extendMap")
                }
                aria-label={
                  subMapExpanded
                    ? t(locale, "shrinkMap")
                    : t(locale, "extendMap")
                }
              >
                {subMapExpanded ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  {t(locale, "latitude")}
                </Label>
                <Input
                  type="number"
                  step="0.0001"
                  value={subPoint.lat}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value)
                    if (Number.isFinite(val)) {
                      const next = { ...subPoint, lat: val }
                      setSubPoint(next)
                      setSubProvince(
                        inferProvinceFromCoords(next.lng, next.lat)
                      )
                    }
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  {t(locale, "longitude")}
                </Label>
                <Input
                  type="number"
                  step="0.0001"
                  value={subPoint.lng}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value)
                    if (Number.isFinite(val)) {
                      const next = { ...subPoint, lng: val }
                      setSubPoint(next)
                      setSubProvince(
                        inferProvinceFromCoords(next.lng, next.lat)
                      )
                    }
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {!isPointInCambodia(subPoint.lng, subPoint.lat) && (
          <Alert variant="destructive" className="mt-3 rounded-2xl">
            <AlertDescription className="text-xs">
              {t(locale, "outsideCambodia", {
                lat: subPoint.lat.toFixed(5),
                lng: subPoint.lng.toFixed(5),
              })}
            </AlertDescription>
          </Alert>
        )}

        {subFeedback && (
          <Alert className="mt-3 rounded-2xl">
            <AlertDescription className="text-xs">
              {subFeedback}
            </AlertDescription>
          </Alert>
        )}
      </ResponsiveModal>

      {/* Quick Account / Guest Sign-In Dialog */}
      <Dialog open={authDialogOpen} onOpenChange={setAuthDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {authMode === "register"
                ? t(locale, "createAccount")
                : t(locale, "signIn")}
            </DialogTitle>
            <DialogDescription>{t(locale, "authDialogDesc")}</DialogDescription>
          </DialogHeader>

          <Tabs
            value={authMode}
            onValueChange={(v) => {
              setAuthError(null)
              resetPhoneOtpState()
              setAuthMode(v as "register" | "login")
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="register">
                {t(locale, "createAccount")}
              </TabsTrigger>
              <TabsTrigger value="login">{t(locale, "signIn")}</TabsTrigger>
            </TabsList>

            {authError && (
              <Alert variant="destructive" className="mt-3 rounded-2xl py-2">
                <AlertDescription className="text-xs">
                  {authError}
                </AlertDescription>
              </Alert>
            )}

            {authMode === "register" ? (
              <div className="mt-4 space-y-3">
                <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-emerald-700 dark:text-emerald-300">
                  {t(locale, "registerVerifyHint")}
                </p>

                <Button
                  type="button"
                  className="w-full"
                  disabled={authBusy || !isFirebaseConfigured}
                  title={
                    isFirebaseConfigured
                      ? t(locale, "verifyWithGoogle")
                      : t(locale, "configureFirebase")
                  }
                  onClick={handleGoogleSignIn}
                >
                  <ShieldCheck className="mr-1.5 size-4" />
                  {t(locale, "verifyWithGoogle")}
                </Button>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>{t(locale, "or")}</span>
                  <Separator className="flex-1" />
                </div>

                {!phoneConfirmation ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleSendPhoneOtp("explorer-phone-recaptcha")
                    }}
                    className="space-y-2.5"
                  >
                    <div className="space-y-1">
                      <Label htmlFor="auth-name">{t(locale, "yourName")}</Label>
                      <Input
                        id="auth-name"
                        placeholder={t(locale, "yourNamePlaceholder")}
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="auth-phone">
                        {t(locale, "phoneNumber")}
                      </Label>
                      <Input
                        id="auth-phone"
                        type="tel"
                        required
                        placeholder={t(locale, "phonePlaceholder")}
                        value={authPhone}
                        onChange={(e) => setAuthPhone(e.target.value)}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="outline"
                      className="w-full"
                      disabled={
                        authBusy || !isFirebaseConfigured || !authPhone.trim()
                      }
                    >
                      <Phone className="mr-1.5 size-4" />
                      {authBusy
                        ? t(locale, "sendingOtp")
                        : t(locale, "sendOtpCode")}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyPhoneOtp} className="space-y-2.5">
                    <p className="text-xs text-muted-foreground">
                      {t(locale, "otpSentHint")}{" "}
                      <span className="font-semibold text-foreground">
                        {phoneOtpSentTo}
                      </span>
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="auth-otp">{t(locale, "otpCode")}</Label>
                      <Input
                        id="auth-otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        placeholder={t(locale, "otpPlaceholder")}
                        value={authOtp}
                        onChange={(e) =>
                          setAuthOtp(
                            e.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                      />
                    </div>
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={authBusy || authOtp.length < 6}
                    >
                      <ShieldCheck className="mr-1.5 size-4" />
                      {authBusy
                        ? t(locale, "pleaseWait")
                        : t(locale, "verifyAndCreate")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs"
                      disabled={authBusy}
                      onClick={resetPhoneOtpState}
                    >
                      {t(locale, "changePhoneNumber")}
                    </Button>
                  </form>
                )}

                <div id="explorer-phone-recaptcha" />
              </div>
            ) : (
              <form
                onSubmit={handleDirectAuthSubmit}
                className="mt-4 space-y-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="auth-email">{t(locale, "email")}</Label>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    placeholder={t(locale, "emailPlaceholder")}
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="auth-password">{t(locale, "password")}</Label>
                  <Input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    placeholder={t(locale, "passwordPlaceholder")}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={authBusy}>
                  <LogIn className="mr-1.5 size-4" />
                  {authBusy ? t(locale, "pleaseWait") : t(locale, "signIn")}
                </Button>
              </form>
            )}
          </Tabs>

          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Separator className="flex-1" />
              <span>{t(locale, "or")}</span>
              <Separator className="flex-1" />
            </div>
            {authMode === "login" && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={authBusy || !isFirebaseConfigured}
                title={
                  isFirebaseConfigured
                    ? t(locale, "verifyWithGoogle")
                    : t(locale, "configureFirebase")
                }
                onClick={handleGoogleSignIn}
              >
                {t(locale, "verifyWithGoogle")}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={authBusy}
              onClick={handleGuestSignIn}
            >
              <Users className="mr-1.5 size-4" />
              {t(locale, "continueAsGuest")}
            </Button>
            {!isFirebaseConfigured && (
              <p className="text-center text-[11px] text-muted-foreground">
                {t(locale, "firebaseNote")}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Account Profile & Social Link Dialog */}
      <Dialog open={profileDialogOpen} onOpenChange={setProfileDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(locale, "yourAccount")}</DialogTitle>
            <DialogDescription>
              {t(locale, "profileDialogDesc")}
            </DialogDescription>
          </DialogHeader>

          {me && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3.5">
                {me.avatar_url ? (
                  <img
                    src={me.avatar_url}
                    alt={me.display_name}
                    className="size-12 rounded-full border object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-base font-bold text-primary">
                    {(me.display_name || "U").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">{me.display_name}</p>
                    <Badge variant="secondary" className="text-[10px]">
                      {me.email.endsWith("@guest.dengler.local")
                        ? t(locale, "guest")
                        : enumLabel(me.role, locale)}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {me.email}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      {t(locale, "myCheckpoints")}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {userCheckpoints.length} {t(locale, "checkpoints")}
                      {pendingCount > 0
                        ? ` · ${pendingCount} ${t(locale, "pendingSyncCount")}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 rounded-full px-2.5 text-[11px]"
                    disabled={syncing || !isOnline}
                    onClick={() => void syncNow()}
                  >
                    <RefreshCw
                      className={`mr-1 size-3 ${syncing ? "animate-spin" : ""}`}
                    />
                    {syncing
                      ? t(locale, "syncingCheckpoints")
                      : t(locale, "syncMyCheckpoints")}
                  </Button>
                </div>
                {lastSyncedAt && (
                  <p className="text-[10.5px] text-muted-foreground">
                    {t(locale, "lastSynced")}:{" "}
                    {formatRelativeSyncTime(lastSyncedAt, locale)}
                  </p>
                )}
                {lastSyncError && (
                  <p className="text-[10.5px] text-destructive">
                    {lastSyncError === "photo_upload_failed"
                      ? t(locale, "photoUploadFailed")
                      : lastSyncError}
                  </p>
                )}
              </div>

              {authError && (
                <Alert variant="destructive" className="rounded-2xl py-2">
                  <AlertDescription className="text-xs">
                    {authError}
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t(locale, "connectSocialProfile")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={authBusy || !isFirebaseConfigured}
                    onClick={handleGoogleSignIn}
                  >
                    {t(locale, "linkGoogle")}
                  </Button>
                  <Button
                    type="button"
                    variant={profilePhoneOpen ? "secondary" : "outline"}
                    disabled={authBusy || !isFirebaseConfigured}
                    onClick={() => {
                      setAuthError(null)
                      resetPhoneOtpState()
                      setProfilePhoneOpen((v) => !v)
                    }}
                  >
                    <Phone className="mr-1.5 size-3.5" />
                    {t(locale, "linkPhone")}
                  </Button>
                </div>
                {profilePhoneOpen && (
                  <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
                    {!phoneConfirmation ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          void handleSendPhoneOtp("profile-phone-recaptcha")
                        }}
                        className="space-y-2"
                      >
                        <Input
                          type="tel"
                          required
                          placeholder={t(locale, "phonePlaceholder")}
                          value={authPhone}
                          onChange={(e) => setAuthPhone(e.target.value)}
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="w-full"
                          disabled={authBusy || !authPhone.trim()}
                        >
                          {authBusy
                            ? t(locale, "sendingOtp")
                            : t(locale, "sendOtpCode")}
                        </Button>
                      </form>
                    ) : (
                      <form
                        onSubmit={handleVerifyPhoneOtp}
                        className="space-y-2"
                      >
                        <p className="text-[11px] text-muted-foreground">
                          {t(locale, "otpSentHint")}{" "}
                          <span className="font-semibold text-foreground">
                            {phoneOtpSentTo}
                          </span>
                        </p>
                        <Input
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          placeholder={t(locale, "otpPlaceholder")}
                          value={authOtp}
                          onChange={(e) =>
                            setAuthOtp(
                              e.target.value.replace(/\D/g, "").slice(0, 6)
                            )
                          }
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="w-full"
                          disabled={authBusy || authOtp.length < 6}
                        >
                          {authBusy
                            ? t(locale, "pleaseWait")
                            : t(locale, "verifyAndCreate")}
                        </Button>
                      </form>
                    )}
                    <div id="profile-phone-recaptcha" />
                  </div>
                )}
                {!isFirebaseConfigured && (
                  <p className="text-[11px] text-muted-foreground">
                    {t(locale, "firebaseLinkNote")}
                  </p>
                )}
              </div>

              {me.email.endsWith("@guest.dengler.local") && (
                <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    {t(locale, "guestDeviceSaved")}
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      setProfileDialogOpen(false)
                      setAuthMode("register")
                      setAuthDialogOpen(true)
                    }}
                  >
                    <UserPlus className="mr-1.5 size-4" />
                    {t(locale, "createFullAccount")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      setProfileDialogOpen(false)
                      setAuthMode("login")
                      setAuthDialogOpen(true)
                    }}
                  >
                    <LogIn className="mr-1.5 size-4" />
                    {t(locale, "comboExistingAccount")}
                  </Button>
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={authBusy}
                  onClick={async () => {
                    await handleSignOut()
                    setProfileDialogOpen(false)
                  }}
                >
                  <LogOut className="mr-1.5 size-4" />
                  {t(locale, "signOut")}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Unplayable Social / Reels Link Popup */}
      <Dialog
        open={Boolean(socialPopupAlert)}
        onOpenChange={(open) => {
          if (!open) setSocialPopupAlert(null)
        }}
      >
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{t(locale, "socialPopupTitle")}</span>
            </DialogTitle>
            <DialogDescription>
              {t(locale, "socialPopupHint")}
            </DialogDescription>
          </DialogHeader>

          {socialPopupAlert && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">
                {socialPopupAlert.reason}
              </div>

              {socialPopupAlert.blockedUrl && (
                <div className="rounded-xl border bg-muted/50 px-3 py-2 text-[11px] break-all text-muted-foreground">
                  {socialPopupAlert.blockedUrl}
                </div>
              )}

              <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
                <p className="font-semibold text-foreground">
                  {t(locale, "socialExampleLabel")} (
                  {socialPopupAlert.platform === "youtube"
                    ? "YouTube"
                    : socialPopupAlert.platform === "tiktok"
                      ? "TikTok"
                      : "Facebook"}
                  ):
                </p>
                <p className="mt-1 font-mono text-[11px] break-all text-muted-foreground">
                  {getSocialLinkExample(socialPopupAlert.platform)}
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              className="w-full rounded-full sm:w-auto"
              onClick={() => setSocialPopupAlert(null)}
            >
              {t(locale, "socialClearAndClose")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Directions Chooser Dialog (On This Web or External Map Apps, One Time or Always) */}
      <Dialog
        open={directionsDialogOpen}
        onOpenChange={setDirectionsDialogOpen}
      >
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(locale, "chooseDirectionsTitle")}</DialogTitle>
            <DialogDescription>
              {t(locale, "chooseDirectionsDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setDirectionsAlways(false)}
              className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                !directionsAlways
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(locale, "dirOneTime")}
            </button>
            <button
              type="button"
              onClick={() => setDirectionsAlways(true)}
              className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                directionsAlways
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(locale, "dirAlways")}
            </button>
          </div>

          <div className="space-y-2">
            {/* Temporarily disabled in-app OSRM live street routing; users redirect to Google Maps / Apple Maps / Waze / OSM
            <Button
              type="button"
              className="h-auto w-full justify-between rounded-2xl px-4 py-3 text-left"
              onClick={() => handleSelectDirectionProvider("web")}
            >
              <div>
                <div className="text-sm font-semibold">{t(locale, "dirOnThisWeb")}</div>
                <div className="text-[11px] font-normal opacity-85">{t(locale, "dirOnThisWebSub")}</div>
              </div>
              <Navigation className="size-4 shrink-0" />
            </Button>
            */}

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="justify-between rounded-2xl"
                onClick={() => handleSelectDirectionProvider("google")}
              >
                <span>{t(locale, "dirGoogleMaps")}</span>
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="justify-between rounded-2xl"
                onClick={() => handleSelectDirectionProvider("apple")}
              >
                <span>{t(locale, "dirAppleMaps")}</span>
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="justify-between rounded-2xl"
                onClick={() => handleSelectDirectionProvider("waze")}
              >
                <span>{t(locale, "dirWaze")}</span>
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="justify-between rounded-2xl"
                onClick={() => handleSelectDirectionProvider("osm")}
              >
                <span>{t(locale, "dirOpenStreetMap")}</span>
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {reelsOpen && (
        <Suspense fallback={null}>
          <PopularReelsFeed
            open={reelsOpen}
            initialCheckpointId={reelsInitialId}
            initialCheckpoint={
              reelsInitialId
                ? (bundle?.checkpoints.find((c) => c.id === reelsInitialId) ??
                  null)
                : null
            }
            locale={locale}
            userCoords={activeRoute?.origin ?? null}
            bookmarkedIds={new Set(bookmarks)}
            isSignedIn={Boolean(me)}
            onClose={() => setReelsOpen(false)}
            onSelectOnMap={(cp) => {
              setSelectedCheckpoint(cp)
              setFocusTarget({
                lng: cp.location.lng,
                lat: cp.location.lat,
                zoom: SELECTED_POINT_ZOOM,
              })
              setMobileView("map")
            }}
            onNavigateToPlace={(cp) => {
              setSelectedCheckpoint(cp)
              setMobileView("map")
              void runDirections("web", cp)
            }}
            onToggleBookmark={toggleBookmark}
            onRequireAuth={() => {
              setAuthError(null)
              setAuthMode("login")
              setAuthDialogOpen(true)
            }}
          />
        </Suspense>
      )}

      {personalNotice && (
        <div className="pointer-events-none fixed top-[max(4.25rem,calc(env(safe-area-inset-top)+3.25rem))] left-1/2 z-60 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 px-2">
          <div className="rounded-full border border-violet-500/30 bg-background/95 px-3.5 py-1.5 text-center text-xs font-medium shadow-lg backdrop-blur-md">
            {personalNotice}
          </div>
        </div>
      )}

      <MyCheckpointDialog
        open={myDialogOpen}
        onOpenChange={(open) => {
          setMyDialogOpen(open)
          if (!open) setEditingMyCheckpointId(null)
        }}
        locale={locale}
        editing={editingMyCheckpoint}
        initialPoint={myDialogSeedPoint}
        mapStyle={mainMapStyle}
        onSave={upsert}
        onSaved={handleMyCheckpointSaved}
      />

      <OfflineMapDialog
        open={offlineDialogOpen}
        onOpenChange={setOfflineDialogOpen}
        locale={locale}
        activeStyle={mainMapStyle}
        getCurrentView={() => mainMapViewRef.current}
        onFocusArea={(center, zoom) => {
          setFocusTarget({ lng: center.lng, lat: center.lat, zoom: zoom ?? 12 })
          setMobileView("map")
        }}
        onAreasChanged={() => {
          void loadOfflineAreas().then((rows) =>
            setSavedOfflineAreasCount(rows.length)
          )
        }}
      />

      <Dialog
        open={Boolean(pendingDeleteMyCheckpoint)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteMyCheckpoint(null)
        }}
      >
        <DialogContent className="w-[calc(100%-1rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(locale, "deleteMyCheckpointConfirm")}</DialogTitle>
            <DialogDescription>
              {pendingDeleteMyCheckpoint?.name && (
                <span className="font-medium text-foreground">
                  {pendingDeleteMyCheckpoint.name}.{" "}
                </span>
              )}
              {t(locale, "deleteMyCheckpointConfirmDesc")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setPendingDeleteMyCheckpoint(null)}
            >
              {t(locale, "cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              onClick={() => void handleConfirmDeleteMyCheckpoint()}
            >
              {t(locale, "delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
