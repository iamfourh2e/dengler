package safetyzone

import (
	"context"
	"errors"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type Handler struct {
	denglerv1.UnimplementedSafetyZoneServiceServer
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) ListSafetyZones(ctx context.Context, req *denglerv1.ListSafetyZonesRequest) (*denglerv1.ListSafetyZonesResponse, error) {
	includeInactive := req.GetIncludeInactive()
	if includeInactive {
		if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
			return nil, err
		}
	}
	zones, err := h.svc.List(ctx, ListFilter{
		Province:        domain.ProvinceFromProto(req.GetProvince()),
		Level:           domain.SafetyLevelFromProto(req.GetLevel()),
		IncludeInactive: includeInactive,
	})
	if err != nil {
		return nil, status.Errorf(codes.Internal, "list safety zones: %v", err)
	}
	now := h.svc.Now()
	out := make([]*denglerv1.SafetyZone, 0, len(zones))
	for _, z := range zones {
		out = append(out, z.ToProto(now))
	}
	return &denglerv1.ListSafetyZonesResponse{SafetyZones: out}, nil
}

func (h *Handler) CreateSafetyZone(ctx context.Context, req *denglerv1.CreateSafetyZoneRequest) (*denglerv1.CreateSafetyZoneResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	center, err := domain.GeoPointFromProto(req.GetCenter())
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	var validFrom, validUntil *time.Time
	if req.GetValidFrom() != nil {
		t := req.GetValidFrom().AsTime().UTC()
		validFrom = &t
	}
	if req.GetValidUntil() != nil {
		t := req.GetValidUntil().AsTime().UTC()
		validUntil = &t
	}

	z, err := h.svc.Create(ctx, CreateInput{
		Name:       domain.LocalizedFromProto(req.GetName()),
		Province:   domain.ProvinceFromProto(req.GetProvince()),
		Level:      domain.SafetyLevelFromProto(req.GetLevel()),
		Reason:     domain.LocalizedFromProto(req.GetReason()),
		Center:     center,
		RadiusM:    req.GetRadiusM(),
		ValidFrom:  validFrom,
		ValidUntil: validUntil,
		IsActive:   req.GetIsActive(),
		VerifiedBy: p.UserID,
	})
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	return &denglerv1.CreateSafetyZoneResponse{SafetyZone: z.ToProto(h.svc.Now())}, nil
}

func (h *Handler) UpdateSafetyZone(ctx context.Context, req *denglerv1.UpdateSafetyZoneRequest) (*denglerv1.UpdateSafetyZoneResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
		return nil, err
	}
	if req.GetSafetyZone() == nil || req.GetUpdateMask() == nil {
		return nil, status.Error(codes.InvalidArgument, "safety_zone and update_mask are required")
	}
	in := req.GetSafetyZone()
	patch := &SafetyZone{
		Name:     domain.LocalizedFromProto(in.GetName()),
		Province: domain.ProvinceFromProto(in.GetProvince()),
		Level:    domain.SafetyLevelFromProto(in.GetLevel()),
		Reason:   domain.LocalizedFromProto(in.GetReason()),
		RadiusM:  in.GetRadiusM(),
		IsActive: in.GetIsActive(),
	}
	if in.GetCenter() != nil {
		patch.Center = domain.NewGeoJSONPoint(in.GetCenter().GetLng(), in.GetCenter().GetLat())
	}
	if in.GetValidFrom() != nil {
		t := in.GetValidFrom().AsTime().UTC()
		patch.ValidFrom = &t
	}
	if in.GetValidUntil() != nil {
		t := in.GetValidUntil().AsTime().UTC()
		patch.ValidUntil = &t
	}

	z, err := h.svc.ApplyPatch(ctx, req.GetId(), patch, req.GetUpdateMask().GetPaths())
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "safety zone not found")
		}
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	return &denglerv1.UpdateSafetyZoneResponse{SafetyZone: z.ToProto(h.svc.Now())}, nil
}

func (h *Handler) VerifySafetyZone(ctx context.Context, req *denglerv1.VerifySafetyZoneRequest) (*denglerv1.VerifySafetyZoneResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	var reason *domain.LocalizedText
	if req.GetReason() != nil {
		loc := domain.LocalizedFromProto(req.GetReason())
		reason = &loc
	}
	var validUntil *time.Time
	if req.GetValidUntil() != nil {
		t := req.GetValidUntil().AsTime().UTC()
		validUntil = &t
	}

	z, err := h.svc.Verify(ctx, req.GetId(), p.UserID, domain.SafetyLevelFromProto(req.GetLevel()), reason, validUntil)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "safety zone not found")
		}
		return nil, status.Errorf(codes.Internal, "verify safety zone: %v", err)
	}
	return &denglerv1.VerifySafetyZoneResponse{SafetyZone: z.ToProto(h.svc.Now())}, nil
}

func (h *Handler) DeleteSafetyZone(ctx context.Context, req *denglerv1.DeleteSafetyZoneRequest) (*denglerv1.DeleteSafetyZoneResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleAdmin); err != nil {
		return nil, err
	}
	if err := h.svc.SoftDelete(ctx, req.GetId()); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "safety zone not found")
		}
		return nil, status.Errorf(codes.Internal, "delete safety zone: %v", err)
	}
	return &denglerv1.DeleteSafetyZoneResponse{Deleted: true}, nil
}
