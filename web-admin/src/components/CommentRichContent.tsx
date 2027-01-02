import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ExternalLink, Play, X } from "lucide-react"
import { API_BASE, api } from "@/api/client"
import type { CheckpointComment, Locale } from "@/api/types"
import { LiveSocialEmbed } from "@/components/LiveSocialEmbed"
import {
  canonicalizeFacebookVideoUrl,
  extractFacebookPreview,
  extractFirstCommentUrl,
  extractTikTokEmbedUrl,
  extractTikTokVideoId,
  extractYouTubeEmbedUrl,
  extractYouTubeVideoId,
  formatCompactUrlLabel,
  formatFacebookPageLabel,
  isFacebookPageOrProfileUrl,
  isVideoUrl,
  normalizeExternalUrl,
  tokenizeCommentText,
} from "@/lib/comment-links"
import { t } from "@/lib/i18n"
import {
  buildFacebookVideoEmbedUrl,
  buildTikTokEmbedUrl,
  unlockBrowserAudioPlayback,
} from "@/lib/social-player-audio"

const COMMENT_VIDEO_ACTIVATE_EVENT = "dengler:comment-video-activate"
let currentActiveCommentVideoKey: string | null = null

function activateCommentVideo(key: string) {
  currentActiveCommentVideoKey = key
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<string>(COMMENT_VIDEO_ACTIVATE_EVENT, { detail: key })
    )
  }
}

export function CommentTextWithLinks({
  text,
  dark = false,
}: {
  text: string
  dark?: boolean
}) {
  const tokens = tokenizeCommentText(text)
  if (tokens.length === 0) return null
  return (
    <>
      {tokens.map((tok, i) => {
        if (tok.type === "link" && tok.href) {
          return (
            <a
              key={i}
              href={tok.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title={tok.href}
              className={`break-all underline underline-offset-2 transition hover:opacity-80 ${
                dark ? "text-sky-400" : "text-primary"
              }`}
            >
              {tok.label || tok.value}
            </a>
          )
        }
        return <span key={i}>{tok.value}</span>
      })}
    </>
  )
}

function CommentVideoAttachment({
  src,
  playerKey,
  onPlayChange,
}: {
  src: string
  playerKey: string
  onPlayChange?: (playing: boolean) => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return
    const onActivate = (e: Event) => {
      const nextKey = (e as CustomEvent<string>).detail
      if (nextKey !== playerKey && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause()
      }
    }
    window.addEventListener(COMMENT_VIDEO_ACTIVATE_EVENT, onActivate)
    return () => {
      window.removeEventListener(COMMENT_VIDEO_ACTIVATE_EVENT, onActivate)
      if (currentActiveCommentVideoKey === playerKey) {
        currentActiveCommentVideoKey = null
        onPlayChange?.(false)
      }
    }
  }, [onPlayChange, playerKey])

  return (
    <video
      ref={videoRef}
      src={src}
      controls
      playsInline
      preload="metadata"
      onPlay={() => {
        activateCommentVideo(playerKey)
        onPlayChange?.(true)
      }}
      onPause={() => {
        if (currentActiveCommentVideoKey === playerKey) {
          currentActiveCommentVideoKey = null
          onPlayChange?.(false)
        }
      }}
      onEnded={() => {
        if (currentActiveCommentVideoKey === playerKey) {
          currentActiveCommentVideoKey = null
          onPlayChange?.(false)
        }
      }}
      className="max-h-44 w-full rounded-xl border bg-black object-cover"
    />
  )
}

