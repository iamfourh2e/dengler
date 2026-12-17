import { api } from "@/api/client"
import type { Locale } from "@/api/types"

export type SocialPlatform = "facebook" | "youtube" | "tiktok"

export type SocialSyncStatus =
  "empty" | "valid_direct" | "needs_resolve" | "invalid"

export interface SocialSyncValidation {
  status: SocialSyncStatus
  normalizedUrl: string
  reason?: string
}

export interface SocialReelsCheckResult {
  playable: boolean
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
    h === "fb.watch"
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
      return "https://www.facebook.com/reel/1234567890"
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
      reason:
        locale === "km"
          ? `តំណភ្ជាប់ ${platformDisplayName(platform)} មិនត្រឹមត្រូវទេ។ សូមបិទភ្ជាប់ URL ពេញលេញ (https://...)`
          : `Invalid ${platformDisplayName(platform)} link. Please paste a valid video URL.`,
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
          ? locale === "km"
            ? `នេះជាតំណភ្ជាប់ ${platformDisplayName(detected)} — សូមបិទភ្ជាប់តែតំណភ្ជាប់វីដេអូ ${label} ប៉ុណ្ណោះ។`
            : `This is a ${platformDisplayName(detected)} link. Please paste it in the ${platformDisplayName(detected)} box instead.`
          : locale === "km"
            ? `សូមបិទភ្ជាប់តែតំណភ្ជាប់ ${label} ដែលអាចលេងលើ Reels បាន។`
            : `Only ${label} video/reel links can be pasted here for Reels.`,
    }
  }

  if (platform === "youtube") {
    if (extractYouTubeVideoId(normalized)) {
      return { status: "valid_direct", normalizedUrl: normalized }
    }
    return {
      status: "invalid",
      normalizedUrl: normalized,
      reason:
        locale === "km"
          ? "តំណភ្ជាប់ YouTube នេះមិនមែនជាវីដេអូ ឬ Shorts ទេ ដូច្នេះមិនអាចបើកមើលលើ Reels បានឡើយ។"
          : "This YouTube link is not a video or Shorts URL and cannot be viewed in Reels.",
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
      reason:
        locale === "km"
          ? "តំណភ្ជាប់ TikTok នេះមិនមែនជាវីដេអូទេ (ឧ. ទំព័រគណនី) មិនអាចបើកមើលលើ Reels បានឡើយ។"
          : "This TikTok link is not a video/photo post (e.g. profile page) and cannot be viewed in Reels.",
    }
  }

  // Facebook
  const host = u.hostname.toLowerCase().replace(/^www\./, "")
  if (
    /^\/([^?#]+\/videos\/\d+|reel\/\d+|reels\/\d+)/i.test(u.pathname) ||
    (/^\/watch\/?$/i.test(u.pathname) &&
      /^\d+$/.test(u.searchParams.get("v") ?? ""))
  ) {
    return { status: "valid_direct", normalizedUrl: normalized }
  }
  if (
    host === "fb.watch" ||
    /^\/share\/(r|v|p)\//i.test(u.pathname) ||
    /^\/share\//i.test(u.pathname)
  ) {
    return { status: "needs_resolve", normalizedUrl: normalized }
  }
  return {
    status: "invalid",
    normalizedUrl: normalized,
    reason:
      locale === "km"
        ? "តំណភ្ជាប់ Facebook នេះមិនមែនជា Reel ឬ Video ដែលអាចលេងលើ Reels បានទេ (សូមប្រើតំណ /reel/... ឬ /videos/...)។"
        : "This Facebook link is not a playable Reel or Video URL and cannot be viewed in Reels.",
  }
}

/** Checks sync rules and verifies with backend `/v1/social/resolve` whether the link plays in Reels. */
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

  try {
    const resolved = await api.resolveSocialUrl(sync.normalizedUrl)
    const isPlayable = resolved.playable ?? Boolean(resolved.embed_url)
    if (!isPlayable) {
      return {
        playable: false,
        resolvedUrl: resolved.resolved_url || sync.normalizedUrl,
        reason:
          resolved.reason ||
          (locale === "km"
            ? `វីដេអូ ${platformDisplayName(platform)} នេះឯកជន ឬមិនអាចបើកមើលក្នុង Reels បានទេ។`
            : `This ${platformDisplayName(platform)} link is private, unavailable, or cannot play in Reels.`),
      }
    }
    return {
      playable: true,
      resolvedUrl: resolved.resolved_url || sync.normalizedUrl,
      embedUrl: resolved.embed_url,
      title: resolved.title,
    }
  } catch {
    if (sync.status === "valid_direct") {
      return { playable: true, resolvedUrl: sync.normalizedUrl }
    }
    return {
      playable: false,
      resolvedUrl: sync.normalizedUrl,
      reason:
        locale === "km"
          ? "មិនអាចផ្ទៀងផ្ទាត់តំណភ្ជាប់ខ្លីនេះសម្រាប់ Reels បានទេ។ សូមបិទភ្ជាប់តំណវីដេអូពេញលេញ។"
          : "Could not verify this short/share link for Reels. Please paste the full video or reel URL.",
    }
  }
}
