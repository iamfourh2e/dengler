import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  CornerDownRight,
  ExternalLink,
  Eye,
  Flame,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  Maximize2,
  MessageCircle,
  Minimize2,
  Play,
  Send,
  Volume2,
  VolumeX,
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
  PROVINCES,
  localize,
  type Checkpoint,
  type CheckpointComment,
  type Locale,
  type PopularFeedItem,
  type PopularFeedTab,
  type Province,
} from "@/api/types"
import { AudioEqualizerIcon } from "@/components/AudioEqualizerIcon"
import {
  CommentAttachments,
  CommentTextWithLinks,
} from "@/components/CommentRichContent"
import {
  LiveSocialEmbed,
  buildSocialPlayerUrl,
} from "@/components/LiveSocialEmbed"
import { SafetyBadge } from "@/components/catalog/SafetyBadge"
import { CategoryPinIcon } from "@/components/CategoryPinIcon"
import { Button } from "@/components/ui/button"
import { CATEGORY_COLORS } from "@/lib/category-icons"
import {
  formatFacebookPageLabel,
  isFacebookPageOrProfileUrl,
} from "@/lib/comment-links"
import { t } from "@/lib/i18n"
import {
  categoryLabel as getCategoryLabel,
  provinceLabel as getProvinceLabel,
} from "@/lib/labels"
import {
  TrailerAudioPlayer,
  extractTrailerSongFromNotes,
  getTrailerSongLabel,
} from "@/lib/reels-audio"
import {
  dispatchReelsAudioSync,
  unlockBrowserAudioPlayback,
} from "@/lib/social-player-audio"

interface PopularReelsFeedProps {
  open: boolean
  initialCheckpointId?: string | null
  initialCheckpoint?: Checkpoint | null
  locale: Locale
  userCoords: { lng: number; lat: number } | null
  bookmarkedIds: Set<string>
  isSignedIn: boolean
  onClose: () => void
  onSelectOnMap: (cp: Checkpoint) => void
  onNavigateToPlace: (cp: Checkpoint) => void
  onToggleBookmark: (checkpointId: string) => void
  onRequireAuth: () => void
}

function resolvePhotoUrl(url: string): string {
  if (!url) return ""
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("data:")
  ) {
    return url
  }
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`
  return String(n)
}

function formatRelativeTime(isoDate: string, locale: Locale): string {
  const ts = new Date(isoDate).getTime()
  if (!Number.isFinite(ts)) return ""
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return t(locale, "timeNow")
  if (diffSec < 3600)
    return t(locale, "timeMinutes", { n: Math.floor(diffSec / 60) })
  if (diffSec < 86400)
    return t(locale, "timeHours", { n: Math.floor(diffSec / 3600) })
  if (diffSec < 604800)
    return t(locale, "timeDays", { n: Math.floor(diffSec / 86400) })
  return new Date(ts).toLocaleDateString(locale === "km" ? "km-KH" : "en-US")
}

function formatDistanceLabel(meters?: number): string | null {
  if (meters === undefined || !Number.isFinite(meters)) return null
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

type SocialPlatform = "facebook" | "youtube" | "tiktok"

interface SocialLinkItem {
  platform: SocialPlatform
  label: string
  url: string
}

type ReelMediaItem =
  | { id: string; kind: "photo"; label: string; url: string }
  | {
      id: string
      kind: SocialPlatform
      label: string
      url: string
      embedUrl: string | null
    }

function platformBadgeClasses(
  kind: ReelMediaItem["kind"],
  active: boolean
): string {
  if (kind === "youtube") {
    return active
      ? "border-red-400/80 bg-red-600 text-white shadow-md shadow-red-600/35"
      : "border-red-400/35 bg-red-950/65 text-red-100 hover:bg-red-900/75"
  }
  if (kind === "tiktok") {
    return active
      ? "border-pink-400/80 bg-zinc-900 text-white shadow-md shadow-pink-500/30 ring-1 ring-cyan-400/50"
      : "border-white/25 bg-zinc-900/75 text-white/90 hover:bg-zinc-800/85"
  }
  if (kind === "facebook") {
    return active
      ? "border-blue-300/80 bg-blue-600 text-white shadow-md shadow-blue-600/35"
      : "border-blue-400/35 bg-blue-950/65 text-blue-100 hover:bg-blue-900/75"
  }
  return active
    ? "border-white/75 bg-white/95 text-zinc-900 shadow-md"
    : "border-white/25 bg-black/60 text-white/90 hover:bg-black/80"
}

function parseNotesAndSocialLinks(
  rawPrimary: string,
  rawFallback = ""
): {
  cleanText: string
  links: SocialLinkItem[]
  trailerSong: string
} {
  const { song: primarySong, notesWithoutSong } = extractTrailerSongFromNotes(
    rawPrimary || ""
  )
  const { song: fallbackSong, notesWithoutSong: fallbackWithoutSong } =
    extractTrailerSongFromNotes(rawFallback || "")
  const trailerSong = primarySong || fallbackSong

  const links: SocialLinkItem[] = []
  const seen = new Set<string>()
  const keptLines: string[] = []

  const extractLinks = (text: string, collectClean: boolean) => {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (/^Keywords\s*:/i.test(trimmed)) {
        continue
      }
      const match = trimmed.match(
        /^(Facebook|YouTube|TikTok)\s*:\s*(https?:\/\/\S+)/i
      )
      if (match) {
        const rawLabel = match[1]
        const lower = rawLabel.toLowerCase() as SocialPlatform
        const url = match[2]
        const key = `${lower}:${url}`
        if (!seen.has(key)) {
          seen.add(key)
          const label =
            lower === "youtube"
              ? "YouTube"
              : lower === "tiktok"
                ? "TikTok"
                : "Facebook"
          links.push({ platform: lower, label, url })
        }
      } else if (collectClean && trimmed) {
        keptLines.push(trimmed)
      }
    }
  }

  extractLinks(notesWithoutSong, true)
  if (fallbackWithoutSong && fallbackWithoutSong !== notesWithoutSong) {
    extractLinks(fallbackWithoutSong, false)
  }

  return { cleanText: keptLines.join(" "), links, trailerSong }
}

interface SocialEmbedFrameProps {
  item: Extract<ReelMediaItem, { kind: SocialPlatform }>
  isActive: boolean
  muted: boolean
  cleanFullscreen?: boolean
  compact?: boolean
  locale: Locale
}

function SocialEmbedFrame({
  item,
  isActive,
  muted,
  cleanFullscreen = false,
  compact = false,
  locale,
}: SocialEmbedFrameProps) {
  if (!item.embedUrl) {
    const isFbPage =
      item.kind === "facebook" && isFacebookPageOrProfileUrl(item.url)
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-linear-to-br from-zinc-900 via-zinc-950 to-black p-4 text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${platformBadgeClasses(item.kind, true)}`}
        >
          {isFbPage ? (
            <ExternalLink className="size-3.5" />
          ) : (
            <Play className="size-3.5 fill-current" />
          )}
          {isFbPage ? t(locale, "reelPageLabel") : item.label}
        </span>
        <p className="max-w-64 text-[11.5px] leading-relaxed text-white/80">
          {isFbPage
            ? t(locale, "reelOpenPagePrompt", {
                name: formatFacebookPageLabel(item.url),
              })
            : t(locale, "reelTapToWatch", { platform: item.label })}
        </p>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 shadow-lg transition hover:bg-white/90"
        >
          {isFbPage
            ? t(locale, "reelOpenPageBtn")
            : t(locale, "reelOpenPlatform", { platform: item.label })}
          <ExternalLink className="size-3.5" />
        </a>
      </div>
    )
  }

  if (!isActive) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-zinc-950 text-white/60">
        <Play className={compact ? "size-6" : "size-10"} />
      </div>
    )
  }

  return (
    <LiveSocialEmbed
      idKey={item.id}
      platform={item.kind}
      url={item.url}
      title={t(locale, "reelTitle", { platform: item.label })}
      isActive={isActive}
      muted={muted}
      listenGlobalSync
      cleanFullscreen={cleanFullscreen}
      compact={compact}
    />
  )
}

