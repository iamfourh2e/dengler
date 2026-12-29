export const REELS_AUDIO_SYNC_EVENT = "dengler:reels-audio-sync"

export interface FbVideoPlayerInstance {
  play: () => void
  pause: () => void
  mute: () => void
  unmute: () => void
  isMuted?: () => boolean
  setVolume: (volume: number) => void
}

export interface FbSdkGlobal {
  init: (params: { appId?: string; xfbml: boolean; version: string }) => void
  XFBML: {
    parse: (node?: HTMLElement | null) => void
  }
  Event: {
    subscribe: (
      eventName: string,
      cb: (payload: {
        type?: string
        id?: string
        instance?: FbVideoPlayerInstance
      }) => void
    ) => void
    unsubscribe?: (eventName: string, cb: (...args: unknown[]) => void) => void
  }
}

declare global {
  interface Window {
    FB?: FbSdkGlobal
    fbAsyncInit?: () => void
  }
}

let sharedUnlockCtx: AudioContext | null = null

/** Synchronously unlocks WebAudio during a user click so embedded/HTML5 players unmute reliably. */
export function unlockBrowserAudioPlayback(): void {
  if (typeof window === "undefined") return
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return
    if (!sharedUnlockCtx || sharedUnlockCtx.state === "closed") {
      sharedUnlockCtx = new AudioCtx()
    }
    if (sharedUnlockCtx.state === "suspended") {
      void sharedUnlockCtx.resume().catch(() => {})
    }
  } catch {
    // ignore WebAudio restrictions
  }
}

export function dispatchReelsAudioSync(muted: boolean): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent<{ muted: boolean }>(REELS_AUDIO_SYNC_EVENT, {
      detail: { muted },
    })
  )
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  initialMuted: boolean,
  origin?: string
): string {
  const params = new URLSearchParams({
    autoplay: "1",
    mute: initialMuted ? "1" : "0",
    enablejsapi: "1",
    playsinline: "1",
    fs: "1",
    modestbranding: "1",
    rel: "0",
    loop: "1",
    playlist: videoId,
  })
  if (origin) {
    params.set("origin", origin)
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`
}

export function buildTikTokEmbedUrl(
  videoId: string,
  initialMuted: boolean
): string {
  const params = new URLSearchParams({
    autoplay: "1",
    mute: initialMuted ? "1" : "0",
    rel: "0",
    controls: "1",
    music_info: "0",
    description: "0",
  })
  return `https://www.tiktok.com/player/v1/${encodeURIComponent(videoId)}?${params.toString()}`
}

export function buildFacebookVideoEmbedUrl(
  rawUrl: string,
  initialMuted: boolean
): string {
  const params = new URLSearchParams({
    href: rawUrl,
    show_text: "false",
    autoplay: "true",
    mute: initialMuted ? "1" : "0",
    t: "0",
  })
  return `https://www.facebook.com/plugins/video.php?${params.toString()}`
}

export function syncYouTubeIframeAudio(
  iframe: HTMLIFrameElement | null,
  muted: boolean
): void {
  const win = iframe?.contentWindow
  if (!win) return
  try {
    win.postMessage(
      JSON.stringify({
        event: "command",
        func: muted ? "mute" : "unMute",
        args: [],
      }),
      "*"
    )
    if (!muted) {
      win.postMessage(
        JSON.stringify({ event: "command", func: "setVolume", args: [100] }),
        "*"
      )
      win.postMessage(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "*"
      )
    }
  } catch {
    // ignore cross-origin postMessage restrictions before frame ready
  }
}

export function syncTikTokIframeAudio(
  iframe: HTMLIFrameElement | null,
  muted: boolean
): void {
  const win = iframe?.contentWindow
  if (!win) return
  try {
    win.postMessage(
      {
        type: muted ? "mute" : "unMute",
        "x-tiktok-player": true,
      },
      "*"
    )
    if (!muted) {
      win.postMessage(
        {
          type: "changeVolume",
          value: 100,
          "x-tiktok-player": true,
        },
        "*"
      )
      win.postMessage(
        {
          type: "play",
          "x-tiktok-player": true,
        },
        "*"
      )
    }
  } catch {
    // ignore cross-origin postMessage restrictions before frame ready
  }
}

export function syncFacebookPlayerAudio(
  player: FbVideoPlayerInstance | null,
  muted: boolean
): void {
  if (!player) return
  try {
    if (muted) {
      player.mute()
    } else {
      player.unmute()
      player.setVolume(1)
      player.play()
    }
  } catch {
    // ignore transient FB player errors
  }
}

export function sendYouTubeListeningHandshake(
  iframe: HTMLIFrameElement | null,
  clientId: string
): void {
  const win = iframe?.contentWindow
  if (!win) return
  try {
    win.postMessage(
      JSON.stringify({ event: "listening", id: clientId }),
      "*"
    )
  } catch {
    // ignore cross-origin postMessage restrictions
  }
}

let fbSdkPromise: Promise<FbSdkGlobal | null> | null = null

export function loadFacebookSdk(timeoutMs = 4000): Promise<FbSdkGlobal | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null)
  }
  if (window.FB?.XFBML && window.FB?.Event) {
    return Promise.resolve(window.FB)
  }
  if (fbSdkPromise) {
    return fbSdkPromise
  }

  fbSdkPromise = new Promise<FbSdkGlobal | null>((resolve) => {
    let settled = false
    const finish = (sdk: FbSdkGlobal | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(sdk)
    }

    const timer = window.setTimeout(() => {
      finish(window.FB?.XFBML ? window.FB : null)
    }, timeoutMs)

    const prevAsyncInit = window.fbAsyncInit
    window.fbAsyncInit = () => {
      try {
        prevAsyncInit?.()
      } catch {
        // ignore
      }
      try {
        if (window.FB) {
          window.FB.init({ xfbml: false, version: "v21.0" })
          finish(window.FB)
          return
        }
      } catch {
        // ignore
      }
      finish(null)
    }

    const existing = document.getElementById("facebook-jssdk")
    if (!existing) {
      const script = document.createElement("script")
      script.id = "facebook-jssdk"
      script.src = "https://connect.facebook.net/en_US/sdk.js"
      script.async = true
      script.defer = true
      script.onerror = () => finish(null)
      document.head.appendChild(script)
    }
  })

  return fbSdkPromise
}