function SocialCommentPreview({
  playerKey,
  platform,
  initialEmbedUrl,
  originalUrl,
  creator,
  locale,
  compact = false,
  dark = false,
  onInlinePlayChange,
}: {
  playerKey: string
  platform: "youtube" | "tiktok" | "facebook"
  initialEmbedUrl: string | null
  originalUrl: string
  creator?: string
  locale: Locale
  compact?: boolean
  dark?: boolean
  onInlinePlayChange?: (playing: boolean) => void
}) {
  const [inlineOpen, setInlineOpen] = useState(false)

  // Pause/close this video automatically when any other comment video starts playing.
  useEffect(() => {
    if (typeof window === "undefined") return
    const onActivate = (e: Event) => {
      const nextKey = (e as CustomEvent<string>).detail
      if (nextKey !== playerKey) {
        setInlineOpen(false)
      }
    }
    window.addEventListener(COMMENT_VIDEO_ACTIVATE_EVENT, onActivate)
    return () => {
      window.removeEventListener(COMMENT_VIDEO_ACTIVATE_EVENT, onActivate)
      if (currentActiveCommentVideoKey === playerKey) {
        currentActiveCommentVideoKey = null
        onInlinePlayChange?.(false)
      }
    }
  }, [onInlinePlayChange, playerKey])

  const shouldResolve =
    platform !== "youtube" &&
    (!compact || !initialEmbedUrl || inlineOpen)
  const { data: resolved } = useQuery({
    queryKey: ["social-resolve", originalUrl],
    queryFn: () => api.resolveSocialUrl(originalUrl),
    enabled: shouldResolve,
    staleTime: 30 * 60_000,
    retry: false,
  })

  const embedUrl = initialEmbedUrl || resolved?.embed_url || null
  const externalUrl = resolved?.resolved_url || originalUrl
  const ytId =
    platform === "youtube" ? extractYouTubeVideoId(externalUrl) : null
  const thumbnailUrl =
    resolved?.thumbnail_url ||
    (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined)

  const toggleInline = () => {
    const next = !inlineOpen
    if (next) {
      unlockBrowserAudioPlayback()
      activateCommentVideo(playerKey)
      onInlinePlayChange?.(true)
    } else {
      if (currentActiveCommentVideoKey === playerKey) {
        currentActiveCommentVideoKey = null
      }
      onInlinePlayChange?.(false)
    }
    setInlineOpen(next)
  }

  // If Facebook link is a Page/Account (not a video), render a clean link card without an inline video player.
  if (platform === "facebook" && !embedUrl && isFacebookPageOrProfileUrl(externalUrl)) {
    const pageName = formatFacebookPageLabel(externalUrl)
    return (
      <a
        href={externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2.5 rounded-xl border border-blue-500/30 bg-blue-950/90 px-3 py-2 text-white transition hover:opacity-95"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
            f
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold">{pageName}</p>
            <p className="truncate text-[10px] text-white/65">
              {formatCompactUrlLabel(externalUrl)}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10.5px] font-semibold">
          <ExternalLink className="size-3" />
          Facebook
        </span>
      </a>
    )
  }

  const canTryPlay = Boolean(
    embedUrl ||
      resolved?.video_url ||
      platform === "tiktok" ||
      platform === "facebook"
  )
  const badgeLabel =
    platform === "tiktok"
      ? creator
        ? `TikTok · ${creator}`
        : t(locale, "tiktokVideoLabel")
      : platform === "youtube"
        ? "YouTube"
        : t(locale, "facebookVideoLabel")

  const cardClasses =
    platform === "facebook"
      ? dark
        ? "border-blue-400/25 bg-blue-950/50"
        : "border-blue-500/25 bg-blue-950/90 text-white"
      : platform === "youtube"
        ? dark
          ? "border-red-400/25 bg-red-950/45"
          : "border-red-500/25 bg-zinc-900 text-white"
        : dark
          ? "border-white/15 bg-white/5"
          : "border-zinc-800 bg-zinc-950 text-white"

  const isVertical =
    platform === "tiktok" ||
    /\/(?:reel|reels|shorts)\b/i.test(externalUrl)

  const pausedPreviewEmbedUrl = (() => {
    if (inlineOpen || compact || thumbnailUrl || !embedUrl) return null
    if (platform === "tiktok") {
      const ttId = extractTikTokVideoId(externalUrl)
      if (!ttId) return null
      return buildTikTokEmbedUrl(ttId, true).replace("autoplay=1", "autoplay=0")
    }
    if (platform === "facebook") {
      return buildFacebookVideoEmbedUrl(
        canonicalizeFacebookVideoUrl(externalUrl),
        true
      ).replace("autoplay=true", "autoplay=false")
    }
    return null
  })()

  return (
    <div className={`overflow-hidden rounded-xl border ${cardClasses}`}>
      {/* Header Row (always visible so users can play/stop one comment video at a time) */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-white">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
              platform === "facebook"
                ? "bg-blue-600 text-white"
                : platform === "youtube"
                  ? "bg-red-600 text-white"
                  : "bg-white/15 text-white"
            }`}
          >
            {platform === "facebook" ? "f" : platform === "youtube" ? "▶" : "♪"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold">
              {resolved?.title || badgeLabel}
            </p>
            <p className="truncate text-[10px] text-white/65">
              {formatCompactUrlLabel(externalUrl)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {canTryPlay && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                toggleInline()
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition ${
                inlineOpen
                  ? "bg-white/20 text-white hover:bg-white/30"
                  : "bg-white text-zinc-900 hover:bg-white/90"
              }`}
            >
              {inlineOpen ? (
                <>
                  <X className="size-3" />
                  {t(locale, "close")}
                </>
              ) : (
                <>
                  <Play className="size-2.5 fill-current" />
                  {t(locale, "watch")}
                </>
              )}
            </button>
          )}
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={t(locale, "reelOpenPlatform", { platform: badgeLabel })}
            className="inline-flex size-7 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      {/* Visual Video Preview (thumbnail or paused video frame) until user clicks Play */}
      {!compact && !inlineOpen && (thumbnailUrl || pausedPreviewEmbedUrl) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggleInline()
          }}
          aria-label={t(locale, "watch")}
          className={`group relative block w-full cursor-pointer overflow-hidden border-t border-white/10 bg-black ${
            isVertical ? "mx-auto max-w-75" : ""
          }`}
        >
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={resolved?.title || badgeLabel}
              referrerPolicy="no-referrer"
              className={`w-full object-cover opacity-90 transition group-hover:scale-[1.02] group-hover:opacity-100 ${
                isVertical ? "h-80" : "aspect-video"
              }`}
            />
          ) : (
            <iframe
              src={pausedPreviewEmbedUrl ?? ""}
              title={resolved?.title || badgeLabel}
              tabIndex={-1}
              className={`pointer-events-none w-full border-0 bg-black ${
                isVertical ? "h-80" : "aspect-video"
              }`}
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/35">
            <span className="flex size-12 items-center justify-center rounded-full bg-white/95 text-zinc-900 shadow-xl ring-4 ring-black/20 transition group-hover:scale-105">
              <Play className="size-5 translate-x-0.5 fill-current" />
            </span>
          </span>
        </button>
      )}

      {/* Active Single-Video Inline Player (only mounted while this comment video is active) */}
      {inlineOpen && (
        <div className="border-t border-white/10 bg-black">
          {resolved?.video_url ? (
            <video
              src={resolved.video_url}
              poster={thumbnailUrl}
              controls
              autoPlay
              muted={false}
              playsInline
              onLoadedMetadata={(e) => {
                e.currentTarget.muted = false
                e.currentTarget.volume = 1
              }}
              className="h-auto max-h-105 w-full object-contain"
            />
          ) : embedUrl ? (
            <LiveSocialEmbed
              idKey={`comment-${playerKey}-${externalUrl}`}
              platform={platform}
              url={externalUrl}
              title={
                platform === "tiktok"
                  ? t(locale, "tiktokVideoTitle")
                  : platform === "youtube"
                    ? t(locale, "youtubeVideoTitle")
                    : t(locale, "facebookVideoTitle")
              }
              isActive
              muted={false}
              compact={compact}
              className={
                compact
                  ? isVertical
                    ? "block h-112 w-full overflow-hidden bg-black"
                    : "aspect-video w-full overflow-hidden bg-black"
                  : isVertical
                    ? "mx-auto block h-120 w-full max-w-85 overflow-hidden bg-black"
                    : "aspect-video w-full overflow-hidden bg-black"
              }
            />
          ) : (
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-[11px] text-white/75">
              <span className="truncate">
                {resolved?.reason ||
                  t(locale, "reelTapToWatch", { platform: badgeLabel })}
              </span>
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 font-semibold text-sky-400 underline"
              >
                {t(locale, "reelOpenPlatform", { platform: badgeLabel })}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function CommentAttachments({
  comment,
  locale,
  compact = false,
  dark = false,
  onInlinePlayChange,
}: {
  comment: CheckpointComment
  locale: Locale
  compact?: boolean
  dark?: boolean
  onInlinePlayChange?: (playing: boolean) => void
}) {
  const candidateUrl = extractFirstCommentUrl(
    comment.content,
    comment.link_url
  )
  const ytEmbed = candidateUrl ? extractYouTubeEmbedUrl(candidateUrl) : null
  const ttPreview =
    !ytEmbed && candidateUrl ? extractTikTokEmbedUrl(candidateUrl) : null
  const fbPreview =
    !ytEmbed && !ttPreview && candidateUrl
      ? extractFacebookPreview(candidateUrl)
      : null
  const normalizedLink = comment.link_url
    ? normalizeExternalUrl(comment.link_url)
    : ""
  const mediaList = comment.media_urls ?? []
  const hasSocialPreview = Boolean(ytEmbed || ttPreview || fbPreview)

  if (!normalizedLink && !hasSocialPreview && mediaList.length === 0) {
    return null
  }

  return (
    <div className="mt-2 space-y-2">
      {normalizedLink && (
        <a
          href={normalizedLink}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            dark
              ? "border-sky-400/25 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
              : "border-primary/25 bg-primary/10 text-primary hover:bg-primary/15"
          }`}
        >
          <ExternalLink className="size-3 shrink-0" />
          <span className="truncate">
            {formatCompactUrlLabel(normalizedLink)}
          </span>
        </a>
      )}

      {ytEmbed && (
        <SocialCommentPreview
          playerKey={`${comment.id}:yt:${candidateUrl}`}
          platform="youtube"
          initialEmbedUrl={ytEmbed}
          originalUrl={candidateUrl}
          locale={locale}
          compact={compact}
          dark={dark}
          onInlinePlayChange={onInlinePlayChange}
        />
      )}

      {ttPreview && (
        <SocialCommentPreview
          playerKey={`${comment.id}:tt:${ttPreview.originalUrl}`}
          platform="tiktok"
          initialEmbedUrl={ttPreview.embedUrl}
          originalUrl={ttPreview.originalUrl}
          creator={ttPreview.creator}
          locale={locale}
          compact={compact}
          dark={dark}
          onInlinePlayChange={onInlinePlayChange}
        />
      )}

      {fbPreview && (
        <SocialCommentPreview
          playerKey={`${comment.id}:fb:${fbPreview.originalUrl}`}
          platform="facebook"
          initialEmbedUrl={fbPreview.embedUrl}
          originalUrl={fbPreview.originalUrl}
          locale={locale}
          compact={compact}
          dark={dark}
          onInlinePlayChange={onInlinePlayChange}
        />
      )}

      {mediaList.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {mediaList.map((rawUrl, idx) => {
            const src = rawUrl.startsWith("http")
              ? rawUrl
              : `${API_BASE}${rawUrl}`
            return isVideoUrl(rawUrl) ? (
              <CommentVideoAttachment
                key={idx}
                src={src}
                playerKey={`${comment.id}:video:${idx}:${rawUrl}`}
                onPlayChange={onInlinePlayChange}
              />
            ) : (
              <a
                key={idx}
                href={src}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={src}
                  alt={t(locale, "feedbackAttachment")}
                  className="h-28 w-full rounded-xl border object-cover transition hover:opacity-90"
                />
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}
