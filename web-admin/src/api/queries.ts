import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { getCachedMapBundleSync } from "@/lib/offline-map-store"
import { api } from "./client"
import { DEMO_MAP_BUNDLE } from "./demo-data"
import type {
  PopularFeedResponse,
  PopularFeedTab,
  Province,
  SafetyLevel,
  SubmissionPayload,
  SubmissionStatus,
  SubmissionType,
  SubmitterInfo,
  TrustLevel,
  UserRole,
} from "./types"

export const queryKeys = {
  me: ["auth", "me"] as const,
  users: ["admin", "users"] as const,
  comments: (checkpointId: string) =>
    ["checkpoint-comments", checkpointId] as const,
  rating: (checkpointId: string, userId?: string) =>
    ["checkpoint-rating", checkpointId, userId ?? "anon"] as const,
  mapBundle: (province?: Province) =>
    ["map-bundle", province ?? "ALL"] as const,
  checkpoints: (params?: {
    search?: string
    province?: Province
    pageSize?: number
    pageToken?: string
  }) =>
    [
      "checkpoints",
      params?.search ?? "",
      params?.province ?? "ALL",
      params?.pageSize ?? 50,
      params?.pageToken ?? "",
    ] as const,
  safetyZones: ["safety-zones"] as const,
  submissions: (params?: {
    status?: SubmissionStatus
    type?: SubmissionType
    province?: Province
    pageSize?: number
    pageToken?: string
  }) =>
    [
      "submissions",
      params?.status ?? "ALL",
      params?.type ?? "ALL",
      params?.province ?? "ALL",
      params?.pageSize ?? 50,
      params?.pageToken ?? "",
    ] as const,
  popularFeed: (tab: PopularFeedTab, province?: string) =>
    ["popular-feed", tab, province ?? "ALL"] as const,
}

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api.getMe(),
    networkMode: "offlineFirst",
    staleTime: 60_000,
    retry: false,
  })
}

export function useMapBundle(province?: Province) {
  const initialCached = getCachedMapBundleSync(province)
  return useQuery({
    queryKey: queryKeys.mapBundle(province),
    queryFn: () => api.getMapBundle(province),
    initialData: initialCached
      ? {
          ...initialCached,
          is_offline_cache:
            typeof navigator !== "undefined" && navigator.onLine === false,
        }
      : undefined,
    initialDataUpdatedAt: initialCached ? 0 : undefined,
    networkMode: "offlineFirst",
    staleTime: 30_000,
    gcTime: 1000 * 60 * 60 * 24,
    refetchInterval: (query) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false)
        return false
      const d = query.state.data
      return !d || d.is_demo || d.is_offline_cache ? 3_000 : false
    },
  })
}

export function useAdminCheckpoints(params?: {
  search?: string
  province?: Province
  pageSize?: number
  pageToken?: string
}) {
  return useQuery({
    queryKey: queryKeys.checkpoints(params),
    queryFn: () =>
      api.listCheckpoints({
        includeUnpublished: true,
        search: params?.search,
        province: params?.province,
        pageSize: params?.pageSize ?? 50,
        pageToken: params?.pageToken,
      }),
    placeholderData: (prev) => prev,
  })
}

export function useAdminSafetyZones() {
  return useQuery({
    queryKey: queryKeys.safetyZones,
    queryFn: () => api.listSafetyZones(true),
  })
}

export function useSubmissions(
  params?: {
    status?: SubmissionStatus
    type?: SubmissionType
    province?: Province
    pageSize?: number
    pageToken?: string
  },
  enabled = true
) {
  return useQuery({
    queryKey: queryKeys.submissions(params),
    queryFn: () => api.listSubmissions(params),
    placeholderData: (prev) => prev,
    enabled,
  })
}

export function useAdminUsers(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => api.listUsers(),
    enabled,
  })
}

export function useUpdateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      role,
      is_active,
    }: {
      id: string
      role?: UserRole
      is_active?: boolean
    }) => api.updateUser(id, { role, is_active }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.users })
    },
  })
}

export function useVerifyCheckpoint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      safetyLevel,
      summaryEn,
    }: {
      id: string
      safetyLevel?: SafetyLevel
      summaryEn?: string
    }) => api.verifyCheckpoint(id, safetyLevel, summaryEn),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["checkpoints"] })
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    },
  })
}

export function useDeleteCheckpoint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.deleteCheckpoint(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["checkpoints"] })
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    },
  })
}

export function useVerifySafetyZone() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      validUntilISO,
    }: {
      id: string
      validUntilISO?: string
    }) => api.verifySafetyZone(id, validUntilISO),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.safetyZones })
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    },
  })
}

export function useDeleteSafetyZone() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.deleteSafetyZone(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.safetyZones })
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    },
  })
}

export function useCreateSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      type: SubmissionType
      target_id?: string
      province: Province
      payload: SubmissionPayload
      submitter?: SubmitterInfo
    }) => api.createSubmission(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["submissions"] })
    },
  })
}

export function useConfirmCheckpoint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.confirmCheckpoint(id),
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
      void qc.invalidateQueries({ queryKey: ["checkpoints"] })
      void qc.invalidateQueries({ queryKey: ["checkpoint-rating", id] })
    },
  })
}

