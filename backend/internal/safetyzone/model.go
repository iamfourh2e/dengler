package safetyzone

import (
	"errors"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	MinRadiusMeters = 10.0
	MaxRadiusMeters = 50000.0
	StaleThreshold  = 30 * 24 * time.Hour
)

var ErrNotFound = errors.New("safety zone not found")

type SafetyZone struct {
	ID             string               `bson:"_id" json:"id"`
	Name           domain.LocalizedText `bson:"name" json:"name"`
	Province       string               `bson:"province" json:"province"`
	Level          string               `bson:"level" json:"level"`
	Reason         domain.LocalizedText `bson:"reason" json:"reason"`
	GeometryType   string               `bson:"geometry_type" json:"geometry_type"`
	Center         domain.GeoJSONPoint  `bson:"center" json:"center"`
	RadiusM        float64              `bson:"radius_m" json:"radius_m"`
	ValidFrom      *time.Time           `bson:"valid_from,omitempty" json:"valid_from,omitempty"`
	ValidUntil     *time.Time           `bson:"valid_until,omitempty" json:"valid_until,omitempty"`
	LastVerifiedAt *time.Time           `bson:"last_verified_at,omitempty" json:"last_verified_at,omitempty"`
	VerifiedBy     string               `bson:"verified_by,omitempty" json:"verified_by,omitempty"`
	IsActive       bool                 `bson:"is_active" json:"is_active"`
	DeletedAt      *time.Time           `bson:"deleted_at,omitempty" json:"deleted_at,omitempty"`
	CreatedAt      time.Time            `bson:"created_at" json:"created_at"`
	UpdatedAt      time.Time            `bson:"updated_at" json:"updated_at"`
}

// DeriveReviewState implements fail-closed expiry: expired zones stay visible
// as EXPIRED_PENDING_REVIEW until an authorized reviewer explicitly acts.
func (z *SafetyZone) DeriveReviewState(now time.Time) (reviewState string, isStale bool) {
	if z.ValidUntil != nil && now.After(*z.ValidUntil) {
		return "EXPIRED_PENDING_REVIEW", true
	}
	if z.LastVerifiedAt == nil || now.Sub(*z.LastVerifiedAt) > StaleThreshold {
		return "ACTIVE", true
	}
	return "ACTIVE", false
}

func (z *SafetyZone) ToProto(now time.Time) *denglerv1.SafetyZone {
	if z == nil {
		return nil
	}
	reviewState, isStale := z.DeriveReviewState(now)
	out := &denglerv1.SafetyZone{
		Id:           z.ID,
		Name:         z.Name.ToProto(),
		Province:     domain.ProvinceToProto(z.Province),
		Level:        domain.SafetyLevelToProto(z.Level),
		Reason:       z.Reason.ToProto(),
		GeometryType: z.GeometryType,
		Center:       z.Center.ToProto(),
		RadiusM:      z.RadiusM,
		VerifiedBy:   z.VerifiedBy,
		IsActive:     z.IsActive,
		ReviewState:  domain.ReviewStateToProto(reviewState),
		IsStale:      isStale,
		CreatedAt:    timestamppb.New(z.CreatedAt),
		UpdatedAt:    timestamppb.New(z.UpdatedAt),
	}
	if z.ValidFrom != nil {
		out.ValidFrom = timestamppb.New(*z.ValidFrom)
	}
	if z.ValidUntil != nil {
		out.ValidUntil = timestamppb.New(*z.ValidUntil)
	}
	if z.LastVerifiedAt != nil {
		out.LastVerifiedAt = timestamppb.New(*z.LastVerifiedAt)
	}
	return out
}

type ListFilter struct {
	Province        string
	Level           string
	IncludeInactive bool
}
