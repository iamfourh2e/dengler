package checkpoint

import (
	"context"
	"errors"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type Handler struct {
	denglerv1.UnimplementedCheckpointServiceServer
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) ListCheckpoints(ctx context.Context, req *denglerv1.ListCheckpointsRequest) (*denglerv1.ListCheckpointsResponse, error) {
	includeUnpublished := req.GetIncludeUnpublished()
	if includeUnpublished {
		if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
			return nil, err
		}
	}

	items, nextToken, total, err := h.svc.List(ctx, ListFilter{
		Province:           domain.ProvinceFromProto(req.GetProvince()),
		Category:           domain.CategoryFromProto(req.GetCategory()),
		SafetyLevel:        domain.SafetyLevelFromProto(req.GetSafetyLevel()),
		IncludeUnpublished: includeUnpublished,
		Search:             req.GetSearch(),
		PageSize:           int(req.GetPageSize()),
	}, req.GetPageToken())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "list checkpoints: %v", err)
	}

	now := h.svc.Now()
	out := make([]*denglerv1.Checkpoint, 0, len(items))
	for _, cp := range items {
		out = append(out, cp.ToProto(now))
	}
	return &denglerv1.ListCheckpointsResponse{
		Checkpoints:   out,
		NextPageToken: nextToken,
		TotalCount:    total,
	}, nil
}

func (h *Handler) GetCheckpoint(ctx context.Context, req *denglerv1.GetCheckpointRequest) (*denglerv1.GetCheckpointResponse, error) {
	allowUnpublished := isPrivileged(ctx)
	cp, err := h.svc.GetByID(ctx, req.GetId(), allowUnpublished)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.Internal, "get checkpoint: %v", err)
	}
	return &denglerv1.GetCheckpointResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) GetCheckpointBySlug(ctx context.Context, req *denglerv1.GetCheckpointBySlugRequest) (*denglerv1.GetCheckpointBySlugResponse, error) {
	allowUnpublished := isPrivileged(ctx)
	cp, err := h.svc.GetBySlug(ctx, req.GetSlug(), allowUnpublished)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.Internal, "get checkpoint by slug: %v", err)
	}
	return &denglerv1.GetCheckpointBySlugResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) CreateCheckpoint(ctx context.Context, req *denglerv1.CreateCheckpointRequest) (*denglerv1.CreateCheckpointResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}

	loc, err := domain.GeoPointFromProto(req.GetLocation())
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}

	cp, err := h.svc.Create(ctx, CreateInput{
		Name:              domain.LocalizedFromProto(req.GetName()),
		Notes:             domain.LocalizedFromProto(req.GetNotes()),
		Province:          domain.ProvinceFromProto(req.GetProvince()),
		Category:          domain.CategoryFromProto(req.GetCategory()),
		Location:          loc,
		SafetyLevel:       domain.SafetyLevelFromProto(req.GetSafetyLevel()),
		SafetySummary:     domain.LocalizedFromProto(req.GetSafetySummary()),
		AccessTypes:       domain.AccessTypesFromProto(req.GetAccessTypes()),
		Facilities:        domain.FacilitiesFromProto(req.GetFacilities()),
		EntryFee:          domain.EntryFeeFromProto(req.GetEntryFee()),
		SignalCoverage:    domain.SignalCoverageFromProto(req.GetSignalCoverage()),
		EmergencyContacts: domain.EmergencyContactsFromProto(req.GetEmergencyContacts()),
		Photos:            domain.PhotosFromProto(req.GetPhotos()),
		IsPublished:       req.GetIsPublished(),
		VerifiedBy:        p.UserID,
	})
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	return &denglerv1.CreateCheckpointResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) UpdateCheckpoint(ctx context.Context, req *denglerv1.UpdateCheckpointRequest) (*denglerv1.UpdateCheckpointResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
		return nil, err
	}
	if req.GetCheckpoint() == nil || req.GetUpdateMask() == nil {
		return nil, status.Error(codes.InvalidArgument, "checkpoint and update_mask are required")
	}

	in := req.GetCheckpoint()
	patch := &Checkpoint{
		Name:              domain.LocalizedFromProto(in.GetName()),
		Notes:             domain.LocalizedFromProto(in.GetNotes()),
		Province:          domain.ProvinceFromProto(in.GetProvince()),
		Category:          domain.CategoryFromProto(in.GetCategory()),
		AccessTypes:       domain.AccessTypesFromProto(in.GetAccessTypes()),
		Facilities:        domain.FacilitiesFromProto(in.GetFacilities()),
		EntryFee:          domain.EntryFeeFromProto(in.GetEntryFee()),
		SignalCoverage:    domain.SignalCoverageFromProto(in.GetSignalCoverage()),
		EmergencyContacts: domain.EmergencyContactsFromProto(in.GetEmergencyContacts()),
		Photos:            domain.PhotosFromProto(in.GetPhotos()),
		IsPublished:       in.GetIsPublished(),
	}
	if in.GetLocation() != nil {
		patch.Location = domain.NewGeoJSONPoint(in.GetLocation().GetLng(), in.GetLocation().GetLat())
	}
	if in.GetSafety() != nil {
		patch.Safety = Safety{
			Status:  domain.SafetyLevelFromProto(in.GetSafety().GetStatus()),
			Summary: domain.LocalizedFromProto(in.GetSafety().GetSummary()),
		}
	}

	cp, err := h.svc.ApplyPatch(ctx, req.GetId(), patch, req.GetUpdateMask().GetPaths())
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	return &denglerv1.UpdateCheckpointResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) VerifyCheckpoint(ctx context.Context, req *denglerv1.VerifyCheckpointRequest) (*denglerv1.VerifyCheckpointResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	var summary *domain.LocalizedText
	if req.GetSafetySummary() != nil {
		loc := domain.LocalizedFromProto(req.GetSafetySummary())
		summary = &loc
	}
	cp, err := h.svc.Verify(ctx, req.GetId(), p.UserID, domain.SafetyLevelFromProto(req.GetSafetyLevel()), summary)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.Internal, "verify checkpoint: %v", err)
	}
	return &denglerv1.VerifyCheckpointResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) ConfirmCheckpoint(ctx context.Context, req *denglerv1.ConfirmCheckpointRequest) (*denglerv1.ConfirmCheckpointResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}

	cp, err := h.svc.Confirm(ctx, req.GetId(), p.UserID)
	if err != nil {
		if errors.Is(err, ErrAlreadyConfirmed) {
			return nil, status.Error(codes.AlreadyExists, err.Error())
		}
		if errors.Is(err, ErrConfirmRateLimited) {
			return nil, status.Error(codes.ResourceExhausted, err.Error())
		}
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.Internal, "confirm checkpoint: %v", err)
	}
	return &denglerv1.ConfirmCheckpointResponse{Checkpoint: cp.ToProto(h.svc.Now())}, nil
}

func (h *Handler) DeleteCheckpoint(ctx context.Context, req *denglerv1.DeleteCheckpointRequest) (*denglerv1.DeleteCheckpointResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleAdmin); err != nil {
		return nil, err
	}
	if err := h.svc.SoftDelete(ctx, req.GetId()); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "checkpoint not found")
		}
		return nil, status.Errorf(codes.Internal, "delete checkpoint: %v", err)
	}
	return &denglerv1.DeleteCheckpointResponse{Deleted: true}, nil
}

func isPrivileged(ctx context.Context) bool {
	p, ok := auth.FromContext(ctx)
	return ok && (p.Role == auth.RoleAdmin || p.Role == auth.RoleApprover)
}
