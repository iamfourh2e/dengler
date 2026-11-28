package bookmark

import (
	"context"
	"strings"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type Handler struct {
	denglerv1.UnimplementedBookmarkServiceServer
	repo Repository
}

func NewHandler(repo Repository) *Handler {
	return &Handler{repo: repo}
}

func (h *Handler) ListBookmarks(ctx context.Context, _ *denglerv1.ListBookmarksRequest) (*denglerv1.ListBookmarksResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	ids, err := h.repo.ListByUser(ctx, p.UserID)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "list bookmarks: %v", err)
	}
	return &denglerv1.ListBookmarksResponse{CheckpointIds: ids}, nil
}

func (h *Handler) AddBookmark(ctx context.Context, req *denglerv1.AddBookmarkRequest) (*denglerv1.AddBookmarkResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	cpID := strings.TrimSpace(req.GetCheckpointId())
	if cpID == "" {
		return nil, status.Error(codes.InvalidArgument, "checkpoint_id is required")
	}
	if err := h.repo.Add(ctx, p.UserID, cpID); err != nil {
		return nil, status.Errorf(codes.Internal, "add bookmark: %v", err)
	}
	return &denglerv1.AddBookmarkResponse{Added: true}, nil
}

func (h *Handler) RemoveBookmark(ctx context.Context, req *denglerv1.RemoveBookmarkRequest) (*denglerv1.RemoveBookmarkResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	cpID := strings.TrimSpace(req.GetCheckpointId())
	if cpID == "" {
		return nil, status.Error(codes.InvalidArgument, "checkpoint_id is required")
	}
	if err := h.repo.Remove(ctx, p.UserID, cpID); err != nil {
		return nil, status.Errorf(codes.Internal, "remove bookmark: %v", err)
	}
	return &denglerv1.RemoveBookmarkResponse{Removed: true}, nil
}

func (h *Handler) SyncBookmarks(ctx context.Context, req *denglerv1.SyncBookmarksRequest) (*denglerv1.SyncBookmarksResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	ids, err := h.repo.AddMany(ctx, p.UserID, req.GetCheckpointIds())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "sync bookmarks: %v", err)
	}
	return &denglerv1.SyncBookmarksResponse{CheckpointIds: ids}, nil
}
