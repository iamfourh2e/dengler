import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import {
  canonicalizeFacebookVideoUrl,
  extractTikTokVideoId,
  extractYouTubeVideoId,
  isFacebookPageOrProfileUrl,
  isFacebookVideoUrl,
} from "@/lib/comment-links"
import {
  REELS_AUDIO_SYNC_EVENT,
  buildFacebookVideoEmbedUrl,
  buildTikTokEmbedUrl,
  buildYouTubeEmbedUrl,
  loadFacebookSdk,
  sendYouTubeListeningHandshake,
  syncFacebookPlayerAudio,
  syncTikTokIframeAudio,
  syncYouTubeIframeAudio,
  type FbVideoPlayerInstance,
} from "@/lib/social-player-audio"

export type SocialEmbedPlatform = "facebook" | "youtube" | "tiktok"

export function buildSocialPlayerUrl(
  platform: SocialEmbedPlatform,
  url: string,
  muted: boolean
): string | null {
  if (platform === "youtube") {
    const id = extractYouTubeVideoId(url)
    if (!id) return null
    const origin =
      typeof window !== "undefined" ? window.location.origin : undefined
    return buildYouTubeEmbedUrl(id, muted, origin)
  }
  if (platform === "tiktok") {
    const id = extractTikTokVideoId(url)
    if (!id) return null
    return buildTikTokEmbedUrl(id, muted)
  }
  if (isFacebookVideoUrl(url)) {
    return buildFacebookVideoEmbedUrl(
      canonicalizeFacebookVideoUrl(url),
      muted
    )
  }
  if (isFacebookPageOrProfileUrl(url)) {
    return null
  }
  return `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url)}&show_text=true`
}

interface LiveSocialEmbedProps {
  idKey: string
  platform: SocialEmbedPlatform
  url: string
  title: string
  isActive: boolean
  muted: boolean
  listenGlobalSync?: boolean
  cleanFullscreen?: boolean
  compact?: boolean
  className?: string
}

