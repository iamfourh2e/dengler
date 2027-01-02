import { DEMO_MAP_BUNDLE } from "./demo-data"
import { loadSavedLocale, t } from "@/lib/i18n"
import {
  getCachedMapBundle,
  saveCachedMapBundle,
} from "@/lib/offline-map-store"
import type {
  Checkpoint,
  CheckpointComment,
  MapBundle,
  Province,
  RemoteUserCheckpoint,
  SafetyLevel,
  SafetyZone,
  Submission,
  SubmissionPayload,
  SubmissionStatus,
  SubmissionType,
  SubmitterInfo,
  TrustLevel,
  UserProfile,
} from "./types"

function resolveApiBase(): string {
  const configured = (
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
    "http://localhost:8080"
  ).trim()
  if (typeof window === "undefined") return configured
  try {
    const u = new URL(configured)
    const isConfiguredLoopback =
      u.hostname === "localhost" || u.hostname === "127.0.0.1"
    const currentHost = window.location.hostname
    const isCurrentLoopback =
      currentHost === "localhost" || currentHost === "127.0.0.1"
    if (isConfiguredLoopback && currentHost && !isCurrentLoopback) {
      u.hostname = currentHost
      return u.toString().replace(/\/$/, "")
    }
  } catch {
    // keep configured URL as-is
  }
  return configured
}

export interface UploadedAudioTrack {
  url: string
  title: string
  content_type?: string
  source_name?: string
  created_at?: string
  usage_count?: number
}

export interface AudioLibraryResponse {
  tracks: UploadedAudioTrack[]
  preset_usage: Record<string, number>
}

export const API_BASE = resolveApiBase()

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const ACCESS_TOKEN_KEY = "dengler_access_token"
const CACHED_PROFILE_KEY = "dengler_cached_user_profile"

function getStoredUserProfile(): UserProfile | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(CACHED_PROFILE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof (parsed as UserProfile).id !== "string" ||
      !(parsed as UserProfile).id
    ) {
      return null
    }
    return parsed as UserProfile
  } catch {
    return null
  }
}

function setStoredUserProfile(user: UserProfile | null): void {
  if (typeof window === "undefined") return
  try {
    if (user) {
      window.localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(user))
    } else {
      window.localStorage.removeItem(CACHED_PROFILE_KEY)
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function getStoredAccessToken(): string {
  if (typeof window === "undefined") return ""
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY) ?? ""
  } catch {
    return ""
  }
}

function setStoredAccessToken(token?: string): void {
  if (typeof window === "undefined") return
  try {
    if (token && token.trim()) {
      window.localStorage.setItem(ACCESS_TOKEN_KEY, token.trim())
    } else {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY)
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

type AuthApiResponse = {
  user: UserProfile
  access_token?: string
}

async function authRequest(
  path: string,
  body: unknown
): Promise<{ user: UserProfile }> {
  const res = await request<AuthApiResponse>(path, {
    method: "POST",
    body: JSON.stringify(body),
  })
  if (res.access_token) {
    setStoredAccessToken(res.access_token)
  }
  if (res.user) {
    setStoredUserProfile(res.user)
  }
  return { user: res.user }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAccessToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  })

  if (!res.ok) {
    let msg = t(loadSavedLocale(), "requestFailed", { status: res.status })
    try {
      const errBody = (await res.json()) as { message?: string; error?: string }
      msg = errBody.message || errBody.error || msg
    } catch {
      // ignore JSON parse failure
    }
    throw new ApiError(res.status, msg)
  }

  if (res.status === 204) {
    return {} as T
  }
  return (await res.json()) as T
}

