import { api } from "@/api/client"
import type { Locale } from "@/api/types"
import {
  isFacebookPageOrProfileUrl,
  isFacebookShareUrl,
  isFacebookVideoUrl,
} from "@/lib/comment-links"
import { t } from "@/lib/i18n"

export type SocialPlatform = "facebook" | "youtube" | "tiktok"

export type SocialSyncStatus =
  "empty" | "valid_direct" | "needs_resolve" | "invalid"

export interface SocialSyncValidation {
  status: SocialSyncStatus
  linkKind?: "video" | "page"
  normalizedUrl: string
  reason?: string
}

export interface SocialReelsCheckResult {
  playable: boolean
  linkKind?: "video" | "page"
  resolvedUrl: string
  embedUrl?: string
  title?: string
  reason?: string
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  try {
    const u = new URL(candidate)
    if (u.protocol !== "http:" && u.protocol !== "https:") return ""
    return u.toString()
  } catch {
    return ""
  }
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, "").toLowerCase()
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0]
      return id && /^[a-zA-Z0-9_-]{6,}$/.test(id) ? id : null
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const v = u.searchParams.get("v")
      if (v && /^[a-zA-Z0-9_-]{6,}$/.test(v)) return v
      const parts = u.pathname.split("/").filter(Boolean)
      if (
        parts.length >= 2 &&
        ["shorts", "embed", "live", "v"].includes(parts[0])
      ) {
        return /^[a-zA-Z0-9_-]{6,}$/.test(parts[1]) ? parts[1] : null
      }
    }
  } catch {
    return null
  }
  return null
}

export function extractTikTokVideoId(url: string): string | null {
  const match = url.match(/\/(?:video|photo)\/(\d{6,})/)
  return match ? match[1] : null
}

function detectPlatformFromHost(host: string): SocialPlatform | null {
  const h = host.toLowerCase().replace(/^www\./, "")
  if (
    h === "facebook.com" ||
    h === "web.facebook.com" ||
    h === "m.facebook.com" ||
    h === "fb.watch" ||
    h === "fb.com" ||
    h === "m.fb.com"
  ) {
    return "facebook"
  }
  if (
    h === "youtube.com" ||
    h === "m.youtube.com" ||
    h === "youtu.be" ||
    h === "youtube-nocookie.com"
  ) {
    return "youtube"
  }
  if (
    h === "tiktok.com" ||
    h === "m.tiktok.com" ||
    h === "vt.tiktok.com" ||
    h === "vm.tiktok.com"
  ) {
    return "tiktok"
  }
  return null
}

function platformDisplayName(p: SocialPlatform): string {
  return p === "youtube" ? "YouTube" : p === "tiktok" ? "TikTok" : "Facebook"
}

export function getSocialLinkExample(platform: SocialPlatform): string {
  switch (platform) {
    case "facebook":
      return "https://www.facebook.com/MyPage or /reel/1234567890"
    case "youtube":
      return "https://www.youtube.com/watch?v=... or https://youtube.com/shorts/..."
    case "tiktok":
      return "https://www.tiktok.com/@user/video/7351234567890"
  }
}