export function useCheckpointComments(checkpointId?: string) {
  return useQuery({
    queryKey: queryKeys.comments(checkpointId ?? ""),
    queryFn: () => api.listCheckpointComments(checkpointId!),
    enabled: Boolean(checkpointId),
    staleTime: 0,
    refetchInterval: 3_500,
    refetchIntervalInBackground: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
}

export function useCreateCheckpointComment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      checkpointId,
      content,
      parentId,
      linkUrl,
      mediaUrls,
    }: {
      checkpointId: string
      content: string
      parentId?: string
      linkUrl?: string
      mediaUrls?: string[]
    }) =>
      api.createCheckpointComment(
        checkpointId,
        content,
        parentId,
        linkUrl,
        mediaUrls
      ),
    onSuccess: (created, vars) => {
      const key = queryKeys.comments(vars.checkpointId)
      if (created?.id) {
        qc.setQueryData<
          import("@/api/types").CheckpointComment[]
        >(key, (prev) => {
          const list = prev ?? []
          if (list.some((item) => item.id === created.id)) return list
          return [created, ...list]
        })
      }
      void qc.invalidateQueries({ queryKey: key })
    },
  })
}

export function useUpdateCheckpointComment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      checkpointId,
      commentId,
      content,
      linkUrl,
      mediaUrls,
    }: {
      checkpointId: string
      commentId: string
      content: string
      linkUrl?: string
      mediaUrls?: string[]
    }) =>
      api.updateCheckpointComment(checkpointId, commentId, {
        content,
        linkUrl,
        mediaUrls,
      }),
    onSuccess: (updated, vars) => {
      const key = queryKeys.comments(vars.checkpointId)
      if (updated?.id) {
        qc.setQueryData<
          import("@/api/types").CheckpointComment[]
        >(key, (prev) =>
          (prev ?? []).map((item) =>
            item.id === updated.id ? updated : item
          )
        )
      }
      void qc.invalidateQueries({ queryKey: key })
    },
  })
}

export function useDeleteCheckpointComment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      checkpointId,
      commentId,
    }: {
      checkpointId: string
      commentId: string
    }) => api.deleteCheckpointComment(checkpointId, commentId),
    onSuccess: (_data, vars) => {
      const key = queryKeys.comments(vars.checkpointId)
      qc.setQueryData<import("@/api/types").CheckpointComment[]>(key, (prev) =>
        (prev ?? []).filter(
          (item) =>
            item.id !== vars.commentId && item.parent_id !== vars.commentId
        )
      )
      void qc.invalidateQueries({ queryKey: key })
    },
  })
}

export function useApproveSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      reviewNote,
      overridePayload,
      trustLevel,
    }: {
      id: string
      reviewNote: string
      overridePayload?: SubmissionPayload
      trustLevel?: TrustLevel
    }) => api.approveSubmission(id, reviewNote, overridePayload, trustLevel),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["submissions"] })
      void qc.invalidateQueries({ queryKey: ["checkpoints"] })
      void qc.invalidateQueries({ queryKey: queryKeys.safetyZones })
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
    },
  })
}

export function useRejectSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reviewNote }: { id: string; reviewNote: string }) =>
      api.rejectSubmission(id, reviewNote),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["submissions"] })
    },
  })
}

export function usePopularFeed(params: {
  tab: PopularFeedTab
  province?: string
  lat?: number
  lng?: number
  limit?: number
  enabled?: boolean
}) {
  return useInfiniteQuery<PopularFeedResponse>({
    queryKey: queryKeys.popularFeed(params.tab, params.province),
    initialPageParam: "",
    queryFn: async ({ pageParam }) => {
      try {
        return await api.getPopularFeed({
          tab: params.tab,
          province: params.province,
          lat: params.lat,
          lng: params.lng,
          cursor:
            typeof pageParam === "string" && pageParam ? pageParam : undefined,
          limit: params.limit ?? 10,
        })
      } catch {
        const filtered = DEMO_MAP_BUNDLE.checkpoints.filter(
          (cp) =>
            !params.province ||
            params.province === "ALL" ||
            cp.province === params.province
        )
        const items = filtered.map((cp) => ({
          checkpoint: cp,
          stats: {
            view_count: 120 + (cp.safety.confirm_count ?? 0) * 14,
            like_count: 24 + (cp.safety.confirm_count ?? 0) * 5,
            nav_start_count: 8 + (cp.safety.confirm_count ?? 0) * 2,
            confirm_count: cp.safety.confirm_count ?? 0,
            is_liked: false,
            popularity_score:
              50 +
              (cp.safety.confirm_count ?? 0) * 4 +
              (cp.photos?.length ?? 0) * 3,
          },
        }))
        return {
          items,
          next_cursor: "",
          has_more: false,
          total: items.length,
        }
      }
    },
    getNextPageParam: (lastPage) =>
      lastPage.has_more && lastPage.next_cursor
        ? lastPage.next_cursor
        : undefined,
    enabled: params.enabled ?? true,
    staleTime: 30_000,
  })
}

export function useTogglePopularLike() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (checkpointId: string) => api.togglePopularLike(checkpointId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["popular-feed"] })
    },
  })
}

export function useCheckpointRating(checkpointId?: string, userId?: string) {
  return useQuery({
    queryKey: queryKeys.rating(checkpointId ?? "", userId),
    queryFn: () => api.getCheckpointRating(checkpointId!),
    enabled: Boolean(checkpointId),
    staleTime: 30_000,
  })
}

export function useRateCheckpoint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      checkpointId,
      score,
    }: {
      checkpointId: string
      score: number
    }) => api.rateCheckpoint(checkpointId, score),
    onSuccess: (data, vars) => {
      qc.setQueriesData<import("./types").CheckpointRatingSummary>(
        { queryKey: ["checkpoint-rating", vars.checkpointId] },
        (prev) => ({
          ...prev,
          ...data,
          user_confirmed: data.user_confirmed ?? prev?.user_confirmed,
        })
      )
      void qc.invalidateQueries({ queryKey: ["popular-feed"] })
    },
  })
}