function getOrCreateDeviceIdentity(): {
  deviceId: string
  deviceLabel: string
} {
  const key = "dengler_device_id"
  let deviceId = ""
  if (typeof window !== "undefined") {
    deviceId = window.localStorage.getItem(key) ?? ""
    if (!deviceId) {
      deviceId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      window.localStorage.setItem(key, deviceId)
    }
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : ""
  const locale = loadSavedLocale()
  let deviceLabel = t(locale, "guestDevicePc")
  if (/iphone|ipad|ipod/i.test(ua)) deviceLabel = t(locale, "guestDeviceIphone")
  else if (/android/i.test(ua)) deviceLabel = t(locale, "guestDeviceAndroid")
  else if (/macintosh|mac os x/i.test(ua))
    deviceLabel = t(locale, "guestDeviceMac")
  else if (/windows/i.test(ua)) deviceLabel = t(locale, "guestDeviceWindows")
  return { deviceId, deviceLabel }
}

function toFieldMaskPath(path: string): string {
  return path.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
}

export const api = {
  // Public map bundle (offline-first: ETag 304 + IndexedDB cache, fallback to DEMO_MAP_BUNDLE only if empty)
  async getMapBundle(province?: Province): Promise<MapBundle> {
    const qs = province ? `?province=${encodeURIComponent(province)}` : ""
    const cached = await getCachedMapBundle(province)

    if (
      typeof navigator !== "undefined" &&
      navigator.onLine === false &&
      cached
    ) {
      return {
        ...cached,
        is_demo: false,
        is_offline_cache: true,
      }
    }

    try {
      const headers: Record<string, string> = {}
      if (cached?.etag) {
        headers["If-None-Match"] = cached.etag
      }
      const res = await fetch(`${API_BASE}/v1/map-bundle${qs}`, {
        credentials: "include",
        cache: "no-cache",
        headers,
      })

      if (res.status === 304 && cached) {
        const refreshed: MapBundle = {
          ...cached,
          synced_at: new Date().toISOString(),
          is_demo: false,
          is_offline_cache: false,
        }
        await saveCachedMapBundle(province, refreshed)
        return refreshed
      }

      if (!res.ok) {
        throw new ApiError(
          res.status,
          t(loadSavedLocale(), "requestFailed", { status: res.status })
        )
      }

      const data = (await res.json()) as MapBundle
      const bundle: MapBundle = {
        checkpoints: data.checkpoints ?? [],
        safety_zones: data.safety_zones ?? [],
        synced_at: data.synced_at ?? new Date().toISOString(),
        etag: res.headers.get("ETag") || data.etag,
        is_demo: false,
        is_offline_cache: false,
      }
      await saveCachedMapBundle(province, bundle)
      return bundle
    } catch {
      if (cached) {
        return {
          ...cached,
          is_demo: false,
          is_offline_cache: true,
        }
      }
      return DEMO_MAP_BUNDLE
    }
  },

  // Auth
  async login(email: string, password: string): Promise<{ user: UserProfile }> {
    return authRequest("/v1/auth/login", { email, password })
  },

  async register(
    email: string,
    password: string,
    displayName?: string
  ): Promise<{ user: UserProfile }> {
    return authRequest("/v1/auth/register", {
      email,
      password,
      display_name: displayName ?? "",
    })
  },

  async guestSignIn(displayName?: string): Promise<{ user: UserProfile }> {
    const { deviceId, deviceLabel } = getOrCreateDeviceIdentity()
    return authRequest("/v1/auth/guest", {
      display_name: displayName?.trim() || deviceLabel,
      device_id: deviceId,
    })
  },

  async comboRealAccount(payload: {
    email?: string
    password?: string
    idToken?: string
  }): Promise<{ user: UserProfile }> {
    return authRequest("/v1/auth/combo", {
      email: payload.email ?? "",
      password: payload.password ?? "",
      id_token: payload.idToken ?? "",
    })
  },

  async googleSignIn(idToken: string): Promise<{ user: UserProfile }> {
    return authRequest("/v1/auth/google", { id_token: idToken })
  },

  async linkSocialAccount(idToken: string): Promise<{ user: UserProfile }> {
    return authRequest("/v1/auth/link", { id_token: idToken })
  },

  async logout(): Promise<void> {
    try {
      await request("/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
      })
    } finally {
      setStoredAccessToken("")
      setStoredUserProfile(null)
    }
  },

  async getMe(): Promise<UserProfile | null> {
    try {
      const res = await request<{ user?: UserProfile | null }>(
        "/v1/auth/session"
      )
      const user = res.user ?? null
      if (!user) {
        setStoredAccessToken("")
        setStoredUserProfile(null)
        return null
      }
      setStoredUserProfile(user)
      return user
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredAccessToken("")
        setStoredUserProfile(null)
        return null
      }
      // Network error / backend offline: keep the signed-in user from the last
      // successful session so personal checkpoints remain visible offline.
      return getStoredUserProfile()
    }
  },

  async listUsers(): Promise<UserProfile[]> {
    const data = await request<{ users?: UserProfile[] }>("/v1/users")
    return data.users ?? []
  },

  async updateUser(
    id: string,
    patch: { role?: UserProfile["role"]; is_active?: boolean }
  ): Promise<UserProfile> {
    const data = await request<{ user: UserProfile }>(
      `/v1/users/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    )
    return data.user
  },

  // Checkpoints
  async listCheckpoints(params?: {
    includeUnpublished?: boolean
    search?: string
    province?: Province
    pageSize?: number
    pageToken?: string
  }): Promise<{
    checkpoints: Checkpoint[]
    next_page_token: string
    total_count: number
  }> {
    const qs = new URLSearchParams()
    if (params?.includeUnpublished) qs.set("include_unpublished", "true")
    if (params?.search) qs.set("search", params.search)
    if (params?.province) qs.set("province", params.province)
    qs.set("page_size", String(params?.pageSize ?? 50))
    if (params?.pageToken) qs.set("page_token", params.pageToken)
    const data = await request<{
      checkpoints?: Checkpoint[]
      next_page_token?: string
      total_count?: string | number
    }>(`/v1/checkpoints?${qs.toString()}`)
    return {
      checkpoints: data.checkpoints ?? [],
      next_page_token: data.next_page_token ?? "",
      total_count: Number(data.total_count ?? 0),
    }
  },

  async createCheckpoint(body: Record<string, unknown>): Promise<Checkpoint> {
    const data = await request<{ checkpoint: Checkpoint }>("/v1/checkpoints", {
      method: "POST",
      body: JSON.stringify(body),
    })
    return data.checkpoint
  },

  async updateCheckpoint(
    id: string,
    checkpoint: Partial<Checkpoint>,
    paths: string[]
  ): Promise<Checkpoint> {
    const data = await request<{ checkpoint: Checkpoint }>(
      `/v1/checkpoints/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          checkpoint,
          update_mask: paths.map(toFieldMaskPath).join(","),
        }),
      }
    )
    return data.checkpoint
  },

  async verifyCheckpoint(
    id: string,
    safetyLevel?: SafetyLevel,
    summaryEn?: string
  ): Promise<Checkpoint> {
    const data = await request<{ checkpoint: Checkpoint }>(
      `/v1/checkpoints/${id}:verify`,
      {
        method: "POST",
        body: JSON.stringify({
          ...(safetyLevel ? { safety_level: safetyLevel } : {}),
          ...(summaryEn ? { safety_summary: { en: summaryEn } } : {}),
        }),
      }
    )
    return data.checkpoint
  },

  async confirmCheckpoint(id: string): Promise<Checkpoint> {
    const data = await request<{ checkpoint: Checkpoint }>(
      `/v1/checkpoints/${id}:confirm`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    )
    return data.checkpoint
  },

  async deleteCheckpoint(id: string): Promise<void> {
    await request(`/v1/checkpoints/${id}`, { method: "DELETE" })
  },

  async listCheckpointComments(
    checkpointId: string
  ): Promise<CheckpointComment[]> {
    try {
      const data = await request<{ comments?: CheckpointComment[] }>(
        `/v1/checkpoint-comments/${encodeURIComponent(checkpointId)}`,
        { cache: "no-store" }
      )
      return data.comments ?? []
    } catch {
      return []
    }
  },

  async createCheckpointComment(
    checkpointId: string,
    content: string,
    parentId?: string,
    linkUrl?: string,
    mediaUrls?: string[]
  ): Promise<CheckpointComment> {
    const data = await request<{ comment: CheckpointComment }>(
      `/v1/checkpoint-comments/${encodeURIComponent(checkpointId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          content,
          ...(parentId ? { parent_id: parentId } : {}),
          ...(linkUrl ? { link_url: linkUrl } : {}),
          ...(mediaUrls && mediaUrls.length > 0
            ? { media_urls: mediaUrls }
            : {}),
        }),
      }
    )
    return data.comment
  },

  async updateCheckpointComment(
    checkpointId: string,
    commentId: string,
    payload: { content: string; linkUrl?: string; mediaUrls?: string[] }
  ): Promise<CheckpointComment> {
    const data = await request<{ comment: CheckpointComment }>(
      `/v1/checkpoint-comments/${encodeURIComponent(checkpointId)}/${encodeURIComponent(commentId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          content: payload.content,
          ...(payload.linkUrl !== undefined
            ? { link_url: payload.linkUrl }
            : {}),
          ...(payload.mediaUrls !== undefined
            ? { media_urls: payload.mediaUrls }
            : {}),
        }),
      }
    )
    return data.comment
  },

  async deleteCheckpointComment(
    checkpointId: string,
    commentId: string
  ): Promise<void> {
    await request(
      `/v1/checkpoint-comments/${encodeURIComponent(checkpointId)}/${encodeURIComponent(commentId)}`,
      { method: "DELETE" }
    )
  },

  // Safety Zones
  async listSafetyZones(includeInactive = true): Promise<SafetyZone[]> {
    const qs = includeInactive ? "?include_inactive=true" : ""
    const data = await request<{ safety_zones?: SafetyZone[] }>(
      `/v1/safety-zones${qs}`
    )
    return data.safety_zones ?? []
  },

  async createSafetyZone(body: Record<string, unknown>): Promise<SafetyZone> {
    const data = await request<{ safety_zone: SafetyZone }>(
      "/v1/safety-zones",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    )
    return data.safety_zone
  },

  async verifySafetyZone(
    id: string,
    validUntilISO?: string
  ): Promise<SafetyZone> {
    const data = await request<{ safety_zone: SafetyZone }>(
      `/v1/safety-zones/${id}:verify`,
      {
        method: "POST",
        body: JSON.stringify(
          validUntilISO ? { valid_until: validUntilISO } : {}
        ),
      }
    )
    return data.safety_zone
  },

  async deleteSafetyZone(id: string): Promise<void> {
    await request(`/v1/safety-zones/${id}`, { method: "DELETE" })
  },

  // Submissions (Maker-Checker Approval Queue)
  async createSubmission(body: {
    type: SubmissionType
    target_id?: string
    province: Province
    payload: SubmissionPayload
    submitter?: SubmitterInfo
  }): Promise<Submission> {
    const data = await request<{ submission: Submission }>("/v1/submissions", {
      method: "POST",
      body: JSON.stringify(body),
    })
    return data.submission
  },

  async listSubmissions(params?: {
    status?: SubmissionStatus
    type?: SubmissionType
    province?: Province
    pageSize?: number
    pageToken?: string
  }): Promise<{
    submissions: Submission[]
    next_page_token: string
    pending_count: number
  }> {
    const qs = new URLSearchParams({
      page_size: String(params?.pageSize ?? 50),
    })
    if (params?.status) qs.set("status", params.status)
    if (params?.type) qs.set("type", params.type)
    if (params?.province) qs.set("province", params.province)
    if (params?.pageToken) qs.set("page_token", params.pageToken)
    const data = await request<{
      submissions?: Submission[]
      next_page_token?: string
      pending_count?: string | number
    }>(`/v1/submissions?${qs.toString()}`)
    return {
      submissions: data.submissions ?? [],
      next_page_token: data.next_page_token ?? "",
      pending_count: Number(data.pending_count ?? 0),
    }
  },

  async approveSubmission(
    id: string,
    reviewNote: string,
    overridePayload?: SubmissionPayload,
    trustLevel?: TrustLevel
  ): Promise<Submission> {
    const data = await request<{ submission: Submission }>(
      `/v1/submissions/${id}:approve`,
      {
        method: "POST",
        body: JSON.stringify({
          review_note: reviewNote,
          ...(overridePayload ? { override_payload: overridePayload } : {}),
          ...(trustLevel ? { trust_level: trustLevel } : {}),
        }),
      }
    )
    return data.submission
  },

  async rejectSubmission(id: string, reviewNote: string): Promise<Submission> {
    const data = await request<{ submission: Submission }>(
      `/v1/submissions/${id}:reject`,
      {
        method: "POST",
        body: JSON.stringify({ review_note: reviewNote }),
      }
    )
    return data.submission
  },

  // Personal user checkpoints (authenticated account sync; private to the owner)
  async listMyCheckpoints(params?: {
    updatedSince?: string
    pageSize?: number
    pageToken?: string
  }): Promise<{
    checkpoints: RemoteUserCheckpoint[]
    next_page_token: string
    total_count: number
  }> {
    const qs = new URLSearchParams()
    if (params?.updatedSince) qs.set("updated_since", params.updatedSince)
    if (params?.pageSize) qs.set("page_size", String(params.pageSize))
    if (params?.pageToken) qs.set("page_token", params.pageToken)
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    const data = await request<{
      checkpoints?: RemoteUserCheckpoint[]
      next_page_token?: string
      total_count?: string | number
    }>(`/v1/me/checkpoints${suffix}`)
    return {
      checkpoints: data.checkpoints ?? [],
      next_page_token: data.next_page_token ?? "",
      total_count: Number(data.total_count ?? 0),
    }
  },

  async upsertMyCheckpoint(
    clientId: string,
    body: Omit<
      RemoteUserCheckpoint,
      "id" | "client_id" | "created_at" | "updated_at" | "deleted_at"
    >
  ): Promise<RemoteUserCheckpoint> {
    const data = await request<{ checkpoint: RemoteUserCheckpoint }>(
      `/v1/me/checkpoints/${encodeURIComponent(clientId)}`,
      {
        method: "PUT",
        body: JSON.stringify({ client_id: clientId, ...body }),
      }
    )
    return data.checkpoint
  },

  async deleteMyCheckpoint(clientId: string): Promise<void> {
    await request(`/v1/me/checkpoints/${encodeURIComponent(clientId)}`, {
      method: "DELETE",
    })
  },

  async syncMyCheckpoints(body: {
    changed: Array<
      Omit<
        RemoteUserCheckpoint,
        "id" | "created_at" | "updated_at" | "deleted_at"
      >
    >
    deletedClientIds: string[]
  }): Promise<{
    checkpoints: RemoteUserCheckpoint[]
    deleted_client_ids: string[]
    synced_at: string
  }> {
    const data = await request<{
      checkpoints?: RemoteUserCheckpoint[]
      deleted_client_ids?: string[]
      synced_at?: string
    }>("/v1/me/checkpoints:sync", {
      method: "POST",
      body: JSON.stringify({
        changed: body.changed,
        deleted_client_ids: body.deletedClientIds,
      }),
    })
    return {
      checkpoints: data.checkpoints ?? [],
      deleted_client_ids: data.deleted_client_ids ?? [],
      synced_at: data.synced_at ?? new Date().toISOString(),
    }
  },

  // Bookmarks (Authenticated USER / APPROVER / ADMIN)
  async listBookmarks(): Promise<string[]> {
    const data = await request<{ checkpoint_ids?: string[] }>("/v1/bookmarks")
    return data.checkpoint_ids ?? []
  },

  async addBookmark(checkpointId: string): Promise<void> {
    await request(`/v1/bookmarks/${encodeURIComponent(checkpointId)}`, {
      method: "POST",
    })
  },

  async removeBookmark(checkpointId: string): Promise<void> {
    await request(`/v1/bookmarks/${encodeURIComponent(checkpointId)}`, {
      method: "DELETE",
    })
  },

  async syncBookmarks(checkpointIds: string[]): Promise<string[]> {
    const data = await request<{ checkpoint_ids?: string[] }>(
      "/v1/bookmarks:sync",
      {
        method: "POST",
        body: JSON.stringify({ checkpoint_ids: checkpointIds }),
      }
    )
    return data.checkpoint_ids ?? []
  },

  // Media Upload & Audio Library
  async uploadMedia(
    file: File,
    title?: string
  ): Promise<{ url: string; content_type?: string; title?: string }> {
    const form = new FormData()
    form.append("file", file)
    if (title && title.trim()) {
      form.append("title", title.trim())
    }
    return request<{ url: string; content_type?: string; title?: string }>(
      "/v1/media",
      {
        method: "POST",
        body: form,
      }
    )
  },

  async uploadPublicMedia(
    file: File,
    title?: string
  ): Promise<{ url: string; content_type?: string; title?: string }> {
    const form = new FormData()
    form.append("file", file)
    if (title && title.trim()) {
      form.append("title", title.trim())
    }
    return request<{ url: string; content_type?: string; title?: string }>(
      "/v1/media/public",
      {
        method: "POST",
        body: form,
      }
    )
  },

  async getAudioLibrary(): Promise<AudioLibraryResponse> {
    try {
      const data = await request<{
        tracks?: UploadedAudioTrack[]
        preset_usage?: Record<string, number>
      }>("/v1/media/audio")
      return {
        tracks: Array.isArray(data.tracks) ? data.tracks : [],
        preset_usage: data.preset_usage ?? {},
      }
    } catch {
      return { tracks: [], preset_usage: {} }
    }
  },

  async listUploadedAudio(): Promise<UploadedAudioTrack[]> {
    const lib = await this.getAudioLibrary()
    return lib.tracks
  },

  // Popular Places Vertical Feed
  async getPopularFeed(params?: {
    tab?: "trending" | "nearby" | "province"
    province?: string
    category?: string
    lat?: number
    lng?: number
    cursor?: string
    limit?: number
  }): Promise<import("./types").PopularFeedResponse> {
    const qs = new URLSearchParams()
    if (params?.tab) qs.set("tab", params.tab)
    if (params?.province && params.province !== "ALL")
      qs.set("province", params.province)
    if (params?.category && params.category !== "ALL")
      qs.set("category", params.category)
    if (params?.lat !== undefined && params?.lng !== undefined) {
      qs.set("lat", String(params.lat))
      qs.set("lng", String(params.lng))
    }
    if (params?.cursor) qs.set("cursor", params.cursor)
    qs.set("limit", String(params?.limit ?? 10))
    return request(`/v1/popular-feed?${qs.toString()}`)
  },

  async recordPopularView(checkpointId: string): Promise<{
    view_count: number
    like_count: number
    nav_start_count: number
  }> {
    return request(
      `/v1/popular-feed/${encodeURIComponent(checkpointId)}/view`,
      {
        method: "POST",
      }
    )
  },

  async recordPopularNavStart(checkpointId: string): Promise<{
    view_count: number
    like_count: number
    nav_start_count: number
  }> {
    return request(
      `/v1/popular-feed/${encodeURIComponent(checkpointId)}/nav-start`,
      {
        method: "POST",
      }
    )
  },

  async togglePopularLike(
    checkpointId: string
  ): Promise<{ liked: boolean; like_count: number }> {
    return request(
      `/v1/popular-feed/${encodeURIComponent(checkpointId)}/like`,
      {
        method: "POST",
      }
    )
  },

  async getCheckpointRating(
    checkpointId: string
  ): Promise<import("./types").CheckpointRatingSummary> {
    try {
      return await request(
        `/v1/popular-feed/${encodeURIComponent(checkpointId)}/rating`
      )
    } catch {
      return {
        average_rating: 0,
        rating_count: 0,
        user_rating: 0,
        user_confirmed: false,
      }
    }
  },

  async rateCheckpoint(
    checkpointId: string,
    score: number
  ): Promise<import("./types").CheckpointRatingSummary> {
    return request(
      `/v1/popular-feed/${encodeURIComponent(checkpointId)}/rate`,
      {
        method: "POST",
        body: JSON.stringify({ score }),
      }
    )
  },

  async getAutoApproveSetting(): Promise<{ auto_approve: boolean }> {
    return request("/v1/admin/auto-approve")
  },

  async setAutoApproveSetting(
    autoApprove: boolean
  ): Promise<{ auto_approve: boolean }> {
    return request("/v1/admin/auto-approve", {
      method: "POST",
      body: JSON.stringify({ auto_approve: autoApprove }),
    })
  },

  async resolveSocialUrl(url: string): Promise<{
    resolved_url: string
    embed_url: string
    playable?: boolean
    reason?: string
    video_url?: string
    thumbnail_url?: string
    title?: string
  }> {
    return request(`/v1/social/resolve?url=${encodeURIComponent(url)}`)
  },

  async resolveMapLocation(url: string): Promise<{
    resolved_url: string
    lat: number
    lng: number
    place_name?: string
    name_en?: string
    name_km?: string
    image_url?: string
    image_urls?: string[]
    description?: string
  }> {
    return request(`/v1/maps/resolve?url=${encodeURIComponent(url)}`)
  },
}
