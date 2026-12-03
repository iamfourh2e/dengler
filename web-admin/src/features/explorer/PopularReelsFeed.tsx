import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eye,
  Flame,
  Heart,
  MapPin,
  MessageCircle,
  Navigation,
  Send,
  Share2,
  X,
} from "lucide-react"
import { API_BASE, api } from "@/api/client"
import {
  useCheckpointComments,
  useCreateCheckpointComment,
  usePopularFeed,
  useTogglePopularLike,
} from "@/api/queries"
import {
  CATEGORIES,
  PROVINCES,
  formatEnumLabel,
  localize,
  type Checkpoint,
  type Locale,
  type PopularFeedItem,
  type PopularFeedTab,
  type Province,
} from "@/api/types"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { Button } from "@/components/ui/button"
import { CATEGORY_COLORS } from "@/lib/category-icons"
import { t } from "@/lib/i18n"

interface PopularReelsFeedProps {
  open: boolean
  initialCheckpointId?: string | null
  locale: Locale
  userCoords: { lng: number; lat: number } | null
  bookmarkedIds: Set<string>
  isSignedIn: boolean
  canInstallPwa: boolean
  isIosSafari: boolean
  onInstallPwa: () => void
  onClose: () => void
  onSelectOnMap: (cp: Checkpoint) => void
  onNavigateToPlace: (cp: Checkpoint) => void
  onToggleBookmark: (checkpointId: string) => void
  onRequireAuth: () => void
}

