package checkpoint

import (
	"errors"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const StaleThreshold = 30 * 24 * time.Hour

var ErrNotFound = errors.New("checkpoint not found")

type Safety struct {
	Status             string               `bson:"status" json:"status"`
	Summary            domain.LocalizedText `bson:"summary" json:"summary"`
	LastVerifiedAt     *time.Time           `bson:"last_verified_at,omitempty" json:"last_verified_at,omitempty"`
	VerifiedBy         string               `bson:"verified_by,omitempty" json:"verified_by,omitempty"`
	TrustLevel         string               `bson:"trust_level,omitempty" json:"trust_level,omitempty"`
	ConfirmCount       int32                `bson:"confirm_count" json:"confirm_count"`
	ConfirmedByUserIDs []string             `bson:"confirmed_by_user_ids,omitempty" json:"-"`
}

type Checkpoint struct {
	ID                string                    `bson:"_id" json:"id"`
	Slug              string                    `bson:"slug" json:"slug"`
	Name              domain.LocalizedText      `bson:"name" json:"name"`
	Notes             domain.LocalizedText      `bson:"notes" json:"notes"`
	Province          string                    `bson:"province" json:"province"`
	Category          string                    `bson:"category" json:"category"`
	Location          domain.GeoJSONPoint       `bson:"location" json:"location"`
	Safety            Safety                    `bson:"safety" json:"safety"`
	AccessTypes       []string                  `bson:"access_types" json:"access_types"`
	Facilities        []string                  `bson:"facilities" json:"facilities"`
	EntryFee          *domain.EntryFee          `bson:"entry_fee,omitempty" json:"entry_fee,omitempty"`
	SignalCoverage    domain.SignalCoverage     `bson:"signal_coverage" json:"signal_coverage"`
	EmergencyContacts []domain.EmergencyContact `bson:"emergency_contacts" json:"emergency_contacts"`
	Photos            []domain.Photo            `bson:"photos" json:"photos"`
	IsPublished       bool                      `bson:"is_published" json:"is_published"`
	DeletedAt         *time.Time                `bson:"deleted_at,omitempty" json:"deleted_at,omitempty"`
	CreatedAt         time.Time                 `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time                 `bson:"updated_at" json:"updated_at"`
}

func (c *Checkpoint) IsStale(now time.Time) bool {
	if c.Safety.LastVerifiedAt == nil {
		return true
	}
	return now.Sub(*c.Safety.LastVerifiedAt) > StaleThreshold
}

func (c *Checkpoint) ToProto(now time.Time) *denglerv1.Checkpoint {
	if c == nil {
		return nil
	}
	safety := &denglerv1.CheckpointSafety{
		Status:       domain.SafetyLevelToProto(c.Safety.Status),
		Summary:      c.Safety.Summary.ToProto(),
		VerifiedBy:   c.Safety.VerifiedBy,
		IsStale:      c.IsStale(now),
		TrustLevel:   domain.TrustLevelToProto(c.Safety.TrustLevel),
		ConfirmCount: c.Safety.ConfirmCount,
	}
	if c.Safety.LastVerifiedAt != nil {
		safety.LastVerifiedAt = timestamppb.New(*c.Safety.LastVerifiedAt)
	}

	contacts := make([]*denglerv1.EmergencyContact, 0, len(c.EmergencyContacts))
	for _, ec := range c.EmergencyContacts {
		contacts = append(contacts, ec.ToProto())
	}
	photos := make([]*denglerv1.Photo, 0, len(c.Photos))
	for _, ph := range c.Photos {
		photos = append(photos, ph.ToProto())
	}

	return &denglerv1.Checkpoint{
		Id:                c.ID,
		Slug:              c.Slug,
		Name:              c.Name.ToProto(),
		Notes:             c.Notes.ToProto(),
		Province:          domain.ProvinceToProto(c.Province),
		Category:          domain.CategoryToProto(c.Category),
		Location:          c.Location.ToProto(),
		Safety:            safety,
		AccessTypes:       domain.AccessTypesToProto(c.AccessTypes),
		Facilities:        domain.FacilitiesToProto(c.Facilities),
		EntryFee:          c.EntryFee.ToProto(),
		SignalCoverage:    c.SignalCoverage.ToProto(),
		EmergencyContacts: contacts,
		Photos:            photos,
		IsPublished:       c.IsPublished,
		CreatedAt:         timestamppb.New(c.CreatedAt),
		UpdatedAt:         timestamppb.New(c.UpdatedAt),
	}
}

type ListFilter struct {
	Province           string
	Category           string
	SafetyLevel        string
	IncludeUnpublished bool
	Search             string
	PageSize           int
	Offset             int
	CursorUpdatedAt    *time.Time
	CursorID           string
}