export function LiveSocialEmbed({
  idKey,
  platform,
  url,
  title,
  isActive,
  muted,
  listenGlobalSync = false,
  cleanFullscreen = false,
  compact = false,
  className,
}: LiveSocialEmbedProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const fbWrapRef = useRef<HTMLDivElement | null>(null)
  const fbPlayerRef = useRef<FbVideoPlayerInstance | null>(null)
  const retryTimersRef = useRef<number[]>([])
  const unmuteEnforceUntilRef = useRef(0)
  const mutedRef = useRef(muted)
  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  const rawId = useId().replace(/[:]/g, "")
  const fbDomId = `fb-reel-${rawId}`

  const clearRetryTimers = useCallback(() => {
    for (const timer of retryTimersRef.current) {
      window.clearTimeout(timer)
    }
    retryTimersRef.current = []
  }, [])

  const isFbVideo =
    platform === "facebook" &&
    /\/(reel|reels|videos|watch)\b|fb\.watch/i.test(url)
  const [fbMode, setFbMode] = useState<"sdk" | "fallback">("sdk")

  const [lockedSrc, setLockedSrc] = useState<string | null>(() =>
    buildSocialPlayerUrl(platform, url, muted)
  )

  useEffect(() => {
    setLockedSrc(buildSocialPlayerUrl(platform, url, mutedRef.current))
    setFbMode("sdk")
    fbPlayerRef.current = null
    if (!mutedRef.current) {
      unmuteEnforceUntilRef.current = Date.now() + 4500
    }
    return clearRetryTimers
  }, [clearRetryTimers, idKey, platform, url, isActive])

  const syncNow = useCallback(
    (nextMuted: boolean) => {
      if (platform === "youtube") {
        syncYouTubeIframeAudio(iframeRef.current, nextMuted)
      } else if (platform === "tiktok") {
        syncTikTokIframeAudio(iframeRef.current, nextMuted)
      } else if (isFbVideo && fbPlayerRef.current) {
        syncFacebookPlayerAudio(fbPlayerRef.current, nextMuted)
      }
    },
    [platform, isFbVideo]
  )

  const scheduleUnmuteRetries = useCallback(() => {
    clearRetryTimers()
    if (mutedRef.current) return
    unmuteEnforceUntilRef.current = Date.now() + 4500
    for (const delay of [150, 450, 950, 1700, 2600]) {
      const id = window.setTimeout(() => {
        if (!mutedRef.current) {
          syncNow(false)
        }
      }, delay)
      retryTimersRef.current.push(id)
    }
  }, [clearRetryTimers, syncNow])

  useEffect(() => {
    if (!isActive || !listenGlobalSync) return
    const onSync = (ev: Event) => {
      const nextMuted = (ev as CustomEvent<{ muted: boolean }>).detail?.muted
      if (typeof nextMuted === "boolean") {
        syncNow(nextMuted)
        if (!nextMuted) {
          scheduleUnmuteRetries()
        } else {
          clearRetryTimers()
        }
      }
    }
    window.addEventListener(REELS_AUDIO_SYNC_EVENT, onSync)
    return () => window.removeEventListener(REELS_AUDIO_SYNC_EVENT, onSync)
  }, [
    clearRetryTimers,
    isActive,
    listenGlobalSync,
    scheduleUnmuteRetries,
    syncNow,
  ])

  useEffect(() => {
    if (!isActive) return
    syncNow(muted)
    if (!muted) {
      scheduleUnmuteRetries()
    } else {
      clearRetryTimers()
    }
  }, [clearRetryTimers, isActive, muted, scheduleUnmuteRetries, syncNow])

  // Listen to TikTok & YouTube player events so late-loading or auto-muted embeds immediately unmute when host sound is ON.
  useEffect(() => {
    if (!isActive || (platform !== "tiktok" && platform !== "youtube")) return
    const onMessage = (event: MessageEvent) => {
      if (
        iframeRef.current?.contentWindow &&
        event.source !== iframeRef.current.contentWindow
      ) {
        return
      }
      let data: Record<string, unknown> | null = null
      if (typeof event.data === "string") {
        try {
          data = JSON.parse(event.data) as Record<string, unknown>
        } catch {
          return
        }
      } else if (event.data && typeof event.data === "object") {
        data = event.data as Record<string, unknown>
      }
      if (!data) return

      if (platform === "tiktok" && data["x-tiktok-player"]) {
        if (data.type === "onPlayerReady") {
          syncTikTokIframeAudio(iframeRef.current, mutedRef.current)
        } else if (
          data.type === "onMute" &&
          (data.value === true || data.muted === true) &&
          !mutedRef.current &&
          Date.now() <= unmuteEnforceUntilRef.current
        ) {
          syncTikTokIframeAudio(iframeRef.current, false)
        }
      } else if (platform === "youtube") {
        const info = data.info as Record<string, unknown> | undefined
        if (data.event === "onReady") {
          syncYouTubeIframeAudio(iframeRef.current, mutedRef.current)
        } else if (
          data.event === "infoDelivery" &&
          info?.muted === true &&
          !mutedRef.current &&
          Date.now() <= unmuteEnforceUntilRef.current
        ) {
          syncYouTubeIframeAudio(iframeRef.current, false)
        }
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [isActive, platform])

  // Facebook Embedded Video Player SDK with automatic plugins/video.php fallback.
  useEffect(() => {
    if (!isActive || !isFbVideo || fbMode !== "sdk") return
    let cancelled = false
    let readyTimeout: number | null = null
    let attachedHandler:
      | ((payload: {
          type?: string
          id?: string
          instance?: FbVideoPlayerInstance
        }) => void)
      | null = null
    let loadedSdk: Awaited<ReturnType<typeof loadFacebookSdk>> = null

    const canonicalHref = canonicalizeFacebookVideoUrl(url)
    const hostEl = fbWrapRef.current
    if (!hostEl) return

    const isLikelyReel = /\/(?:reel|reels)\b/i.test(canonicalHref)
    const hostW = hostEl.clientWidth || (compact ? 320 : 420)
    const hostH = hostEl.clientHeight || (compact ? 340 : 560)
    const maxWForHeight = isLikelyReel
      ? Math.round(hostH * 0.72)
      : Math.round(hostH * 1.45)
    const width = Math.max(
      240,
      Math.min(Math.round(hostW), maxWForHeight, compact ? 360 : 640)
    )
    hostEl.innerHTML = ""
    const fbDiv = document.createElement("div")
    fbDiv.id = fbDomId
    fbDiv.className = "fb-video"
    fbDiv.setAttribute("data-href", canonicalHref)
    fbDiv.setAttribute("data-width", String(width))
    fbDiv.setAttribute("data-show-text", "false")
    fbDiv.setAttribute("data-autoplay", "true")
    fbDiv.setAttribute("data-allowfullscreen", "true")
    fbDiv.style.transformOrigin = "center center"
    hostEl.appendChild(fbDiv)

    const fitFbScale = () => {
      const availW = hostEl.clientWidth
      const availH = hostEl.clientHeight
      if (!availW || !availH) return
      const iframe = fbDiv.querySelector("iframe")
      const naturalW =
        iframe?.offsetWidth || fbDiv.scrollWidth || fbDiv.offsetWidth
      const naturalH =
        iframe?.offsetHeight || fbDiv.scrollHeight || fbDiv.offsetHeight
      if (!naturalW || !naturalH) return
      const scale = Math.min(availW / naturalW, availH / naturalH, 1.35)
      fbDiv.style.transform =
        Math.abs(scale - 1) > 0.02 ? `scale(${scale.toFixed(4)})` : ""
    }

    const resizeObs = new ResizeObserver(fitFbScale)
    resizeObs.observe(hostEl)
    const mutObs = new MutationObserver(() => {
      const iframe = fbDiv.querySelector("iframe")
      if (iframe) resizeObs.observe(iframe)
      fitFbScale()
    })
    mutObs.observe(fbDiv, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "width", "height"],
    })

    readyTimeout = window.setTimeout(() => {
      if (!cancelled && !fbPlayerRef.current) {
        setFbMode("fallback")
      }
    }, 4000)

    void loadFacebookSdk(3500).then((sdk) => {
      if (cancelled) return
      if (!sdk) {
        setFbMode("fallback")
        return
      }
      loadedSdk = sdk
      const onReady = (payload: {
        type?: string
        id?: string
        instance?: FbVideoPlayerInstance
      }) => {
        if (cancelled) return
        if (
          payload.type === "video" &&
          payload.instance &&
          (!payload.id || payload.id === fbDomId)
        ) {
          fbPlayerRef.current = payload.instance
          if (readyTimeout !== null) {
            window.clearTimeout(readyTimeout)
            readyTimeout = null
          }
          fitFbScale()
          window.setTimeout(fitFbScale, 250)
          syncFacebookPlayerAudio(payload.instance, mutedRef.current)
          if (!mutedRef.current) {
            window.setTimeout(() => {
              if (!mutedRef.current && payload.instance?.isMuted?.()) {
                syncFacebookPlayerAudio(payload.instance, false)
              }
            }, 350)
            window.setTimeout(() => {
              if (!mutedRef.current && payload.instance?.isMuted?.()) {
                syncFacebookPlayerAudio(payload.instance, false)
              }
            }, 900)
          }
        }
      }
      attachedHandler = onReady
      sdk.Event.subscribe("xfbml.ready", onReady)
      try {
        sdk.XFBML.parse(hostEl)
      } catch {
        setFbMode("fallback")
      }
    })

    return () => {
      cancelled = true
      resizeObs.disconnect()
      mutObs.disconnect()
      if (readyTimeout !== null) window.clearTimeout(readyTimeout)
      if (loadedSdk && attachedHandler && loadedSdk.Event.unsubscribe) {
        try {
          loadedSdk.Event.unsubscribe(
            "xfbml.ready",
            attachedHandler as (...args: unknown[]) => void
          )
        } catch {
          // ignore
        }
      }
      fbPlayerRef.current = null
      hostEl.innerHTML = ""
    }
  }, [compact, fbDomId, fbMode, isActive, isFbVideo, url])

  if (isFbVideo && fbMode === "sdk") {
    return (
      <div
        className={
          className ??
          `relative flex h-full w-full items-center justify-center overflow-hidden bg-black ${
            cleanFullscreen ? "rounded-none" : "rounded-2xl"
          }`
        }
      >
        <div
          ref={fbWrapRef}
          className="flex h-full w-full items-center justify-center overflow-hidden [&_.fb-video]:flex [&_.fb-video]:items-center [&_.fb-video]:justify-center"
        />
      </div>
    )
  }

  const isVerticalEmbed =
    (platform === "youtube" && /\/shorts\b/i.test(url)) ||
    (isFbVideo && /\/(?:reel|reels)\b/i.test(url))
  const isLandscapeEmbed =
    !compact &&
    !cleanFullscreen &&
    ((platform === "youtube" && !/\/shorts\b/i.test(url)) ||
      (isFbVideo && !/\/(?:reel|reels)\b/i.test(url)))

  const iframeSrc =
    isFbVideo && fbMode === "fallback"
      ? buildFacebookVideoEmbedUrl(canonicalizeFacebookVideoUrl(url), muted)
      : (lockedSrc ?? "")
  const iframeKey =
    isFbVideo && fbMode === "fallback"
      ? `${idKey}-fb-${muted ? "m" : "u"}`
      : idKey

  const aspectFrameStyle: CSSProperties | undefined = isLandscapeEmbed
    ? {
        width: "min(100cqw, calc(100cqh * 16 / 9))",
        height: "min(100cqh, calc(100cqw * 9 / 16))",
      }
    : isVerticalEmbed && !compact && !cleanFullscreen
      ? {
          width: "min(100cqw, calc(100cqh * 9 / 16))",
          height: "min(100cqh, calc(100cqw * 16 / 9))",
        }
      : undefined

  return (
    <div
      style={aspectFrameStyle ? { containerType: "size" } : undefined}
      className={
        className ??
        `relative flex h-full w-full items-center justify-center overflow-hidden bg-black ${
          cleanFullscreen ? "rounded-none" : "rounded-2xl"
        }`
      }
    >
      <iframe
        ref={iframeRef}
        key={iframeKey}
        src={iframeSrc}
        title={title}
        onLoad={() => {
          if (platform === "youtube") {
            sendYouTubeListeningHandshake(iframeRef.current, fbDomId)
          }
          syncNow(mutedRef.current)
          if (!mutedRef.current) {
            scheduleUnmuteRetries()
          }
        }}
        style={aspectFrameStyle}
        className={
          aspectFrameStyle
            ? `border-0 bg-black shadow-2xl ${
                cleanFullscreen ? "rounded-none" : "rounded-2xl"
              }`
            : "h-full w-full border-0 bg-black"
        }
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  )
}
