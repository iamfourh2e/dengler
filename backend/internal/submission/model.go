package submission

import (
	"errors"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	TypeNewCheckpoint    = "NEW_CHECKPOINT"
	TypeUpdateCheckpoint = "UPDATE_CHECKPOINT"
	TypeNewSafetyZone    = "NEW_SAFETY_ZONE"

	StatusPending  = "PENDING"
	StatusApproved = "APPROVED"
	StatusRejected = "REJECTED"
)

var (
	ErrNotFound         = errors.New("submission not found")
	ErrAlreadyProcessed = errors.New("submission has already been reviewed")
	ErrRateLimited      = errors.New("submission rate limit exceeded (max 5 per hour)")
)

type Payload struct {
	Name              domain.LocalizedText      `bson:"name" json:"name"`
	Notes             domain.LocalizedText      `bson:"notes" json:"notes"`
	Category          string                    `bson:"category,omitempty" json:"category,omitempty"`
	Location          *domain.GeoJSONPoint      `bson:"location,omitempty" json:"location,omitempty"`
	RadiusM           float64                   `bson:"radius_m,omitempty" json:"radius_m,omitempty"`
	SafetyLevel       string                    `bson:"safety_level,omitempty" json:"safety_level,omitempty"`
	SafetySummary     domain.LocalizedText      `bson:"safety_summary" json:"safety_summary"`
	AccessTypes       []string                  `bson:"access_types,omitempty" json:"access_types,omitempty"`
	Facilities        []string                  `bson:"facilities,omitempty" json:"facilities,omitempty"`
	SignalCoverage    *domain.SignalCoverage    `bson:"signal_coverage,omitempty" json:"signal_coverage,omitempty"`
	EmergencyContacts []domain.EmergencyContact `bson:"emergency_contacts,omitempty" json:"emergency_contacts,omitempty"`
	Photos            []domain.Photo            `bson:"photos,omitempty" json:"photos,omitempty"`
}

func (p Payload) ToProto() *denglerv1.SubmissionPayload {
	contacts := make([]*denglerv1.EmergencyContact, 0, len(p.EmergencyContacts))
	for _, c := range p.EmergencyContacts {
		contacts = append(contacts, c.ToProto())
	}
	photos := make([]*denglerv1.Photo, 0, len(p.Photos))
	for _, ph := range p.Photos {
		photos = append(photos, ph.ToProto())
	}
	out := &denglerv1.SubmissionPayload{
		Name:              p.Name.ToProto(),
		Notes:             p.Notes.ToProto(),
		Category:          domain.CategoryToProto(p.Category),
		RadiusM:           p.RadiusM,
		SafetyLevel:       domain.SafetyLevelToProto(p.SafetyLevel),
		SafetySummary:     p.SafetySummary.ToProto(),
		AccessTypes:       domain.AccessTypesToProto(p.AccessTypes),
		Facilities:        domain.FacilitiesToProto(p.Facilities),
		EmergencyContacts: contacts,
		Photos:            photos,
	}
	if p.SignalCoverage != nil {
		out.SignalCoverage = p.SignalCoverage.ToProto()
	}
	if p.Location != nil {
		out.Location = p.Location.ToProto()
	}
	return out
}

func PayloadFromProto(p *denglerv1.SubmissionPayload) Payload {
	if p == nil {
		return Payload{}
	}
	out := Payload{
		Name:              domain.LocalizedFromProto(p.GetName()),
		Notes:             domain.LocalizedFromProto(p.GetNotes()),
		Category:          domain.CategoryFromProto(p.GetCategory()),
		RadiusM:           p.GetRadiusM(),
		SafetyLevel:       domain.SafetyLevelFromProto(p.GetSafetyLevel()),
		SafetySummary:     domain.LocalizedFromProto(p.GetSafetySummary()),
		AccessTypes:       domain.AccessTypesFromProto(p.GetAccessTypes()),
		Facilities:        domain.FacilitiesFromProto(p.GetFacilities()),
		EmergencyContacts: domain.EmergencyContactsFromProto(p.GetEmergencyContacts()),
		Photos:            domain.PhotosFromProto(p.GetPhotos()),
	}
	if p.GetSignalCoverage() != nil {
		sc := domain.SignalCoverageFromProto(p.GetSignalCoverage())
		out.SignalCoverage = &sc
	}
	if p.GetLocation() != nil {
		pt := domain.NewGeoJSONPoint(p.GetLocation().GetLng(), p.GetLocation().GetLat())
		out.Location = &pt
	}
	return out
}

type SubmitterInfo struct {
	UserID  string `bson:"user_id,omitempty" json:"user_id,omitempty"`
	Name    string `bson:"name,omitempty" json:"name,omitempty"`
	Contact string `bson:"contact,omitempty" json:"contact,omitempty"`
	Note    string `bson:"note,omitempty" json:"note,omitempty"`
}

func (s SubmitterInfo) ToProto() *denglerv1.SubmitterInfo {
	return &denglerv1.SubmitterInfo{
		UserId:  s.UserID,
		Name:    s.Name,
		Contact: s.Contact,
		Note:    s.Note,
	}
}

type Submission struct {
	ID                string        `bson:"_id" json:"id"`
	Type              string        `bson:"type" json:"type"`
	Status            string        `bson:"status" json:"status"`
	TargetID          string        `bson:"target_id,omitempty" json:"target_id,omitempty"`
	Province          string        `bson:"province" json:"province"`
	Payload           Payload       `bson:"payload" json:"payload"`
	Submitter         SubmitterInfo `bson:"submitter" json:"submitter"`
	ReviewedBy        string        `bson:"reviewed_by,omitempty" json:"reviewed_by,omitempty"`
	ReviewedAt        *time.Time    `bson:"reviewed_at,omitempty" json:"reviewed_at,omitempty"`
	ReviewNote        string        `bson:"review_note,omitempty" json:"review_note,omitempty"`
	ResultingEntityID string        `bson:"resulting_entity_id,omitempty" json:"resulting_entity_id,omitempty"`
	CreatedAt         time.Time     `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time     `bson:"updated_at" json:"updated_at"`
}

func (s *Submission) ToProto() *denglerv1.Submission {
	if s == nil {
		return nil
	}
	out := &denglerv1.Submission{
		Id:                s.ID,
		Type:              domain.SubmissionTypeToProto(s.Type),
		Status:            domain.SubmissionStatusToProto(s.Status),
		TargetId:          s.TargetID,
		Province:          domain.ProvinceToProto(s.Province),
		Payload:           s.Payload.ToProto(),
		Submitter:         s.Submitter.ToProto(),
		ReviewedBy:        s.ReviewedBy,
		ReviewNote:        s.ReviewNote,
		ResultingEntityId: s.ResultingEntityID,
		CreatedAt:         timestamppb.New(s.CreatedAt),
		UpdatedAt:         timestamppb.New(s.UpdatedAt),
	}
	if s.ReviewedAt != nil {
		out.ReviewedAt = timestamppb.New(*s.ReviewedAt)
	}
	return out
}

type ListFilter struct {
	Status          string
	Type            string
	Province        string
	PageSize        int
	Offset          int
	CursorCreatedAt *time.Time
	CursorID        string
}