/** Fast synchronous check for platform match and Reels video/reel link pattern. */
export function validateSocialLinkSync(
  platform: SocialPlatform,
  rawValue: string,
  locale: Locale = "en"
): SocialSyncValidation {
  const trimmed = rawValue.trim()
  if (!trimmed) {
    return { status: "empty", normalizedUrl: "" }
  }

  const normalized = normalizeUrlInput(trimmed)
  if (!normalized) {
    return {
      status: "invalid",
      normalizedUrl: "",
      reason: t(locale, "socialInvalidLink", {
        platform: platformDisplayName(platform),
      }),
    }
  }

  const u = new URL(normalized)
  const detected = detectPlatformFromHost(u.hostname)
  if (detected !== platform) {
    const label = platformDisplayName(platform)
    return {
      status: "invalid",
      normalizedUrl: normalized,
      reason:
        detected && detected !== platform
          ? t(locale, "socialWrongPlatform", {
              detected: platformDisplayName(detected),
            })
          : t(locale, "socialOnlyPlatform", { platform: label }),
    }
  }

  if (platform === "youtube") {
    if (extractYouTubeVideoId(normalized)) {
      return { status: "valid_direct", normalizedUrl: normalized }
    }
    return {
      status: "invalid",
      normalizedUrl: normalized,
      reason: t(locale, "socialYouTubeInvalid"),
    }
  }

  if (platform === "tiktok") {
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    if (extractTikTokVideoId(u.pathname)) {
      return { status: "valid_direct", normalizedUrl: normalized }
    }
    if (
      host === "vt.tiktok.com" ||
      host === "vm.tiktok.com" ||
      /^\/t\/[a-z0-9]+/i.test(u.pathname)
    ) {
      return { status: "needs_resolve", normalizedUrl: normalized }
    }
    return {
      status: "invalid",
      normalizedUrl: normalized,
      reason: t(locale, "socialTikTokInvalid"),
    }
  }

  // Facebook (supports Reels/Videos AND Facebook Page / Account / Profile links)
  if (isFacebookVideoUrl(normalized)) {
    return {
      status: "valid_direct",
      linkKind: "video",
      normalizedUrl: normalized,
    }
  }
  if (isFacebookShareUrl(normalized)) {
    return { status: "needs_resolve", normalizedUrl: normalized }
  }
  if (isFacebookPageOrProfileUrl(normalized)) {
    return {
      status: "valid_direct",
      linkKind: "page",
      normalizedUrl: normalized,
    }
  }
  return {
    status: "invalid",
    normalizedUrl: normalized,
    reason: t(locale, "socialFacebookInvalid"),
  }
}

/** Checks sync rules and verifies with backend `/v1/social/resolve` whether the link plays in Reels or links to a Facebook Page/Account. */
export async function verifySocialLinkForReels(
  platform: SocialPlatform,
  rawValue: string,
  locale: Locale = "en"
): Promise<SocialReelsCheckResult> {
  const sync = validateSocialLinkSync(platform, rawValue, locale)
  if (sync.status === "empty") {
    return { playable: true, resolvedUrl: "" }
  }
  if (sync.status === "invalid") {
    return {
      playable: false,
      resolvedUrl: sync.normalizedUrl,
      reason: sync.reason,
    }
  }

  if (sync.status === "valid_direct" && sync.linkKind === "page") {
    return {
      playable: true,
      linkKind: "page",
      resolvedUrl: sync.normalizedUrl,
    }
  }

  try {
    const resolved = await api.resolveSocialUrl(sync.normalizedUrl)
    const isPlayable = resolved.playable ?? Boolean(resolved.embed_url)
    if (!isPlayable) {
      const targetUrl = resolved.resolved_url || sync.normalizedUrl
      if (platform === "facebook" && isFacebookPageOrProfileUrl(targetUrl)) {
        return {
          playable: true,
          linkKind: "page",
          resolvedUrl: targetUrl,
          title: resolved.title,
        }
      }
      return {
        playable: false,
        resolvedUrl: targetUrl,
        reason:
          resolved.reason ||
          t(locale, "socialUnavailable", {
            platform: platformDisplayName(platform),
          }),
      }
    }
    return {
      playable: true,
      linkKind: "video",
      resolvedUrl: resolved.resolved_url || sync.normalizedUrl,
      embedUrl: resolved.embed_url,
      title: resolved.title,
    }
  } catch {
    if (sync.status === "valid_direct") {
      return {
        playable: true,
        linkKind: sync.linkKind ?? "video",
        resolvedUrl: sync.normalizedUrl,
      }
    }
    return {
      playable: false,
      resolvedUrl: sync.normalizedUrl,
      reason: t(locale, "socialShortUnverified"),
    }
  }
}
