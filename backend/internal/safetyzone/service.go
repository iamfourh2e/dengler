package safetyzone

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/dengler/backend/internal/domain"
	"github.com/google/uuid"
)

type Service struct {
	repo Repository
	now  func() time.Time
}

func NewService(repo Repository) *Service {
	return &Service{
		repo: repo,
		now:  func() time.Time { return time.Now().UTC() },
	}
}

type CreateInput struct {
	Name       domain.LocalizedText
	Province   string
	Level      string
	Reason     domain.LocalizedText
	Center     domain.GeoJSONPoint
	RadiusM    float64
	ValidFrom  *time.Time
	ValidUntil *time.Time
	IsActive   bool
	VerifiedBy string
}

func (s *Service) Create(ctx context.Context, in CreateInput) (*SafetyZone, error) {
	if strings.TrimSpace(in.Name.EN) == "" {
		return nil, fmt.Errorf("name.en is required")
	}
	if in.Province == "" || in.Province == "UNSPECIFIED" {
		return nil, fmt.Errorf("province is required")
	}
	if in.Level == "" || in.Level == "UNSPECIFIED" {
		return nil, fmt.Errorf("level is required")
	}
	if err := domain.ValidateCoords(in.Center.Lng(), in.Center.Lat()); err != nil {
		return nil, err
	}
	if in.RadiusM < MinRadiusMeters || in.RadiusM > MaxRadiusMeters {
		return nil, fmt.Errorf("radius_m must be between %.0f and %.0f meters", MinRadiusMeters, MaxRadiusMeters)
	}

	now := s.now()
	if in.ValidFrom == nil {
		vf := now
		in.ValidFrom = &vf
	}

	z := &SafetyZone{
		ID:             uuid.NewString(),
		Name:           in.Name,
		Province:       in.Province,
		Level:          in.Level,
		Reason:         in.Reason,
		GeometryType:   "CIRCLE",
		Center:         in.Center,
		RadiusM:        in.RadiusM,
		ValidFrom:      in.ValidFrom,
		ValidUntil:     in.ValidUntil,
		LastVerifiedAt: &now,
		VerifiedBy:     in.VerifiedBy,
		IsActive:       in.IsActive,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if err := s.repo.Create(ctx, z); err != nil {
		return nil, err
	}
	return z, nil
}

func (s *Service) List(ctx context.Context, filter ListFilter) ([]*SafetyZone, error) {
	return s.repo.List(ctx, filter)
}

func (s *Service) ApplyPatch(ctx context.Context, id string, patch *SafetyZone, paths []string) (*SafetyZone, error) {
	if len(paths) == 0 {
		return nil, fmt.Errorf("update_mask must specify at least one field")
	}
	existing, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}

	for _, path := range paths {
		switch strings.TrimSpace(path) {
		case "name":
			if strings.TrimSpace(patch.Name.EN) == "" {
				return nil, fmt.Errorf("name.en cannot be empty")
			}
			existing.Name = patch.Name
		case "province":
			if patch.Province == "" || patch.Province == "UNSPECIFIED" {
				return nil, fmt.Errorf("province cannot be unspecified")
			}
			existing.Province = patch.Province
		case "level":
			if patch.Level == "" || patch.Level == "UNSPECIFIED" {
				return nil, fmt.Errorf("level cannot be unspecified")
			}
			existing.Level = patch.Level
		case "reason":
			existing.Reason = patch.Reason
		case "center":
			if err := domain.ValidateCoords(patch.Center.Lng(), patch.Center.Lat()); err != nil {
				return nil, err
			}
			existing.Center = patch.Center
		case "radius_m":
			if patch.RadiusM < MinRadiusMeters || patch.RadiusM > MaxRadiusMeters {
				return nil, fmt.Errorf("radius_m must be between %.0f and %.0f meters", MinRadiusMeters, MaxRadiusMeters)
			}
			existing.RadiusM = patch.RadiusM
		case "valid_from":
			existing.ValidFrom = patch.ValidFrom
		case "valid_until":
			existing.ValidUntil = patch.ValidUntil
		case "is_active":
			existing.IsActive = patch.IsActive
		default:
			return nil, fmt.Errorf("unsupported update_mask field: %s", path)
		}
	}

	existing.UpdatedAt = s.now()
	if err := s.repo.Update(ctx, existing); err != nil {
		return nil, err
	}
	return existing, nil
}

func (s *Service) Verify(ctx context.Context, id, verifierID, level string, reason *domain.LocalizedText, validUntil *time.Time) (*SafetyZone, error) {
	existing, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	now := s.now()
	if level != "" && level != "UNSPECIFIED" {
		existing.Level = level
	}
	if reason != nil && (reason.EN != "" || reason.KM != "") {
		existing.Reason = *reason
	}
	if validUntil != nil {
		existing.ValidUntil = validUntil
	}
	existing.LastVerifiedAt = &now
	existing.VerifiedBy = verifierID
	existing.UpdatedAt = now

	if err := s.repo.Update(ctx, existing); err != nil {
		return nil, err
	}
	return existing, nil
}

func (s *Service) SoftDelete(ctx context.Context, id string) error {
	return s.repo.SoftDelete(ctx, id, s.now())
}

func (s *Service) Now() time.Time {
	return s.now()
}
