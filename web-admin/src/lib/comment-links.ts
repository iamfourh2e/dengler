export const URL_TOKEN_RE =
  /((?:https?:\/\/|www\.|(?:youtube\.com|youtu\.be|facebook\.com|fb\.watch|tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)\/)[^\s<]+)/gi

export function normalizeExternalUrl(raw: string): string {
  const s = raw.trim()
  if (!s) return ""
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(candidate)
    if (u.protocol !== "http:" && u.protocol !== "https:") return ""
    return u.toString()
  } catch {
    return ""
  }
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url)
}

export function formatCompactUrlLabel(rawUrl: string): string {
  const normalized = normalizeExternalUrl(rawUrl)
  if (!normalized) return rawUrl
  try {
    const u = new URL(normalized)
    const host = u.hostname.replace(/^www\./i, "")
    const path = u.pathname === "/" ? "" : u.pathname
    const base = `${host}${path}`
    if (base.length > 44) {
      return `${base.slice(0, 41)}...`
    }
    return base
  } catch {
    return rawUrl.replace(/^https?:\/\//i, "")
  }
}

export interface CommentTextToken {
  type: "text" | "link"
  value: string
  href?: string
  label?: string
}

export function tokenizeCommentText(text: string): CommentTextToken[] {
  if (!text) return []
  const re = new RegExp(URL_TOKEN_RE.source, "gi")
  const tokens: CommentTextToken[] = []
  let lastIdx = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: "text", value: text.slice(lastIdx, match.index) })
    }
    const raw = match[1]
    const href = normalizeExternalUrl(raw)
    if (href) {
      tokens.push({
        type: "link",
        value: raw,
        href,
        label: formatCompactUrlLabel(href),
      })
    } else {
      tokens.push({ type: "text", value: raw })
    }
    lastIdx = match.index + raw.length
  }
  if (lastIdx < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIdx) })
  }
  return tokens
}

export function extractFirstCommentUrl(
  content: string,
  linkUrl?: string
): string {
  if (linkUrl?.trim()) {
    const normalized = normalizeExternalUrl(linkUrl)
    if (normalized) return normalized
  }
  const re = new RegExp(URL_TOKEN_RE.source, "i")
  const m = content.match(re)
  return m?.[0] ? normalizeExternalUrl(m[0]) : ""
}

export function extractYouTubeVideoId(raw: string): string | null {
  const normalized = normalizeExternalUrl(raw)
  if (!normalized) return null
  try {
    const u = new URL(normalized)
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
        (parts[0] === "shorts" ||
          parts[0] === "embed" ||
          parts[0] === "live" ||
          parts[0] === "v") &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{6,}$/.test(parts[1])
      ) {
        return parts[1]
      }
    }
  } catch {
    return null
  }
  return null
}

export function extractYouTubeEmbedUrl(raw: string): string | null {
  const id = extractYouTubeVideoId(raw)
  return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null
}

export function extractTikTokVideoId(raw: string): string | null {
  const normalized = normalizeExternalUrl(raw)
  if (!normalized) return null
  const match = normalized.match(/\/(?:video|photo)\/(\d{6,})/)
  return match ? match[1] : null
}

export function extractTikTokEmbedUrl(
  raw: string
): { embedUrl: string | null; originalUrl: string; creator?: string } | null {
  const normalized = normalizeExternalUrl(raw)
  if (!normalized) return null
  try {
    const u = new URL(normalized)
    const host = u.hostname.replace(/^www\./, "").toLowerCase()
    if (host === "tiktok.com" || host === "m.tiktok.com") {
      const creatorMatch = u.pathname.match(/^\/(@[^/]+)/)
      const creator = creatorMatch?.[1]
      const videoId = extractTikTokVideoId(normalized)
      if (videoId) {
        return {
          embedUrl: `https://www.tiktok.com/player/v1/${encodeURIComponent(videoId)}?autoplay=1&mute=0&rel=0&controls=1&music_info=0&description=0`,
          originalUrl: normalized,
          creator,
        }
      }
      return { embedUrl: null, originalUrl: normalized, creator }
    }
    if (host === "vt.tiktok.com" || host === "vm.tiktok.com") {
      return { embedUrl: null, originalUrl: normalized }
    }
  } catch {
    return null
  }
  return null
}

export function canonicalizeFacebookVideoUrl(rawUrl: string): string {
  try {
    const normalized = rawUrl
      .replace("web.facebook.com", "www.facebook.com")
      .replace("m.facebook.com", "www.facebook.com")
      .replace("/reels/", "/reel/")
    const u = new URL(normalized)
    const v = u.searchParams.get("v")
    u.search = ""
    if (v) u.searchParams.set("v", v)
    return u.toString()
  } catch {
    return rawUrl
  }
}

export function extractFacebookPreview(
  raw: string
): { embedUrl: string | null; originalUrl: string } | null {
  const normalized = normalizeExternalUrl(raw)
  if (!normalized) return null
  try {
    const u = new URL(normalized)
    const host = u.hostname.replace(/^(www\.|web\.|m\.)/, "").toLowerCase()
    if (host === "facebook.com" || host === "fb.watch") {
      const isDirectVideo =
        host === "fb.watch" ||
        /\/(videos|reel|reels|watch)\b/i.test(u.pathname) ||
        u.searchParams.has("v")
      if (isDirectVideo) {
        const canonical = canonicalizeFacebookVideoUrl(normalized)
        return {
          embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonical)}&show_text=false&width=360`,
          originalUrl: normalized,
        }
      }
      return { embedUrl: null, originalUrl: normalized }
    }
  } catch {
    return null
  }
  return null
}