interface ReelSlideProps {
  item: PopularFeedItem
  isActive: boolean
  muted: boolean
  cleanFullscreen: boolean
  hasProvinceBar: boolean
  fsControlsVisible: boolean
  locale: Locale
  isBookmarked: boolean
  likedOverride?: { liked: boolean; likeCount: number }
  onEmbedActiveChange: (active: boolean) => void
  onRevealFsControls: () => void
  onToggleMute: () => void
  onEnsureUnmuted: () => void
  onToggleLike: (
    cp: Checkpoint,
    currentlyLiked: boolean,
    currentCount: number
  ) => void
  onOpenComments: (cp: Checkpoint) => void
  onToggleBookmark: (checkpointId: string) => void
  onShare: (cp: Checkpoint) => void
  onViewOnMap: (cp: Checkpoint) => void
  onNavigate: (cp: Checkpoint) => void
}

function ReelSlide({
  item,
  isActive,
  muted,
  cleanFullscreen,
  hasProvinceBar,
  fsControlsVisible,
  locale,
  isBookmarked,
  likedOverride,
  onEmbedActiveChange,
  onRevealFsControls,
  onToggleMute,
  onEnsureUnmuted,
  onToggleLike,
  onOpenComments,
  onToggleBookmark,
  onShare,
  onViewOnMap,
  onNavigate,
}: ReelSlideProps) {
  const { checkpoint: cp, stats } = item
  const photos = useMemo(
    () => (cp.photos ?? []).map((p) => resolvePhotoUrl(p.url)).filter(Boolean),
    [cp.photos]
  )
  const [mediaIdx, setMediaIdx] = useState(0)
  const [multiView, setMultiView] = useState(false)
  const [paused, setPaused] = useState(false)
  const swipeTouchStartRef = useRef<{ x: number; y: number } | null>(null)
  const swipeConsumedClickRef = useRef(false)

  const rawPrimary =
    localize(cp.notes, locale) || localize(cp.safety.summary, locale)
  const rawFallback =
    locale === "km" ? (cp.notes?.en ?? "") : (cp.notes?.km ?? "")
  const {
    cleanText: summaryText,
    links: socialLinks,
    trailerSong,
  } = useMemo(
    () => parseNotesAndSocialLinks(rawPrimary, rawFallback),
    [rawPrimary, rawFallback]
  )

  const mediaItems = useMemo<ReelMediaItem[]>(() => {
    const list: ReelMediaItem[] = photos.map((url, idx) => ({
      id: `photo-${idx}`,
      kind: "photo",
      label:
        photos.length > 1
          ? t(locale, "photoNumber", { n: idx + 1 })
          : t(locale, "photo"),
      url,
    }))
    for (const lnk of socialLinks) {
      const isFbPage =
        lnk.platform === "facebook" && isFacebookPageOrProfileUrl(lnk.url)
      if (isFbPage && photos.length > 0) {
        continue
      }
      list.push({
        id: `${lnk.platform}-${lnk.url}`,
        kind: lnk.platform,
        label: isFbPage ? formatFacebookPageLabel(lnk.url) : lnk.label,
        url: lnk.url,
        embedUrl: buildSocialPlayerUrl(lnk.platform, lnk.url, muted),
      })
    }
    return list
  }, [photos, socialLinks, muted, locale])

  const multiViewItems = useMemo<ReelMediaItem[]>(() => {
    const socials = mediaItems.filter(
      (m) => m.kind !== "photo" && Boolean(m.embedUrl)
    )
    if (socials.length >= 2) {
      return socials.slice(0, 4)
    }
    if (socials.length === 1 && photos.length > 0) {
      return [mediaItems[0], socials[0]]
    }
    return mediaItems.slice(0, 4)
  }, [mediaItems, photos.length])

  const playableSocialCount = mediaItems.filter(
    (m) => m.kind !== "photo" && Boolean(m.embedUrl)
  ).length
  const canMultiView =
    playableSocialCount >= 2 || (playableSocialCount >= 1 && photos.length >= 1)
  const activeMediaIdx =
    mediaItems.length > 0 ? mediaIdx % mediaItems.length : 0
  const activeMedia = mediaItems[activeMediaIdx] ?? null
  const isVideoEmbedActive = Boolean(
    isActive &&
    ((multiView &&
      multiViewItems.some((m) => m.kind !== "photo" && Boolean(m.embedUrl))) ||
      (!multiView &&
        activeMedia &&
        activeMedia.kind !== "photo" &&
        Boolean(activeMedia.embedUrl)))
  )

  // Pause background MP3 immediately whenever a Facebook/TikTok/YouTube embed or Multi-View is active;
  // resume MP3 when back on Photo slides
  useEffect(() => {
    if (!isActive) return
    onEmbedActiveChange(isVideoEmbedActive)
  }, [isActive, isVideoEmbedActive, onEmbedActiveChange])

  // Auto-advance only on photo slides when not in Multi-View
  useEffect(() => {
    if (!isActive || multiView || paused || photos.length <= 1) return
    if (activeMedia?.kind !== "photo") return
    const timer = window.setInterval(() => {
      setMediaIdx((prev) => {
        const next = prev + 1
        return next < photos.length ? next : 0
      })
    }, 4200)
    return () => window.clearInterval(timer)
  }, [isActive, multiView, paused, photos.length, activeMedia?.kind])

  const isLiked = likedOverride ? likedOverride.liked : stats.is_liked
  const likeCount = likedOverride ? likedOverride.likeCount : stats.like_count

  const provinceLabel = getProvinceLabel(cp.province, locale)
  const categoryLabel = getCategoryLabel(cp.category, locale)

  const accentColor = CATEGORY_COLORS[cp.category] ?? "#2563eb"
  const distLabel = formatDistanceLabel(stats.distance_m)
  const songLabel = getTrailerSongLabel(trailerSong, locale)

  const stageTopPad = hasProvinceBar
    ? "pt-[calc(env(safe-area-inset-top)+6.5rem)]"
    : "pt-[calc(env(safe-area-inset-top)+4.25rem)]"
  const stageBottomPad =
    socialLinks.length > 0
      ? "pb-[calc(env(safe-area-inset-bottom)+11.75rem)]"
      : "pb-[calc(env(safe-area-inset-bottom)+10.25rem)]"
  const photoStagePadding = cleanFullscreen
    ? "p-0"
    : `${stageTopPad} ${stageBottomPad} pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] lg:px-10 lg:pt-16 lg:pb-28`
  const stageFramePadding = cleanFullscreen
    ? "p-0"
    : `${stageTopPad} ${stageBottomPad} pl-[max(0.5rem,env(safe-area-inset-left))] pr-[calc(env(safe-area-inset-right)+3.75rem)] lg:px-20 lg:pt-18 lg:pb-40`

  const goToMediaIndex = (nextIdx: number) => {
    if (mediaItems.length === 0) return
    const wrapped = (nextIdx + mediaItems.length) % mediaItems.length
    setMultiView(false)
    setMediaIdx(wrapped)
    onEmbedActiveChange(mediaItems[wrapped]?.kind !== "photo")
  }

  const handlePhotoBadgeClick = () => {
    setMultiView(false)
    if (activeMedia?.kind === "photo" && photos.length > 1) {
      setMediaIdx((activeMediaIdx + 1) % photos.length)
    } else {
      setMediaIdx(0)
    }
    onEmbedActiveChange(false)
  }

  return (
    <section
      data-checkpoint-id={cp.id}
      className={`relative flex h-dvh w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden bg-zinc-950 ${
        cleanFullscreen ? "" : "lg:p-3 lg:pl-3"
      }`}
    >
      {/* Centered 9:16 stage on mobile/tablet, full-bleed cinema theater on desktop (100% edge-to-edge in cleanFullscreen) */}
      <div
        className={`relative h-full w-full overflow-hidden bg-zinc-950 ${
          cleanFullscreen
            ? "max-w-none rounded-none border-0"
            : "md:max-w-115 md:rounded-2xl md:border md:border-white/10 md:shadow-2xl lg:max-w-none"
        }`}
        onPointerDown={(e) => {
          setPaused(true)
          if (e.pointerType !== "touch") {
            swipeTouchStartRef.current = { x: e.clientX, y: e.clientY }
          }
        }}
        onPointerUp={(e) => {
          setPaused(false)
          if (e.pointerType !== "touch") {
            const start = swipeTouchStartRef.current
            swipeTouchStartRef.current = null
            if (!start || multiView || mediaItems.length <= 1) return
            const dx = e.clientX - start.x
            const dy = e.clientY - start.y
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
              swipeConsumedClickRef.current = true
              goToMediaIndex(dx < 0 ? activeMediaIdx + 1 : activeMediaIdx - 1)
            }
          }
        }}
        onPointerCancel={() => {
          setPaused(false)
          swipeTouchStartRef.current = null
        }}
        onTouchStart={(e) => {
          swipeConsumedClickRef.current = false
          const touch = e.touches[0]
          if (touch) {
            swipeTouchStartRef.current = { x: touch.clientX, y: touch.clientY }
          }
        }}
        onTouchEnd={(e) => {
          const start = swipeTouchStartRef.current
          swipeTouchStartRef.current = null
          if (!start || multiView || mediaItems.length <= 1) return
          const touch = e.changedTouches[0]
          if (!touch) return
          const dx = touch.clientX - start.x
          const dy = touch.clientY - start.y
          if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            swipeConsumedClickRef.current = true
            goToMediaIndex(dx < 0 ? activeMediaIdx + 1 : activeMediaIdx - 1)
          }
        }}
      >
        {/* Multi-View Split Stage (Facebook + TikTok + YouTube simultaneously) */}
        {multiView && canMultiView ? (
          <div
            className={`relative z-20 grid h-full w-full gap-1.5 bg-black ${stageFramePadding} ${
              multiViewItems.length >= 3
                ? "grid-cols-2 grid-rows-2"
                : "grid-cols-1 grid-rows-2"
            }`}
          >
            {multiViewItems.map((m, mvIdx) => {
              const targetIdx = mediaItems.findIndex((x) => x.id === m.id)
              return (
                <div
                  key={`${cp.id}-mv-${m.id}`}
                  className={`relative h-full w-full overflow-hidden border border-white/15 bg-zinc-950 ${
                    cleanFullscreen ? "rounded-none" : "rounded-2xl"
                  } ${multiViewItems.length === 3 && mvIdx === 2 ? "col-span-2" : ""}`}
                >
                  {m.kind === "photo" ? (
                    <img
                      src={m.url}
                      alt={localize(cp.name, locale)}
                      referrerPolicy="no-referrer"
                      className="h-full w-full bg-zinc-950 object-contain"
                    />
                  ) : (
                    <SocialEmbedFrame
                      item={m}
                      isActive={isActive}
                      muted={muted}
                      compact
                      locale={locale}
                    />
                  )}
                  <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${platformBadgeClasses(m.kind, true)}`}
                    >
                      {m.kind === "photo" ? (
                        <ImageIcon className="size-2.5" />
                      ) : (
                        <Play className="size-2.5 fill-current" />
                      )}
                      {m.label}
                    </span>
                    <div className="pointer-events-auto flex items-center gap-1">
                      {m.kind !== "photo" && (
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="flex size-6 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md hover:bg-black"
                          title={t(locale, "reelOpenPlatform", {
                            platform: m.label,
                          })}
                        >
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (targetIdx >= 0) setMediaIdx(targetIdx)
                          setMultiView(false)
                        }}
                        className="flex size-6 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md hover:bg-black"
                        title={t(locale, "reelExpand")}
                      >
                        <Maximize2 className="size-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : activeMedia?.kind === "photo" ? (
          <div
            className={`relative z-10 flex h-full w-full items-center justify-center ${photoStagePadding}`}
          >
            <img
              src={activeMedia.url}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-3xl saturate-150 lg:opacity-45"
            />
            <div className="pointer-events-none absolute inset-0 bg-radial from-transparent via-black/20 to-black/70" />
            <div
              className={`relative z-10 inline-flex max-h-full max-w-full items-center justify-center overflow-hidden bg-zinc-950 ${
                cleanFullscreen
                  ? "h-full w-full rounded-none"
                  : "rounded-2xl shadow-2xl ring-1 ring-white/15"
              }`}
            >
              <img
                key={`${cp.id}-${activeMedia.id}`}
                src={activeMedia.url}
                alt={localize(cp.name, locale)}
                referrerPolicy="no-referrer"
                className={
                  cleanFullscreen
                    ? "h-full w-full object-contain"
                    : "block max-h-full max-w-full object-contain"
                }
                loading="eager"
              />
              {mediaItems.length > 1 && (
                <div className="pointer-events-none absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
                  <span>
                    {activeMediaIdx + 1} / {mediaItems.length}
                  </span>
                </div>
              )}
            </div>
            {/* Swipe or tap left/right edges across stage to switch photo or link */}
            {mediaItems.length > 1 && (
              <div className="absolute inset-0 z-10 flex touch-pan-y">
                <button
                  type="button"
                  aria-label={t(locale, "reelPrevMedia")}
                  className="h-full w-1/3 cursor-pointer bg-transparent"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (swipeConsumedClickRef.current) {
                      swipeConsumedClickRef.current = false
                      return
                    }
                    goToMediaIndex(activeMediaIdx - 1)
                  }}
                />
                <div className="h-full w-1/3" />
                <button
                  type="button"
                  aria-label={t(locale, "reelNextMedia")}
                  className="h-full w-1/3 cursor-pointer bg-transparent"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (swipeConsumedClickRef.current) {
                      swipeConsumedClickRef.current = false
                      return
                    }
                    goToMediaIndex(activeMediaIdx + 1)
                  }}
                />
              </div>
            )}
          </div>
        ) : activeMedia ? (
          <div className={`relative z-20 h-full w-full ${stageFramePadding}`}>
            <SocialEmbedFrame
              item={activeMedia}
              isActive={isActive}
              muted={muted}
              cleanFullscreen={cleanFullscreen}
              locale={locale}
            />
          </div>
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
              <CategoryPinIcon category={cp.category} size={46} />
            </div>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-md">
              {categoryLabel}
            </span>
            <p className="mt-4 text-xl font-bold text-white">
              {localize(cp.name, locale)}
            </p>
            <p className="mt-1 text-xs text-white/65">
              {cp.location.lat.toFixed(4)}, {cp.location.lng.toFixed(4)}
            </p>
          </div>
        )}

        {/* Top, right-rail & bottom readability scrims (hidden in clean fullscreen) */}
        {!cleanFullscreen && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-36 bg-linear-to-b from-black/85 via-black/45 to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-linear-to-l from-black/55 via-black/20 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-80 bg-linear-to-t from-black/95 via-black/65 to-transparent" />
          </>
        )}

        {/* Multi-media Stories progress bars at very top edge (clickable to jump to photo/link) */}
        {mediaItems.length > 1 && !multiView && !cleanFullscreen && (
          <div className="absolute inset-x-3 top-[max(0.65rem,calc(env(safe-area-inset-top)+0.25rem))] z-30 flex gap-1.5 lg:inset-x-6 lg:top-3">
            {mediaItems.map((m, idx) => (
              <button
                key={`${cp.id}-bar-${m.id}-${idx}`}
                type="button"
                aria-label={m.label}
                onClick={(e) => {
                  e.stopPropagation()
                  goToMediaIndex(idx)
                }}
                className="flex h-3 flex-1 cursor-pointer items-center"
              >
                <span className="block h-1 w-full overflow-hidden rounded-full bg-white/35 shadow-xs">
                  <span
                    className={`block h-full rounded-full bg-white transition-all ${
                      idx < activeMediaIdx
                        ? "w-full duration-150"
                        : idx === activeMediaIdx
                          ? m.kind === "photo"
                            ? "w-full duration-4200 ease-linear"
                            : "w-full duration-300"
                          : "w-0 duration-0"
                    }`}
                  />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Right vertical action rail — modern Liquid-Glass & Solid SVG design (hidden in clean fullscreen) */}
        {!cleanFullscreen && (
          <div className="absolute right-[max(0.625rem,env(safe-area-inset-right))] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-center gap-3.5 sm:bottom-[calc(5rem+env(safe-area-inset-bottom))] [@media(max-height:520px)]:bottom-[max(0.75rem,env(safe-area-inset-bottom))] [@media(max-height:520px)]:gap-1.5">
            {/* Like (Sculpted Solid Heart) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleLike(cp, isLiked, likeCount)
              }}
              className="group flex cursor-pointer flex-col items-center gap-1 text-white transition active:scale-90"
              aria-label={t(locale, "likes")}
            >
              <span
                className={`flex size-11 items-center justify-center rounded-full backdrop-blur-xl transition-all duration-200 group-hover:scale-105 [@media(max-height:520px)]:size-9 ${
                  isLiked
                    ? "bg-linear-to-br from-rose-500 via-pink-500 to-red-600 text-white shadow-[0_6px_20px_rgba(244,63,94,0.55)] ring-1 ring-white/40"
                    : "bg-white/15 text-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-1 ring-white/25 hover:bg-white/25"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                  />
                </svg>
              </span>
              <span className="text-[11px] font-semibold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {formatCompactCount(likeCount)}
              </span>
            </button>

            {/* Comments (Solid Modern Bubble with 3 Dots) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onOpenComments(cp)
              }}
              className="group flex cursor-pointer flex-col items-center gap-1 text-white transition active:scale-90"
              aria-label={t(locale, "commentsTitle")}
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-white/15 text-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-1 ring-white/25 backdrop-blur-xl transition-all duration-200 group-hover:scale-105 hover:bg-white/25 [@media(max-height:520px)]:size-9">
                <svg
                  viewBox="0 0 24 24"
                  className="size-5.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    fillRule="evenodd"
                    d="M12 3C6.75 3 2.5 6.82 2.5 11.54c0 2.13.88 4.08 2.33 5.58-.16 1.24-.68 2.48-1.33 3.24a.5.5 0 0 0 .45.82c1.82-.24 3.55-.94 4.74-1.66 1.03.33 2.14.52 3.31.52 5.25 0 9.5-3.82 9.5-8.5C21.5 6.82 17.25 3 12 3zm-3.75 7.25a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm3.75 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5zm3.75 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5z"
                  />
                </svg>
              </span>
              <span className="text-[11px] font-semibold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {t(locale, "commentsTitle")}
              </span>
            </button>

            {/* Save (Solid Sculpted Bookmark Ribbon) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleBookmark(cp.id)
              }}
              className="group flex cursor-pointer flex-col items-center gap-1 text-white transition active:scale-90"
              aria-label={t(locale, "save")}
            >
              <span
                className={`flex size-11 items-center justify-center rounded-full backdrop-blur-xl transition-all duration-200 group-hover:scale-105 [@media(max-height:520px)]:size-9 ${
                  isBookmarked
                    ? "bg-linear-to-br from-amber-400 via-amber-500 to-orange-500 text-white shadow-[0_6px_20px_rgba(245,158,11,0.55)] ring-1 ring-white/40"
                    : "bg-white/15 text-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-1 ring-white/25 hover:bg-white/25"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M6.5 3.5A2.5 2.5 0 0 1 9 1h6a2.5 2.5 0 0 1 2.5 2.5v18.1a.9.9 0 0 1-1.41.74L12 19.45l-4.09 2.89a.9.9 0 0 1-1.41-.74V3.5z"
                  />
                </svg>
              </span>
              <span className="text-[11px] font-semibold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {t(locale, "save")}
              </span>
            </button>

            {/* Share (Modern Curved Reels Forward Arrow) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onShare(cp)
              }}
              className="group flex cursor-pointer flex-col items-center gap-1 text-white transition active:scale-90"
              aria-label={t(locale, "sharePlace")}
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-white/15 text-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-1 ring-white/25 backdrop-blur-xl transition-all duration-200 group-hover:scale-105 hover:bg-white/25 [@media(max-height:520px)]:size-9">
                <svg
                  viewBox="0 0 24 24"
                  className="size-5.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M14.2 4.3a1 1 0 0 1 1.66-.75l6.6 5.8a1 1 0 0 1 0 1.5l-6.6 5.8a1 1 0 0 1-1.66-.75v-3.1c-4.7 0-8.1 1.4-10.6 4.7a.75.75 0 0 1-1.34-.56C3 11.4 6.9 7.5 14.2 7.3v-3z"
                  />
                </svg>
              </span>
              <span className="text-[11px] font-semibold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {t(locale, "sharePlace")}
              </span>
            </button>

            {/* Go / Live Navigate (Glossy Emerald-Teal-Blue Gradient Orb) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onNavigate(cp)
              }}
              className="group flex cursor-pointer flex-col items-center gap-1 text-white transition active:scale-90"
              aria-label={t(locale, "goNow")}
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-linear-to-br from-emerald-400 via-teal-500 to-blue-600 text-white shadow-[0_8px_24px_rgba(16,185,129,0.5)] ring-2 ring-white/45 transition-all duration-200 group-hover:scale-105 [@media(max-height:520px)]:size-10">
                <svg
                  viewBox="0 0 24 24"
                  className="size-5.5 translate-x-[0.5px] translate-y-[-0.5px] drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M21.42 2.58a1.2 1.2 0 0 0-1.26-.26L2.88 9.25a1.2 1.2 0 0 0 .06 2.25l6.73 2.25 2.25 6.73a1.2 1.2 0 0 0 2.25.06l6.93-17.28a1.2 1.2 0 0 0-.68-.68z"
                  />
                </svg>
              </span>
              <span className="text-[11px] font-bold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {t(locale, "goNow")}
              </span>
            </button>
          </div>
        )}

        {/* Bottom-left checkpoint info overlay (hidden in clean fullscreen) */}
        {!cleanFullscreen && (
          <div className="absolute right-[calc(5rem+env(safe-area-inset-right))] bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.75rem))] left-[max(1rem,env(safe-area-inset-left))] z-30 space-y-2 lg:right-24 lg:bottom-6 lg:left-6 lg:max-w-2xl">
            <div className="flex flex-wrap items-center gap-1.5">
              <SafetyBadge
                level={cp.safety.status}
                isStale={cp.safety.is_stale}
                locale={locale}
              />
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
              <h2 className="text-xl leading-tight font-bold text-white drop-shadow-md lg:text-2xl">
                {localize(cp.name, locale)}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-white/85 drop-shadow">
                <CategoryPinIcon category={cp.category} size={16} />
                <span>
                  {provinceLabel} · {categoryLabel}
                </span>
              </p>
            </div>

            {summaryText && (
              <p className="line-clamp-2 text-xs leading-relaxed text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                {summaryText}
              </p>
            )}

            {socialLinks.length > 0 && (
              <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
                {photos.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handlePhotoBadgeClick()
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-md transition ${platformBadgeClasses(
                      "photo",
                      !multiView && activeMedia?.kind === "photo"
                    )}`}
                  >
                    <ImageIcon className="size-3" />
                    {t(locale, "photos")}
                    {photos.length > 1
                      ? !multiView && activeMedia?.kind === "photo"
                        ? ` (${activeMediaIdx + 1}/${photos.length})`
                        : ` (${photos.length})`
                      : ""}
                  </button>
                )}
                {socialLinks.map((lnk) => {
                  const isFbPage =
                    lnk.platform === "facebook" &&
                    isFacebookPageOrProfileUrl(lnk.url)
                  if (isFbPage) {
                    return (
                      <a
                        key={`${cp.id}-${lnk.platform}-${lnk.url}`}
                        href={lnk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-md transition ${platformBadgeClasses(
                          lnk.platform,
                          false
                        )}`}
                      >
                        <ExternalLink className="size-2.5" />
                        <span>Facebook Page</span>
                      </a>
                    )
                  }
                  const targetIdx = mediaItems.findIndex(
                    (m) => m.kind === lnk.platform && m.url === lnk.url
                  )
                  const isSelected = !multiView && activeMediaIdx === targetIdx
                  return (
                    <button
                      key={`${cp.id}-${lnk.platform}-${lnk.url}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onEnsureUnmuted()
                        setMultiView(false)
                        if (targetIdx >= 0) setMediaIdx(targetIdx)
                        onEmbedActiveChange(true)
                      }}
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-md transition ${platformBadgeClasses(
                        lnk.platform,
                        isSelected
                      )}`}
                    >
                      <Play className="size-2.5 fill-current" />
                      {lnk.label}
                    </button>
                  )
                })}
                {canMultiView && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setMultiView((prev) => {
                        const next = !prev
                        onEmbedActiveChange(
                          next ||
                            (activeMedia !== null &&
                              activeMedia.kind !== "photo")
                        )
                        return next
                      })
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap backdrop-blur-md transition ${
                      multiView
                        ? "border-emerald-300/80 bg-emerald-500 text-white shadow-md shadow-emerald-500/35"
                        : "border-white/30 bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    <LayoutGrid className="size-3" />
                    {t(locale, "multiView")}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
              {!isVideoEmbedActive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleMute()
                  }}
                  className="inline-flex h-8 max-w-45 items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 text-[11px] font-medium text-white backdrop-blur-md transition hover:bg-black/80"
                >
                  <AudioEqualizerIcon
                    playing={isActive && !muted}
                    className="size-3.5 shrink-0 text-sky-400"
                  />
                  <span className="truncate">{songLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Compact Source & Multi-View Switcher in Clean Fullscreen mode (transparent + auto-hides after 3s) */}
        {cleanFullscreen && socialLinks.length > 0 && (
          <div className="pointer-events-none absolute top-[max(0.65rem,env(safe-area-inset-top))] right-21 left-2 z-40 flex items-center">
            <div
              onPointerEnter={onRevealFsControls}
              onPointerDown={onRevealFsControls}
              className={`pointer-events-auto no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/15 bg-black/30 px-1.5 py-0.5 backdrop-blur-md transition-opacity duration-500 ${
                fsControlsVisible
                  ? "opacity-90"
                  : "opacity-15 hover:opacity-100"
              }`}
            >
              {photos.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handlePhotoBadgeClick()
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${platformBadgeClasses(
                    "photo",
                    !multiView && activeMedia?.kind === "photo"
                  )}`}
                >
                  <ImageIcon className="size-2.5" />
                  {t(locale, "photos")}
                  {photos.length > 1 &&
                  !multiView &&
                  activeMedia?.kind === "photo"
                    ? ` (${activeMediaIdx + 1}/${photos.length})`
                    : photos.length > 1
                      ? ` (${photos.length})`
                      : ""}
                </button>
              )}
              {socialLinks.map((lnk) => {
                const targetIdx = mediaItems.findIndex(
                  (m) => m.kind === lnk.platform && m.url === lnk.url
                )
                const isSelected = !multiView && activeMediaIdx === targetIdx
                return (
                  <button
                    key={`${cp.id}-fs-${lnk.platform}-${lnk.url}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onEnsureUnmuted()
                      setMultiView(false)
                      if (targetIdx >= 0) setMediaIdx(targetIdx)
                      onEmbedActiveChange(true)
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${platformBadgeClasses(
                      lnk.platform,
                      isSelected
                    )}`}
                  >
                    <Play className="size-2.5 fill-current" />
                    {lnk.label}
                  </button>
                )
              })}
              {canMultiView && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMultiView((prev) => {
                      const next = !prev
                      onEmbedActiveChange(
                        next ||
                          (activeMedia !== null && activeMedia.kind !== "photo")
                      )
                      return next
                    })
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    multiView
                      ? "border-emerald-300/80 bg-emerald-500 text-white shadow-md shadow-emerald-500/35"
                      : "border-white/30 bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  <LayoutGrid className="size-2.5" />
                  {t(locale, "multiView")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

interface ReelsCommentsBodyProps {
  checkpointId: string | undefined
  comments: CheckpointComment[]
  locale: Locale
  showAll: boolean
  onToggleShowAll: () => void
  expandedReplyIds: Record<string, boolean>
  onToggleReplyExpand: (commentId: string) => void
  replyTarget: { id: string; userName: string } | null
  onSetReplyTarget: (target: { id: string; userName: string } | null) => void
  commentDraft: string
  onCommentDraftChange: (next: string) => void
  isSubmitting: boolean
  onSubmit: (e: React.FormEvent) => void
  onInlinePlayChange?: (playing: boolean) => void
  inputRef?: React.RefObject<HTMLInputElement | null>
  variant?: "dark" | "sheet"
}

function ReelsCommentsBody({
  checkpointId,
  comments,
  locale,
  showAll,
  onToggleShowAll,
  expandedReplyIds,
  onToggleReplyExpand,
  replyTarget,
  onSetReplyTarget,
  commentDraft,
  onCommentDraftChange,
  isSubmitting,
  onSubmit,
  onInlinePlayChange,
  inputRef,
  variant = "sheet",
}: ReelsCommentsBodyProps) {
  const isDark = variant === "dark"
  const COMMENTS_PREVIEW_LIMIT = 4
  const REPLIES_PREVIEW_LIMIT = 2
  const topLevelComments = comments.filter((c) => !c.parent_id)
  const visibleTopLevelComments = showAll
    ? topLevelComments
    : topLevelComments.slice(0, COMMENTS_PREVIEW_LIMIT)

  return (
    <>
      {/* Comments List */}
      <div
        className={`flex-1 overflow-y-auto px-4 py-3.5 ${
          comments.length === 0 ? "flex flex-col justify-center" : "space-y-4"
        }`}
      >
        {comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 py-8 text-center">
            <div
              className={`flex size-12 items-center justify-center rounded-full ${
                isDark ? "bg-white/10 ring-1 ring-white/10" : "bg-muted"
              }`}
            >
              <MessageCircle
                className={`size-5 ${
                  isDark ? "text-white/60" : "text-muted-foreground"
                }`}
              />
            </div>
            <p
              className={`max-w-60 text-xs ${
                isDark ? "text-white/60" : "text-muted-foreground"
              }`}
            >
              {t(locale, "noCommentsYet")}
            </p>
          </div>
        ) : (
          <>
            {visibleTopLevelComments.map((c) => {
              const replies = comments.filter((r) => r.parent_id === c.id)
              const repliesExpanded = Boolean(expandedReplyIds[c.id])
              const visibleReplies = repliesExpanded
                ? replies
                : replies.slice(0, REPLIES_PREVIEW_LIMIT)
              return (
                <div key={c.id} className="space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    {c.user_avatar ? (
                      <img
                        src={c.user_avatar}
                        alt={c.user_name}
                        className={`mt-0.5 size-8 shrink-0 rounded-full object-cover ring-1 ${
                          isDark ? "ring-white/15" : "ring-border"
                        }`}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ring-1 ${
                          isDark
                            ? "bg-blue-500/20 text-blue-300 ring-blue-400/25"
                            : "bg-linear-to-br from-blue-500/20 to-indigo-500/20 text-blue-600 ring-blue-500/20 dark:text-blue-400"
                        }`}
                      >
                        {(c.user_name || "U").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`truncate text-xs font-semibold ${
                            isDark ? "text-white" : "text-foreground"
                          }`}
                        >
                          {c.user_name}
                        </span>
                        <span
                          className={`text-[11px] ${
                            isDark ? "text-white/50" : "text-muted-foreground"
                          }`}
                        >
                          {formatRelativeTime(c.created_at, locale)}
                        </span>
                      </div>
                      {c.content && (
                        <p
                          className={`mt-0.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap ${
                            isDark ? "text-white/85" : "text-foreground/90"
                          }`}
                        >
                          <CommentTextWithLinks text={c.content} dark={isDark} />
                        </p>
                      )}
                      <CommentAttachments
                        comment={c}
                        locale={locale}
                        compact
                        dark={isDark}
                        onInlinePlayChange={onInlinePlayChange}
                      />
                      <button
                        type="button"
                        disabled={!checkpointId}
                        onClick={() =>
                          onSetReplyTarget({
                            id: c.id,
                            userName: c.user_name,
                          })
                        }
                        className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold transition ${
                          isDark
                            ? "text-white/55 hover:text-white"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <CornerDownRight className="size-3" />
                        {t(locale, "reply")}
                      </button>
                    </div>
                  </div>

                  {replies.length > 0 && (
                    <div
                      className={`ml-4 space-y-2.5 border-l-2 pl-3.5 ${
                        isDark ? "border-white/15" : "border-border/60"
                      }`}
                    >
                      {visibleReplies.map((r) => (
                        <div key={r.id} className="flex items-start gap-2">
                          {r.user_avatar ? (
                            <img
                              src={r.user_avatar}
                              alt={r.user_name}
                              className={`mt-0.5 size-6 shrink-0 rounded-full object-cover ring-1 ${
                                isDark ? "ring-white/15" : "ring-border"
                              }`}
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span
                              className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                isDark
                                  ? "bg-white/10 text-white/75"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {(r.user_name || "U").slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`truncate text-[11px] font-semibold ${
                                  isDark ? "text-white" : ""
                                }`}
                              >
                                {r.user_name}
                              </span>
                              <span
                                className={`text-[10px] ${
                                  isDark
                                    ? "text-white/50"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {formatRelativeTime(r.created_at, locale)}
                              </span>
                            </div>
                            {r.content && (
                              <p
                                className={`mt-0.5 text-xs leading-relaxed break-words whitespace-pre-wrap ${
                                  isDark ? "text-white/80" : "text-foreground/90"
                                }`}
                              >
                                <CommentTextWithLinks
                                  text={r.content}
                                  dark={isDark}
                                />
                              </p>
                            )}
                            <CommentAttachments
                              comment={r}
                              locale={locale}
                              compact
                              dark={isDark}
                              onInlinePlayChange={onInlinePlayChange}
                            />
                          </div>
                        </div>
                      ))}
                      {replies.length > REPLIES_PREVIEW_LIMIT && (
                        <button
                          type="button"
                          onClick={() => onToggleReplyExpand(c.id)}
                          className={`cursor-pointer text-[11px] font-semibold hover:underline ${
                            isDark
                              ? "text-sky-400"
                              : "text-blue-600 dark:text-blue-400"
                          }`}
                        >
                          {repliesExpanded
                            ? t(locale, "hideReplies")
                            : `${t(locale, "viewMoreReplies")} (${replies.length - REPLIES_PREVIEW_LIMIT})`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {topLevelComments.length > COMMENTS_PREVIEW_LIMIT && (
              <Button
                type="button"
                variant={isDark ? "ghost" : "outline"}
                size="sm"
                className={`h-8 w-full rounded-full text-xs font-medium ${
                  isDark
                    ? "border border-white/15 bg-white/5 text-white hover:bg-white/15 hover:text-white"
                    : ""
                }`}
                onClick={onToggleShowAll}
              >
                {showAll
                  ? t(locale, "showLessComments")
                  : `${t(locale, "showAllComments")} (${topLevelComments.length})`}
              </Button>
            )}
          </>
        )}
      </div>

      {/* Reply target banner */}
      {replyTarget && (
        <div
          className={`flex items-center justify-between border-t px-4 py-1.5 text-[11px] ${
            isDark
              ? "border-white/10 bg-white/5 text-white/70"
              : "border-border/50 bg-muted/40 text-muted-foreground"
          }`}
        >
          <span>
            {t(locale, "reply")}:{" "}
            <strong className={isDark ? "text-white" : "text-foreground"}>
              @{replyTarget.userName}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => onSetReplyTarget(null)}
            className={`rounded-full p-0.5 ${
              isDark ? "hover:bg-white/15" : "hover:bg-muted"
            }`}
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        className={`flex items-center gap-2 border-t p-3 ${
          isDark
            ? "border-white/10 bg-zinc-900/95"
            : "border-border/60 bg-background/95 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        }`}
        onSubmit={onSubmit}
      >
        <input
          ref={inputRef}
          type="text"
          disabled={!checkpointId}
          value={commentDraft}
          onChange={(e) => onCommentDraftChange(e.target.value)}
          placeholder={
            replyTarget
              ? `${t(locale, "reply")} @${replyTarget.userName}...`
              : t(locale, "commentPlaceholder")
          }
          className={`h-10 flex-1 rounded-full border px-4 text-base transition outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-40 sm:text-xs ${
            isDark
              ? "border-white/15 bg-white/10 text-white placeholder:text-white/45 focus:bg-white/15"
              : "border-border/70 bg-muted/50 focus:bg-background"
          }`}
        />
        <Button
          type="submit"
          size="icon-sm"
          disabled={!checkpointId || !commentDraft.trim() || isSubmitting}
          className="size-10 shrink-0 rounded-full bg-blue-600 text-white shadow-sm hover:bg-blue-500 disabled:opacity-40"
        >
          <Send className="size-4" />
        </Button>
      </form>
    </>
  )
}

export function PopularReelsFeed({
  open,
  initialCheckpointId,
  initialCheckpoint,
  locale,
  userCoords,
  bookmarkedIds,
  isSignedIn,
  onClose,
  onSelectOnMap,
  onNavigateToPlace,
  onToggleBookmark,
  onRequireAuth,
}: PopularReelsFeedProps) {
  const [tab, setTab] = useState<PopularFeedTab>("trending")
  const [selectedProvince, setSelectedProvince] = useState<Province | "ALL">(
    "ALL"
  )
  const [activeIndex, setActiveIndex] = useState(0)
  const [likeOverrides, setLikeOverrides] = useState<
    Record<string, { liked: boolean; likeCount: number }>
  >({})
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [commentTarget, setCommentTarget] = useState<Checkpoint | null>(null)
  const [commentDraft, setCommentDraft] = useState("")
  const [replyTarget, setReplyTarget] = useState<{
    id: string
    userName: string
  } | null>(null)
  const [showAllCommentsForId, setShowAllCommentsForId] = useState<
    string | null
  >(null)
  const [expandedReplyIds, setExpandedReplyIds] = useState<
    Record<string, boolean>
  >({})
  const [muted, setMuted] = useState(true)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const userExplicitlyMutedRef = useRef(false)
  const [embedVideoActive, setEmbedVideoActive] = useState(false)
  const [cleanFullscreen, setCleanFullscreen] = useState(false)
  const [fsControlsVisible, setFsControlsVisible] = useState(true)

  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const desktopCommentInputRef = useRef<HTMLInputElement | null>(null)
  const viewedIdsRef = useRef<Set<string>>(new Set())
  const audioPlayerRef = useRef<TrailerAudioPlayer | null>(null)
  const fsHideTimerRef = useRef<number | null>(null)

  const revealFsControls = useCallback(() => {
    setFsControlsVisible(true)
    if (fsHideTimerRef.current !== null) {
      window.clearTimeout(fsHideTimerRef.current)
    }
    fsHideTimerRef.current = window.setTimeout(() => {
      setFsControlsVisible(false)
    }, 3000)
  }, [])

  useEffect(() => {
    if (!cleanFullscreen) {
      if (fsHideTimerRef.current !== null) {
        window.clearTimeout(fsHideTimerRef.current)
        fsHideTimerRef.current = null
      }
      return
    }
    const timer = window.setTimeout(() => {
      setFsControlsVisible(false)
    }, 3000)
    fsHideTimerRef.current = timer
    return () => {
      window.clearTimeout(timer)
    }
  }, [cleanFullscreen, activeIndex])

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    usePopularFeed({
      tab,
      province:
        tab === "province" && selectedProvince !== "ALL"
          ? selectedProvince
          : undefined,
      lat: userCoords?.lat,
      lng: userCoords?.lng,
      limit: 10,
      enabled: open,
    })

  const toggleLikeMutation = useTogglePopularLike()
  const createComment = useCreateCheckpointComment()

  const items = useMemo(() => {
    const flat = data?.pages.flatMap((p) => p.items) ?? []
    const targetId = initialCheckpointId ?? initialCheckpoint?.id
    if (!targetId) return flat
    const idx = flat.findIndex((it) => it.checkpoint.id === targetId)
    if (idx > 0) {
      return [flat[idx], ...flat.slice(0, idx), ...flat.slice(idx + 1)]
    }
    if (idx === 0) return flat
    if (initialCheckpoint) {
      return [
        {
          checkpoint: initialCheckpoint,
          stats: {
            view_count: 0,
            like_count: 0,
            nav_start_count: 0,
            confirm_count: initialCheckpoint.safety.confirm_count ?? 0,
            is_liked: false,
            popularity_score: 0,
          },
        },
        ...flat,
      ]
    }
    return flat
  }, [data?.pages, initialCheckpointId, initialCheckpoint])

  const activeCheckpoint = items[activeIndex]?.checkpoint ?? null
  const activeCommentsTarget = commentTarget ?? activeCheckpoint
  const { data: comments = [] } = useCheckpointComments(
    open ? activeCommentsTarget?.id : undefined
  )

  useEffect(() => {
    setReplyTarget(null)
  }, [activeCheckpoint?.id])

  const activeSlideSong = useMemo(() => {
    const primaryNotes = localize(activeCheckpoint?.notes, locale) || ""
    const fallbackNotes =
      locale === "km"
        ? (activeCheckpoint?.notes?.en ?? "")
        : (activeCheckpoint?.notes?.km ?? "")
    return (
      extractTrailerSongFromNotes(primaryNotes).song ||
      extractTrailerSongFromNotes(fallbackNotes).song
    )
  }, [activeCheckpoint, locale])

  const handleToggleMute = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    userExplicitlyMutedRef.current = next
    if (!next) {
      unlockBrowserAudioPlayback()
    }
    dispatchReelsAudioSync(next)
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new TrailerAudioPlayer()
    }
    if (next) {
      audioPlayerRef.current.pause()
    } else if (open && !embedVideoActive && activeCheckpoint) {
      audioPlayerRef.current.play(activeSlideSong, false, activeCheckpoint.id)
    }
    setMuted(next)
  }, [activeCheckpoint, activeSlideSong, embedVideoActive, open])

  const handleEnsureUnmuted = useCallback(() => {
    unlockBrowserAudioPlayback()
    if (userExplicitlyMutedRef.current || !mutedRef.current) return
    mutedRef.current = false
    dispatchReelsAudioSync(false)
    setMuted(false)
  }, [])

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

  const handleEmbedActiveChange = useCallback((active: boolean) => {
    if (active) {
      audioPlayerRef.current?.pause()
    }
    setEmbedVideoActive(active)
  }, [])

  // Play / pause MP3 trailer song ONLY on photo slides (resuming from exact position when unmuted or returning from embeds)
  useEffect(() => {
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new TrailerAudioPlayer()
    }
    const player = audioPlayerRef.current
    if (!open || items.length === 0) {
      player.stop()
      return
    }
    if (muted || embedVideoActive) {
      player.pause()
      return
    }
    player.play(activeSlideSong, false, activeCheckpoint?.id)
  }, [activeCheckpoint?.id, activeSlideSong, embedVideoActive, items.length, muted, open])

  useEffect(() => {
    return () => {
      audioPlayerRef.current?.dispose()
      audioPlayerRef.current = null
    }
  }, [])

  // Track active slide via IntersectionObserver + record view + paginate
  useEffect(() => {
    if (!open || !scrollContainerRef.current) return
    const root = scrollContainerRef.current
    const sections = Array.from(
      root.querySelectorAll<HTMLElement>("section[data-checkpoint-id]")
    )
    if (sections.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = entry.target.getAttribute("data-checkpoint-id")
            const idx = sections.indexOf(entry.target as HTMLElement)
            if (idx >= 0) {
              setActiveIndex(idx)
              if (
                idx >= items.length - 2 &&
                hasNextPage &&
                !isFetchingNextPage
              ) {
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

  const scrollToSlide = useCallback(
    (idx: number) => {
      const root = scrollContainerRef.current
      if (!root) return
      const clamped = Math.max(0, Math.min(idx, items.length - 1))
      root.scrollTo({ top: clamped * root.clientHeight, behavior: "smooth" })
    },
    [items.length]
  )

  // Keyboard navigation (ArrowUp/ArrowDown/Escape)
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      if (isTyping) {
        if (e.key === "Escape") target?.blur()
        return
      }
      if (commentTarget) {
        if (e.key === "Escape") setCommentTarget(null)
        return
      }
      if (e.key === "Escape") {
        if (cleanFullscreen) {
          setCleanFullscreen(false)
        } else {
          onClose()
        }
      }
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault()
        scrollToSlide(activeIndex + 1)
      }
      if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault()
        scrollToSlide(activeIndex - 1)
      }
      if (e.key === "m" || e.key === "M") {
        e.preventDefault()
        handleToggleMute()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    activeIndex,
    cleanFullscreen,
    commentTarget,
    handleToggleMute,
    onClose,
    open,
    scrollToSlide,
  ])

  useEffect(() => {
    if (!open || typeof document === "undefined") return
    const prevHtmlBg = document.documentElement.style.backgroundColor
    const prevBodyBg = document.body.style.backgroundColor
    document.documentElement.style.backgroundColor = "#000000"
    document.body.style.backgroundColor = "#000000"
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg
      document.body.style.backgroundColor = prevBodyBg
    }
  }, [open])

  if (!open) return null

  const submitCommentForTarget = (
    target: Checkpoint | null,
    e: React.FormEvent
  ) => {
    e.preventDefault()
    const trimmed = commentDraft.trim()
    if (!trimmed || !target) return
    if (!isSignedIn) {
      onRequireAuth()
      return
    }
    createComment.mutate(
      {
        checkpointId: target.id,
        content: trimmed,
        parentId: replyTarget?.id,
      },
      {
        onSuccess: () => {
          if (replyTarget?.id) {
            setExpandedReplyIds((prev) => ({
              ...prev,
              [replyTarget.id]: true,
            }))
          }
          setCommentDraft("")
          setReplyTarget(null)
        },
      }
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black text-white"
      onPointerMove={cleanFullscreen ? revealFsControls : undefined}
      onTouchStart={cleanFullscreen ? revealFsControls : undefined}
    >
      {/* Floating Exit Fullscreen Pill (glassy transparent + auto-hides after 3s) */}
      {cleanFullscreen && (
        <button
          type="button"
          onPointerEnter={revealFsControls}
          onClick={() => setCleanFullscreen(false)}
          className={`fixed top-[max(0.65rem,env(safe-area-inset-top))] right-[max(0.625rem,env(safe-area-inset-right))] z-50 inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur-md transition-opacity duration-500 hover:bg-black/55 ${
            fsControlsVisible ? "opacity-90" : "opacity-15 hover:opacity-100"
          }`}
          aria-label={t(locale, "reelExitFullscreen")}
        >
          <Minimize2 className="size-3.5" />
          <span>{t(locale, "reelExit")}</span>
        </button>
      )}

      {/* Desktop Left Comments Sidebar (synced with active Reel; hidden on mobile & cleanFullscreen) */}
      {!cleanFullscreen && (
        <aside className="z-40 hidden h-dvh shrink-0 flex-col p-3 pr-0 lg:flex lg:w-88 xl:w-[400px]">
          <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/90 text-white shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-2.5 border-b border-white/10 px-3.5 py-3">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={onClose}
                className="size-8 shrink-0 rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                aria-label={t(locale, "backToMap")}
              >
                <ArrowLeft className="size-4" />
              </Button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold tracking-tight">
                    {t(locale, "commentsTitle")}
                  </p>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/80">
                    {activeCheckpoint ? comments.length : 0}
                  </span>
                </div>
                {activeCheckpoint && (
                  <p className="truncate text-xs text-white/60">
                    {localize(activeCheckpoint.name, locale)} ·{" "}
                    {getProvinceLabel(activeCheckpoint.province, locale)}
                  </p>
                )}
              </div>
            </div>

            {activeCheckpoint && (
              <div className="space-y-1.5 border-b border-white/10 bg-white/3 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SafetyBadge
                    level={activeCheckpoint.safety.status}
                    isStale={activeCheckpoint.safety.is_stale}
                    locale={locale}
                  />
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/80">
                    <CategoryPinIcon category={activeCheckpoint.category} size={13} />
                    {getCategoryLabel(activeCheckpoint.category, locale)}
                  </span>
                </div>
                {(localize(activeCheckpoint.safety.summary, locale) ||
                  parseNotesAndSocialLinks(
                    localize(activeCheckpoint.notes, locale) || ""
                  ).cleanText) && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-white/70">
                    {localize(activeCheckpoint.safety.summary, locale) ||
                      parseNotesAndSocialLinks(
                        localize(activeCheckpoint.notes, locale) || ""
                      ).cleanText}
                  </p>
                )}
              </div>
            )}

            <ReelsCommentsBody
              variant="dark"
              inputRef={desktopCommentInputRef}
              checkpointId={activeCheckpoint?.id}
              comments={activeCheckpoint ? comments : []}
              locale={locale}
              showAll={
                Boolean(activeCheckpoint) &&
                showAllCommentsForId === activeCheckpoint?.id
              }
              onToggleShowAll={() => {
                if (!activeCheckpoint) return
                setShowAllCommentsForId((prev) =>
                  prev === activeCheckpoint.id ? null : activeCheckpoint.id
                )
              }}
              expandedReplyIds={expandedReplyIds}
              onToggleReplyExpand={(cid) =>
                setExpandedReplyIds((prev) => ({
                  ...prev,
                  [cid]: !prev[cid],
                }))
              }
              replyTarget={replyTarget}
              onSetReplyTarget={setReplyTarget}
              commentDraft={commentDraft}
              onCommentDraftChange={setCommentDraft}
              isSubmitting={createComment.isPending}
              onInlinePlayChange={handleEmbedActiveChange}
              onSubmit={(e) => submitCommentForTarget(activeCheckpoint, e)}
            />
          </div>
        </aside>
      )}

      {/* Main Reels Feed Stage */}
      <div className="relative h-dvh min-w-0 flex-1 overflow-hidden">
        {/* Top Floating Bar (hidden in clean fullscreen) */}
        {!cleanFullscreen && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-40 flex flex-col gap-2 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.85rem))] pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(0.75rem,env(safe-area-inset-left))] lg:px-7 lg:pt-7">
            <div className="flex items-center justify-between gap-1 sm:gap-2">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={onClose}
                className="pointer-events-auto size-8 shrink-0 rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md hover:bg-black/80 hover:text-white sm:size-9 lg:invisible lg:pointer-events-none"
                aria-label={t(locale, "backToMap")}
              >
                <ArrowLeft className="size-3.5 sm:size-4" />
              </Button>

            {/* Feed Tabs: Trending | Nearby | Province */}
            <div className="pointer-events-auto no-scrollbar flex min-w-0 shrink items-center gap-0.5 overflow-x-auto rounded-full border border-white/15 bg-black/60 p-0.5 backdrop-blur-md sm:gap-1 sm:p-1">
              {(
                [
                  {
                    id: "trending",
                    label: t(locale, "trendingNow"),
                    icon: Flame,
                  },
                  {
                    id: "nearby",
                    label: t(locale, "nearbyPlaces"),
                    icon: MapPin,
                  },
                  {
                    id: "province",
                    label: t(locale, "byProvince"),
                    icon: Compass,
                  },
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
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition sm:px-3 sm:text-xs ${
                    tab === id
                      ? "bg-white text-zinc-950 shadow"
                      : "text-white/80 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`size-3 shrink-0 ${id === "trending" && tab === id ? "text-orange-500" : ""}`}
                  />
                  {label}
                </button>
              ))}
            </div>

            {/* Desktop Up/Down + Clean Fullscreen + Sound Toggle */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <div className="hidden items-center gap-0.5 rounded-full border border-white/15 bg-black/60 p-0.5 backdrop-blur-md md:inline-flex">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={activeIndex <= 0}
                  onClick={() => scrollToSlide(activeIndex - 1)}
                  className="size-7 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-30 sm:size-8"
                  aria-label={t(locale, "reelPrevPlace")}
                >
                  <ChevronUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={activeIndex >= items.length - 1}
                  onClick={() => scrollToSlide(activeIndex + 1)}
                  className="size-7 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-30 sm:size-8"
                  aria-label={t(locale, "reelNextPlace")}
                >
                  <ChevronDown className="size-4" />
                </Button>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  setFsControlsVisible(true)
                  setCleanFullscreen(true)
                }}
                className="size-8 shrink-0 rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md hover:bg-black/80 hover:text-white sm:size-9"
                title={t(locale, "reelFullScreenClean")}
                aria-label={t(locale, "reelFullScreen")}
              >
                <Maximize2 className="size-3.5 sm:size-4" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={handleToggleMute}
                className="size-8 shrink-0 rounded-full border border-white/15 bg-black/60 text-white backdrop-blur-md hover:bg-black/80 hover:text-white sm:size-9"
                aria-label={
                  muted ? t(locale, "reelUnmute") : t(locale, "reelMute")
                }
              >
                {muted ? (
                  <VolumeX className="size-4" />
                ) : (
                  <Volume2 className="size-4 text-sky-400" />
                )}
              </Button>
            </div>
          </div>

          {/* Province filter pills when Province tab is active */}
          {tab === "province" && (
            <div className="pointer-events-auto no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedProvince("ALL")}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                  selectedProvince === "ALL"
                    ? "bg-blue-600 text-white"
                    : "bg-black/50 text-white/80"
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
                    selectedProvince === p.value
                      ? "bg-blue-600 text-white"
                      : "bg-black/50 text-white/80"
                  }`}
                >
                  {getProvinceLabel(p.value, locale)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Vertical Snap Scroll Feed */}
      <div
        ref={scrollContainerRef}
        className="h-dvh w-full snap-y snap-mandatory overflow-y-auto scroll-smooth"
      >
        {isLoading && items.length === 0 ? (
          <div className="flex h-dvh items-center justify-center text-sm text-white/75">
            {t(locale, "loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
            <Compass className="size-10 text-white/50" />
            <p className="text-sm text-white/75">
              {t(locale, "noCheckpoints")}
            </p>
          </div>
        ) : (
          items.map((item, idx) => (
            <ReelSlide
              key={item.checkpoint.id}
              item={item}
              isActive={idx === activeIndex}
              muted={muted}
              cleanFullscreen={cleanFullscreen}
              hasProvinceBar={tab === "province"}
              fsControlsVisible={fsControlsVisible}
              locale={locale}
              isBookmarked={bookmarkedIds.has(item.checkpoint.id)}
              likedOverride={likeOverrides[item.checkpoint.id]}
              onEmbedActiveChange={handleEmbedActiveChange}
              onRevealFsControls={revealFsControls}
              onToggleMute={handleToggleMute}
              onEnsureUnmuted={handleEnsureUnmuted}
              onToggleLike={(cp, currentlyLiked, currentCount) => {
                if (!isSignedIn) {
                  showToast(t(locale, "signInToLike"))
                  onRequireAuth()
                  return
                }
                const optimisticLiked = !currentlyLiked
                const optimisticCount = Math.max(
                  0,
                  currentCount + (optimisticLiked ? 1 : -1)
                )
                setLikeOverrides((prev) => ({
                  ...prev,
                  [cp.id]: {
                    liked: optimisticLiked,
                    likeCount: optimisticCount,
                  },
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
                      [cp.id]: {
                        liked: currentlyLiked,
                        likeCount: currentCount,
                      },
                    }))
                  },
                })
              }}
              onOpenComments={(cp) => {
                const isDesktopSplit =
                  !cleanFullscreen &&
                  typeof window !== "undefined" &&
                  window.matchMedia("(min-width: 1024px)").matches
                if (isDesktopSplit) {
                  desktopCommentInputRef.current?.focus()
                  return
                }
                setCommentTarget(cp)
              }}
              onToggleBookmark={onToggleBookmark}
              onShare={(cp) => {
                const shareUrl = `${window.location.origin}/?place=${encodeURIComponent(cp.id)}`
                if (navigator.share) {
                  void navigator
                    .share({
                      title: localize(cp.name, locale),
                      text:
                        localize(cp.notes, locale) ||
                        localize(cp.safety.summary, locale),
                      url: shareUrl,
                    })
                    .catch(() => {})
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
      </div>

      {/* Inline Slide-Up Comments Sheet (Mobile / Tablet / Fullscreen overlay) */}
      {commentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs"
          onClick={() => {
            setCommentTarget(null)
            setReplyTarget(null)
          }}
        >
          <div
            className="flex max-h-[calc(100%-env(safe-area-inset-top)-1rem)] w-full flex-col rounded-t-3xl bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-foreground shadow-2xl md:max-w-115 md:px-0"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1 w-10 rounded-full bg-muted-foreground/25" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold tracking-tight">
                    {t(locale, "commentsTitle")}
                  </p>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {comments.length}
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {localize(commentTarget.name, locale)}
                </p>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="size-8 rounded-full bg-muted/60 hover:bg-muted"
                onClick={() => {
                  setCommentTarget(null)
                  setReplyTarget(null)
                }}
              >
                <X className="size-4" />
              </Button>
            </div>

            <ReelsCommentsBody
              variant="sheet"
              checkpointId={commentTarget.id}
              comments={comments}
              locale={locale}
              showAll={showAllCommentsForId === commentTarget.id}
              onToggleShowAll={() =>
                setShowAllCommentsForId((prev) =>
                  prev === commentTarget.id ? null : commentTarget.id
                )
              }
              expandedReplyIds={expandedReplyIds}
              onToggleReplyExpand={(cid) =>
                setExpandedReplyIds((prev) => ({
                  ...prev,
                  [cid]: !prev[cid],
                }))
              }
              replyTarget={replyTarget}
              onSetReplyTarget={setReplyTarget}
              commentDraft={commentDraft}
              onCommentDraftChange={setCommentDraft}
              isSubmitting={createComment.isPending}
              onInlinePlayChange={handleEmbedActiveChange}
              onSubmit={(e) => submitCommentForTarget(commentTarget, e)}
            />
          </div>
        </div>
      )}

      {/* Floating Toast */}
      {toastMsg && (
        <div className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+4.5rem)] left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-white/15">
          {toastMsg}
        </div>
      )}
    </div>
  )
}
