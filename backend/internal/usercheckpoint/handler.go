package usercheckpoint

import (
	"context"
	"errors"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type Handler struct {
	denglerv1.UnimplementedUserCheckpointServiceServer
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func requireUser(ctx context.Context) (*auth.Principal, error) {
	return auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
}

func mapError(err error, fallback string) error {
	switch {
	case errors.Is(err, ErrInvalidInput):
		return status.Error(codes.InvalidArgument, err.Error())
	case errors.Is(err, ErrQuotaExceeded):
		return status.Error(codes.ResourceExhausted, err.Error())
	default:
		return status.Errorf(codes.Internal, "%s: %v", fallback, err)
	}
}

func (h *Handler) ListMyCheckpoints(ctx context.Context, req *denglerv1.ListMyCheckpointsRequest) (*denglerv1.ListMyCheckpointsResponse, error) {
	p, err := requireUser(ctx)
	if err != nil {
		return nil, err
	}
	var updatedSince *time.Time
	if ts := req.GetUpdatedSince(); ts != nil {
		t := ts.AsTime().UTC()
		updatedSince = &t
	}
	items, nextToken, total, err := h.svc.List(ctx, p.UserID, updatedSince, int(req.GetPageSize()), req.GetPageToken())
	if err != nil {
		return nil, mapError(err, "list user checkpoints")
	}
	out := make([]*denglerv1.UserCheckpoint, 0, len(items))
	for _, item := range items {
		out = append(out, item.ToProto())
	}
	return &denglerv1.ListMyCheckpointsResponse{
		Checkpoints:   out,
		NextPageToken: nextToken,
		TotalCount:    total,
	}, nil
}

func (h *Handler) UpsertMyCheckpoint(ctx context.Context, req *denglerv1.UpsertMyCheckpointRequest) (*denglerv1.UpsertMyCheckpointResponse, error) {
	p, err := requireUser(ctx)
	if err != nil {
		return nil, err
	}
	rec, err := h.svc.Upsert(ctx, p.UserID, FromUpsertProto(req))
	if err != nil {
		return nil, mapError(err, "upsert user checkpoint")
	}
	return &denglerv1.UpsertMyCheckpointResponse{Checkpoint: rec.ToProto()}, nil
}

func (h *Handler) DeleteMyCheckpoint(ctx context.Context, req *denglerv1.DeleteMyCheckpointRequest) (*denglerv1.DeleteMyCheckpointResponse, error) {
	p, err := requireUser(ctx)
	if err != nil {
		return nil, err
	}
	_, deleted, err := h.svc.Delete(ctx, p.UserID, req.GetClientId())
	if err != nil {
		return nil, mapError(err, "delete user checkpoint")
	}
	return &denglerv1.DeleteMyCheckpointResponse{Deleted: deleted}, nil
}

func (h *Handler) SyncMyCheckpoints(ctx context.Context, req *denglerv1.SyncMyCheckpointsRequest) (*denglerv1.SyncMyCheckpointsResponse, error) {
	p, err := requireUser(ctx)
	if err != nil {
		return nil, err
	}
	changed := make([]*UserCheckpoint, 0, len(req.GetChanged()))
	for _, item := range req.GetChanged() {
		if item == nil {
			continue
		}
		changed = append(changed, FromProto(item))
	}
	result, err := h.svc.Sync(ctx, p.UserID, SyncInput{
		Changed:          changed,
		DeletedClientIDs: req.GetDeletedClientIds(),
	})
	if err != nil {
		return nil, mapError(err, "sync user checkpoints")
	}
	out := make([]*denglerv1.UserCheckpoint, 0, len(result.Checkpoints))
	for _, item := range result.Checkpoints {
		out = append(out, item.ToProto())
	}
	return &denglerv1.SyncMyCheckpointsResponse{
		Checkpoints:      out,
		DeletedClientIds: result.DeletedClientIDs,
		SyncedAt:         timestamppb.New(result.SyncedAt),
	}, nil
}