function resolvePhotoUrl(url: string): string {
  if (!url) return ""
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url
  }
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`
  return String(n)
}

function formatDistanceLabel(meters?: number): string | null {
  if (meters === undefined || !Number.isFinite(meters)) return null
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

interface ReelSlideProps {
  item: PopularFeedItem
  isActive: boolean
  locale: Locale
  isBookmarked: boolean
  likedOverride?: { liked: boolean; likeCount: number }
  onToggleLike: (cp: Checkpoint, currentlyLiked: boolean, currentCount: number) => void
  onOpenComments: (cp: Checkpoint) => void
  onToggleBookmark: (checkpointId: string) => void
  onShare: (cp: Checkpoint) => void
  onViewOnMap: (cp: Checkpoint) => void
  onNavigate: (cp: Checkpoint) => void
}

function ReelSlide({
  item,
  isActive,
  locale,
  isBookmarked,
  likedOverride,
  onToggleLike,
  onOpenComments,
  onToggleBookmark,
  onShare,
  onViewOnMap,
  onNavigate,
}: ReelSlideProps) {
  const { checkpoint: cp, stats } = item
  const photos = useMemo(() => (cp.photos ?? []).map((p) => resolvePhotoUrl(p.url)).filter(Boolean), [cp.photos])
  const [photoIdx, setPhotoIdx] = useState(0)
  const [paused, setPaused] = useState(false)

  const activePhotoIdx = photos.length > 0 ? photoIdx % photos.length : 0

  useEffect(() => {
    if (!isActive || photos.length <= 1 || paused) return
    const timer = window.setInterval(() => {
      setPhotoIdx((prev) => (prev + 1) % photos.length)
    }, 4200)
    return () => window.clearInterval(timer)
  }, [isActive, paused, photos.length])

  const isLiked = likedOverride ? likedOverride.liked : stats.is_liked
  const likeCount = likedOverride ? likedOverride.likeCount : stats.like_count

  const provinceObj = PROVINCES.find((p) => p.value === cp.province)
  const provinceLabel = provinceObj
    ? locale === "km"
      ? provinceObj.km
      : provinceObj.label
    : formatEnumLabel(cp.province)

  const categoryObj = CATEGORIES.find((c) => c.value === cp.category)
  const categoryLabel = categoryObj
    ? locale === "km"
      ? categoryObj.km
      : categoryObj.label
    : formatEnumLabel(cp.category)

  const accentColor = CATEGORY_COLORS[cp.category] ?? "#2563eb"
  const distLabel = formatDistanceLabel(stats.distance_m)
  const summaryText = localize(cp.notes, locale) || localize(cp.safety.summary, locale)

  return (
    <section
      data-checkpoint-id={cp.id}
      className="relative flex h-[100dvh] w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-zinc-950"
    >
      {/* Centered 9:16 theatre stage on desktop, full-bleed on mobile */}
      <div
        className="relative h-full w-full overflow-hidden bg-zinc-950 md:max-w-[460px] md:rounded-2xl md:border md:border-white/10 md:shadow-2xl"
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
        onPointerCancel={() => setPaused(false)}
      >
        {/* Background photo or atmospheric category backdrop */}
        {photos.length > 0 ? (
          <>
            <img
              key={`${cp.id}-${activePhotoIdx}`}
              src={photos[activePhotoIdx]}
              alt={localize(cp.name, locale)}
              className={`h-full w-full object-cover transition-transform duration-[4200ms] ease-out ${
                isActive && !paused ? "scale-105" : "scale-100"
              }`}
              loading="eager"
            />
            {/* Tap left/right zones for prev/next photo */}
            {photos.length > 1 && (
              <div className="absolute inset-0 z-10 flex">
                <button
                  type="button"
                  aria-label="Previous photo"
                  className="h-full w-1/3 cursor-pointer bg-transparent"
                  onClick={(e) => {
                    e.stopPropagation()
                    setPhotoIdx((prev) => (prev - 1 + photos.length) % photos.length)
                  }}
                />
                <div className="h-full w-1/3" />
                <button
                  type="button"
                  aria-label="Next photo"
                  className="h-full w-1/3 cursor-pointer bg-transparent"
                  onClick={(e) => {
                    e.stopPropagation()
                    setPhotoIdx((prev) => (prev + 1) % photos.length)
                  }}
                />
              </div>
            )}
          </>
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center px-8 text-center"
            style={{
              background: `radial-gradient(circle at 30% 25%, ${accentColor}55, transparent 60%), linear-gradient(160deg, #09090b 0%, #18181b 55%, ${accentColor}33 100%)`,
            }}
          >
            <div
              className="mb-4 flex size-20 items-center justify-center rounded-3xl border border-white/20 shadow-2xl"
              style={{ backgroundColor: `${accentColor}40` }}
            >
              <Compass className="size-10 text-white" />
            </div>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-md">
              {categoryLabel}
            </span>
            <p className="mt-4 text-xl font-bold text-white">{localize(cp.name, locale)}</p>
            <p className="mt-1 text-xs text-white/65">
              {cp.location.lat.toFixed(4)}, {cp.location.lng.toFixed(4)}
            </p>
          </div>
        )}

        {/* Top & bottom readability gradients */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-black/75 via-black/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-72 bg-gradient-to-t from-black/90 via-black/50 to-transparent" />

        {/* Multi-photo Stories progress bars */}
        {photos.length > 1 && (
          <div className="pointer-events-none absolute inset-x-3 top-14 z-20 flex gap-1.5 sm:top-16">
            {photos.map((url, idx) => (
              <div key={`${cp.id}-bar-${url}-${idx}`} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
                <div
                  className={`h-full rounded-full bg-white transition-all ${
                    idx < activePhotoIdx
                      ? "w-full duration-150"
                      : idx === activePhotoIdx
                        ? "w-full duration-[4200ms] ease-linear"
                        : "w-0 duration-0"
                  }`}
                />
              </div>
            ))}
          </div>
        )}

        {/* Right vertical action rail (TikTok / Reels style) */}
        <div className="absolute right-3 bottom-24 z-30 flex flex-col items-center gap-4 sm:bottom-20">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleLike(cp, isLiked, likeCount)
            }}
            className="flex flex-col items-center gap-1 text-white transition active:scale-90"
            aria-label={t(locale, "likes")}
          >
            <span
              className={`flex size-11 items-center justify-center rounded-full backdrop-blur-md transition ${
                isLiked ? "bg-rose-500 text-white shadow-lg shadow-rose-500/40" : "bg-black/45 text-white hover:bg-black/65"
              }`}
            >
              <Heart className={`size-5 ${isLiked ? "fill-current" : ""}`} />
            </span>
            <span className="text-[11px] font-semibold drop-shadow">{formatCompactCount(likeCount)}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenComments(cp)
            }}
            className="flex flex-col items-center gap-1 text-white transition active:scale-90"
            aria-label={t(locale, "commentsTitle")}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65">
              <MessageCircle className="size-5" />
            </span>
            <span className="text-[11px] font-semibold drop-shadow">{t(locale, "commentsTitle")}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleBookmark(cp.id)
            }}
            className="flex flex-col items-center gap-1 text-white transition active:scale-90"
            aria-label={t(locale, "save")}
          >
            <span
              className={`flex size-11 items-center justify-center rounded-full backdrop-blur-md transition ${
                isBookmarked ? "bg-amber-500 text-white shadow-lg shadow-amber-500/35" : "bg-black/45 text-white hover:bg-black/65"
              }`}
            >
              <Bookmark className={`size-5 ${isBookmarked ? "fill-current" : ""}`} />
            </span>
            <span className="text-[11px] font-semibold drop-shadow">{t(locale, "save")}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onShare(cp)
            }}
            className="flex flex-col items-center gap-1 text-white transition active:scale-90"
            aria-label={t(locale, "sharePlace")}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65">
              <Share2 className="size-5" />
            </span>
            <span className="text-[11px] font-semibold drop-shadow">{t(locale, "sharePlace")}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onNavigate(cp)
            }}
            className="flex flex-col items-center gap-1 text-white transition active:scale-90"
            aria-label={t(locale, "goNow")}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/45 ring-2 ring-white/40 transition hover:bg-blue-500">
              <Navigation className="size-5 fill-current" />
            </span>
            <span className="text-[11px] font-bold drop-shadow">{t(locale, "goNow")}</span>
          </button>
        </div>

        {/* Bottom-left checkpoint info overlay */}
        <div className="absolute right-20 bottom-6 left-4 z-30 space-y-2 pb-[env(safe-area-inset-bottom)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <SafetyBadge level={cp.safety.status} isStale={cp.safety.is_stale} locale={locale} />
            {distLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                <MapPin className="size-3 text-sky-400" />
                {distLabel}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md">
              <Eye className="size-3 text-white/75" />
              {formatCompactCount(stats.view_count)}
            </span>
          </div>

          <div>
            <h2 className="text-xl font-bold leading-tight text-white drop-shadow-md">
              {localize(cp.name, locale)}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-white/80 drop-shadow">
              {provinceLabel} · {categoryLabel}
            </p>
          </div>

          {summaryText && (
            <p className="line-clamp-2 text-xs leading-relaxed text-white/85 drop-shadow">
              {summaryText}
            </p>
          )}

          <div className="flex items-center gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8 rounded-full bg-white/90 px-3.5 text-xs font-semibold text-zinc-900 hover:bg-white"
              onClick={(e) => {
                e.stopPropagation()
                onViewOnMap(cp)
              }}
            >
              <MapPin className="mr-1.5 size-3.5 text-blue-600" />
              {t(locale, "viewOnMap")}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function PopularReelsFeed({
  open,
  initialCheckpointId,
  locale,
  userCoords,
  bookmarkedIds,
  isSignedIn,
  canInstallPwa,
  isIosSafari,
  onInstallPwa,
  onClose,
  onSelectOnMap,
  onNavigateToPlace,
  onToggleBookmark,
  onRequireAuth,
}: PopularReelsFeedProps) {
  const [tab, setTab] = useState<PopularFeedTab>("trending")
  const [selectedProvince, setSelectedProvince] = useState<Province | "ALL">("ALL")
  const [activeIndex, setActiveIndex] = useState(0)
  const [likeOverrides, setLikeOverrides] = useState<Record<string, { liked: boolean; likeCount: number }>>({})
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [commentTarget, setCommentTarget] = useState<Checkpoint | null>(null)
  const [commentDraft, setCommentDraft] = useState("")

  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const viewedIdsRef = useRef<Set<string>>(new Set())

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = usePopularFeed({
    tab,
    province: tab === "province" && selectedProvince !== "ALL" ? selectedProvince : undefined,
    lat: userCoords?.lat,
    lng: userCoords?.lng,
    limit: 10,
    enabled: open,
  })

  const toggleLikeMutation = useTogglePopularLike()
  const { data: comments = [] } = useCheckpointComments(commentTarget?.id)
  const createComment = useCreateCheckpointComment()

  const items = useMemo(() => {
    const flat = data?.pages.flatMap((p) => p.items) ?? []
    if (!initialCheckpointId) return flat
    const idx = flat.findIndex((it) => it.checkpoint.id === initialCheckpointId)
    if (idx <= 0) return flat
    return [flat[idx], ...flat.slice(0, idx), ...flat.slice(idx + 1)]
  }, [data?.pages, initialCheckpointId])

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr))
    }, 2800)
  }, [])

  // Preload next 2 slides' primary images
  useEffect(() => {
    if (!open || items.length === 0) return
    for (let offset = 1; offset <= 2; offset++) {
      const next = items[activeIndex + offset]
      const firstUrl = next?.checkpoint.photos?.[0]?.url
      if (firstUrl) {
        const img = new Image()
        img.src = resolvePhotoUrl(firstUrl)
      }
    }
  }, [activeIndex, items, open])

  // Track active slide via IntersectionObserver + record view + paginate
  useEffect(() => {
    if (!open || !scrollContainerRef.current) return
    const root = scrollContainerRef.current
    const sections = Array.from(root.querySelectorAll<HTMLElement>("section[data-checkpoint-id]"))
    if (sections.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = entry.target.getAttribute("data-checkpoint-id")
            const idx = sections.indexOf(entry.target as HTMLElement)
            if (idx >= 0) {
              setActiveIndex(idx)
              if (idx >= items.length - 2 && hasNextPage && !isFetchingNextPage) {
                void fetchNextPage()
              }
            }
            if (id && !viewedIdsRef.current.has(id)) {
              viewedIdsRef.current.add(id)
              void api.recordPopularView(id).catch(() => {})
            }
          }
        }
      },
      { root, threshold: 0.6 }
    )

    sections.forEach((sec) => observer.observe(sec))
    return () => observer.disconnect()
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, items.length, open])

  const scrollToSlide = useCallback((idx: number) => {
    const root = scrollContainerRef.current
    if (!root) return
    const clamped = Math.max(0, Math.min(idx, items.length - 1))
    root.scrollTo({ top: clamped * root.clientHeight, behavior: "smooth" })
  }, [items.length])

  // Keyboard navigation (ArrowUp/ArrowDown/Escape)
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (commentTarget) {
        if (e.key === "Escape") setCommentTarget(null)
        return
      }
      if (e.key === "Escape") onClose()
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault()
        scrollToSlide(activeIndex + 1)
      }
      if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault()
        scrollToSlide(activeIndex - 1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [activeIndex, commentTarget, onClose, open, scrollToSlide])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 bg-black text-white">
      {/* Top Floating Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-40 flex flex-col gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            className="pointer-events-auto size-9 rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/75 hover:text-white"
            aria-label="Back to map"
          >
            <ArrowLeft className="size-4" />
          </Button>

          {/* Feed Tabs: Trending | Nearby | Province */}
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/50 p-1 backdrop-blur-md">
            {(
              [
                { id: "trending", label: t(locale, "trendingNow"), icon: Flame },
                { id: "nearby", label: t(locale, "nearbyPlaces"), icon: MapPin },
                { id: "province", label: t(locale, "byProvince"), icon: Compass },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id)
                  setActiveIndex(0)
                  scrollContainerRef.current?.scrollTo({ top: 0 })
                }}
                className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  tab === id ? "bg-white text-zinc-950 shadow" : "text-white/80 hover:text-white"
                }`}
              >
                <Icon className={`size-3 ${id === "trending" && tab === id ? "text-orange-500" : ""}`} />
                {label}
              </button>
            ))}
          </div>

          {/* PWA Add-to-Home-Screen Pill */}
          {(canInstallPwa || isIosSafari) ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (canInstallPwa) {
                  onInstallPwa()
                } else {
                  showToast(t(locale, "installAppIosHint"))
                }
              }}
              className="pointer-events-auto h-8 rounded-full bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-500"
            >
              <Download className="mr-1 size-3" />
              <span className="hidden sm:inline">{t(locale, "installApp")}</span>
            </Button>
          ) : (
            <div className="w-9" />
          )}
        </div>

        {/* Province filter pills when Province tab is active */}
        {tab === "province" && (
          <div className="pointer-events-auto flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedProvince("ALL")}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                selectedProvince === "ALL" ? "bg-blue-600 text-white" : "bg-black/50 text-white/80"
              }`}
            >
              {t(locale, "allProvinces")}
            </button>
            {PROVINCES.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setSelectedProvince(p.value)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                  selectedProvince === p.value ? "bg-blue-600 text-white" : "bg-black/50 text-white/80"
                }`}
              >
                {locale === "km" ? p.km : p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Desktop Up / Down Quick Buttons */}
      <div className="pointer-events-none fixed right-6 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 md:flex">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={activeIndex <= 0}
          onClick={() => scrollToSlide(activeIndex - 1)}
          className="pointer-events-auto size-11 rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 disabled:opacity-30"
          aria-label="Previous place"
        >
          <ChevronUp className="size-5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={activeIndex >= items.length - 1}
          onClick={() => scrollToSlide(activeIndex + 1)}
          className="pointer-events-auto size-11 rounded-full bg-white/15 text-white backdrop-blur-md hover:bg-white/25 disabled:opacity-30"
          aria-label="Next place"
        >
          <ChevronDown className="size-5" />
        </Button>
      </div>

      {/* Vertical Snap Scroll Feed */}
      <div
        ref={scrollContainerRef}
        className="h-[100dvh] w-full snap-y snap-mandatory overflow-y-auto scroll-smooth"
      >
        {isLoading && items.length === 0 ? (
          <div className="flex h-[100dvh] items-center justify-center text-sm text-white/75">
            {t(locale, "loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 px-6 text-center">
            <Compass className="size-10 text-white/50" />
            <p className="text-sm text-white/75">{t(locale, "noCheckpoints")}</p>
          </div>
        ) : (
          items.map((item, idx) => (
            <ReelSlide
              key={item.checkpoint.id}
              item={item}
              isActive={idx === activeIndex}
              locale={locale}
              isBookmarked={bookmarkedIds.has(item.checkpoint.id)}
              likedOverride={likeOverrides[item.checkpoint.id]}
              onToggleLike={(cp, currentlyLiked, currentCount) => {
                if (!isSignedIn) {
                  showToast(t(locale, "signInToLike"))
                  onRequireAuth()
                  return
                }
                const optimisticLiked = !currentlyLiked
                const optimisticCount = Math.max(0, currentCount + (optimisticLiked ? 1 : -1))
                setLikeOverrides((prev) => ({
                  ...prev,
                  [cp.id]: { liked: optimisticLiked, likeCount: optimisticCount },
                }))
                toggleLikeMutation.mutate(cp.id, {
                  onSuccess: (res) => {
                    setLikeOverrides((prev) => ({
                      ...prev,
                      [cp.id]: { liked: res.liked, likeCount: res.like_count },
                    }))
                  },
                  onError: () => {
                    setLikeOverrides((prev) => ({
                      ...prev,
                      [cp.id]: { liked: currentlyLiked, likeCount: currentCount },
                    }))
                  },
                })
              }}
              onOpenComments={(cp) => setCommentTarget(cp)}
              onToggleBookmark={onToggleBookmark}
              onShare={(cp) => {
                const shareUrl = `${window.location.origin}/?place=${encodeURIComponent(cp.id)}`
                if (navigator.share) {
                  void navigator.share({
                    title: localize(cp.name, locale),
                    text: localize(cp.notes, locale) || localize(cp.safety.summary, locale),
                    url: shareUrl,
                  }).catch(() => {})
                } else if (navigator.clipboard) {
                  void navigator.clipboard.writeText(shareUrl).then(() => {
                    showToast(t(locale, "linkCopied"))
                  })
                }
              }}
              onViewOnMap={(cp) => {
                onSelectOnMap(cp)
                onClose()
              }}
              onNavigate={(cp) => {
                void api.recordPopularNavStart(cp.id).catch(() => {})
                onNavigateToPlace(cp)
                onClose()
              }}
            />
          ))
        )}
      </div>

      {/* Inline Slide-Up Comments Sheet */}
      {commentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs"
          onClick={() => setCommentTarget(null)}
        >
          <div
            className="flex max-h-[72dvh] w-full flex-col rounded-t-2xl bg-background text-foreground shadow-2xl md:max-w-[460px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <p className="text-sm font-semibold">{t(locale, "commentsTitle")}</p>
                <p className="text-xs text-muted-foreground">{localize(commentTarget.name, locale)}</p>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => setCommentTarget(null)}
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {comments.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">{t(locale, "noCommentsYet")}</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="rounded-xl border bg-muted/30 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">{c.user_name}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(c.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed">{c.content}</p>
                  </div>
                ))
              )}
            </div>

            <form
              className="flex items-center gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              onSubmit={(e) => {
                e.preventDefault()
                const trimmed = commentDraft.trim()
                if (!trimmed || !commentTarget) return
                if (!isSignedIn) {
                  onRequireAuth()
                  return
                }
                createComment.mutate(
                  { checkpointId: commentTarget.id, content: trimmed },
                  { onSuccess: () => setCommentDraft("") }
                )
              }}
            >
              <input
                type="text"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder={t(locale, "commentPlaceholder")}
                className="h-9 flex-1 rounded-full border bg-muted/40 px-3.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
              />
              <Button
                type="submit"
                size="icon-sm"
                disabled={!commentDraft.trim() || createComment.isPending}
                className="size-9 rounded-full"
              >
                <Send className="size-3.5" />
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast */}
      {toastMsg && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-white/15">
          {toastMsg}
        </div>
      )}
    </div>
  )
}
