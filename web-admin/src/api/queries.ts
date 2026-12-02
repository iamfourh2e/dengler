import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "./client"
import type {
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
  comments: (checkpointId: string) => ["checkpoint-comments", checkpointId] as const,
  mapBundle: (province?: Province) => ["map-bundle", province ?? "ALL"] as const,
  checkpoints: (search?: string) => ["checkpoints", search ?? ""] as const,
  safetyZones: ["safety-zones"] as const,
  submissions: (status?: SubmissionStatus) => ["submissions", status ?? "ALL"] as const,
}

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => api.getMe(),
    staleTime: 60_000,
    retry: false,
  })
}

export function useMapBundle(province?: Province) {
  return useQuery({
    queryKey: queryKeys.mapBundle(province),
    queryFn: () => api.getMapBundle(province),
    staleTime: 30_000,
  })
}

export function useAdminCheckpoints(search?: string) {
  return useQuery({
    queryKey: queryKeys.checkpoints(search),
    queryFn: () => api.listCheckpoints({ includeUnpublished: true, search }),
  })
}

export function useAdminSafetyZones() {
  return useQuery({
    queryKey: queryKeys.safetyZones,
    queryFn: () => api.listSafetyZones(true),
  })
}

export function useSubmissions(status?: SubmissionStatus, enabled = true) {
  return useQuery({
    queryKey: queryKeys.submissions(status),
    queryFn: () => api.listSubmissions(status),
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
    mutationFn: ({ id, role, is_active }: { id: string; role?: UserRole; is_active?: boolean }) =>
      api.updateUser(id, { role, is_active }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.users })
    },
  })
}

export function useVerifyCheckpoint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, safetyLevel, summaryEn }: { id: string; safetyLevel?: SafetyLevel; summaryEn?: string }) =>
      api.verifyCheckpoint(id, safetyLevel, summaryEn),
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
    mutationFn: ({ id, validUntilISO }: { id: string; validUntilISO?: string }) =>
      api.verifySafetyZone(id, validUntilISO),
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["map-bundle"] })
      void qc.invalidateQueries({ queryKey: ["checkpoints"] })
    },
  })
}

export function useCheckpointComments(checkpointId?: string) {
  return useQuery({
    queryKey: queryKeys.comments(checkpointId ?? ""),
    queryFn: () => api.listCheckpointComments(checkpointId!),
    enabled: Boolean(checkpointId),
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
    }) => api.createCheckpointComment(checkpointId, content, parentId, linkUrl, mediaUrls),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.comments(vars.checkpointId) })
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
    }) => api.updateCheckpointComment(checkpointId, commentId, { content, linkUrl, mediaUrls }),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.comments(vars.checkpointId) })
    },
  })
}

export function useDeleteCheckpointComment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ checkpointId, commentId }: { checkpointId: string; commentId: string }) =>
      api.deleteCheckpointComment(checkpointId, commentId),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.comments(vars.checkpointId) })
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
