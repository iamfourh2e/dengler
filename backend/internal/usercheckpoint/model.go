package usercheckpoint

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	// MaxPerUser caps active (non-deleted) personal checkpoints stored per account.
	MaxPerUser = 500
	MaxPhotos  = 3

	MaxNameENRunes      = 120
	MaxNameKMRunes      = 160
	MaxNotesRunes       = 2000
	MaxSummaryRunes     = 500
	MaxClientIDLen      = 128
	MaxPhotoURLLen      = 512
	MaxEmergencyContact = 10
	MaxPhoneLen         = 40

	// TombstoneRetention keeps soft-deleted records long enough to propagate deletes.
	TombstoneRetention = 30 * 24 * time.Hour
)

// Approximate Cambodia bounding box (frontend validates against the full border polygon).
const (
	cambodiaMinLng = 102.30
	cambodiaMaxLng = 107.70
	cambodiaMinLat = 10.30
	cambodiaMaxLat = 14.75
)

var (
	ErrNotFound      = errors.New("user checkpoint not found")
	ErrInvalidInput  = errors.New("invalid user checkpoint")
	ErrQuotaExceeded = fmt.Errorf(
		"user checkpoint limit reached (max %d per account)", MaxPerUser,
	)
)

var clientIDRegex = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

func invalid(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, fmt.Sprintf(format, args...))
}

type UserCheckpoint struct {
	ID                string                    `bson:"_id" json:"id"`
	UserID            string                    `bson:"user_id" json:"-"`
	ClientID          string                    `bson:"client_id" json:"client_id"`
	Name              domain.LocalizedText      `bson:"name" json:"name"`
	Notes             domain.LocalizedText      `bson:"notes" json:"notes"`
	Province          string                    `bson:"province" json:"province"`
	Category          string                    `bson:"category" json:"category"`
	Location          domain.GeoJSONPoint       `bson:"location" json:"location"`
	SafetyLevel       string                    `bson:"safety_level" json:"safety_level"`
	SafetySummary     domain.LocalizedText      `bson:"safety_summary" json:"safety_summary"`
	AccessTypes       []string                  `bson:"access_types,omitempty" json:"access_types,omitempty"`
	Facilities        []string                  `bson:"facilities,omitempty" json:"facilities,omitempty"`
	SignalCoverage    *domain.SignalCoverage    `bson:"signal_coverage,omitempty" json:"signal_coverage,omitempty"`
	EmergencyContacts []domain.EmergencyContact `bson:"emergency_contacts,omitempty" json:"emergency_contacts,omitempty"`
	Photos            []domain.Photo            `bson:"photos,omitempty" json:"photos,omitempty"`
	CreatedAt         time.Time                 `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time                 `bson:"updated_at" json:"updated_at"`
	DeletedAt         *time.Time                `bson:"deleted_at,omitempty" json:"deleted_at,omitempty"`
}

func (c *UserCheckpoint) ToProto() *denglerv1.UserCheckpoint {
	if c == nil {
		return nil
	}
	contacts := make([]*denglerv1.EmergencyContact, 0, len(c.EmergencyContacts))
	for _, contact := range c.EmergencyContacts {
		contacts = append(contacts, contact.ToProto())
	}
	photos := make([]*denglerv1.Photo, 0, len(c.Photos))
	for _, ph := range c.Photos {
		photos = append(photos, ph.ToProto())
	}
	out := &denglerv1.UserCheckpoint{
		Id:                c.ID,
		ClientId:          c.ClientID,
		Name:              c.Name.ToProto(),
		Notes:             c.Notes.ToProto(),
		Province:          domain.ProvinceToProto(c.Province),
		Category:          domain.CategoryToProto(c.Category),
		Location:          c.Location.ToProto(),
		SafetyLevel:       domain.SafetyLevelToProto(c.SafetyLevel),
		SafetySummary:     c.SafetySummary.ToProto(),
		AccessTypes:       domain.AccessTypesToProto(c.AccessTypes),
		Facilities:        domain.FacilitiesToProto(c.Facilities),
		EmergencyContacts: contacts,
		Photos:            photos,
		CreatedAt:         timestamppb.New(c.CreatedAt),
		UpdatedAt:         timestamppb.New(c.UpdatedAt),
	}
	if c.SignalCoverage != nil {
		out.SignalCoverage = c.SignalCoverage.ToProto()
	}
	if c.DeletedAt != nil {
		out.DeletedAt = timestamppb.New(*c.DeletedAt)
	}
	return out
}

// FromProto converts a wire UserCheckpoint (used by SyncMyCheckpoints.changed).
// ID/created_at/deleted_at are server-owned and ignored; updated_at is kept only
// as a last-write-wins hint until the service assigns canonical timestamps.
func FromProto(p *denglerv1.UserCheckpoint) *UserCheckpoint {
	if p == nil {
		return nil
	}
	out := &UserCheckpoint{
		ClientID:          strings.TrimSpace(p.GetClientId()),
		Name:              domain.LocalizedFromProto(p.GetName()),
		Notes:             domain.LocalizedFromProto(p.GetNotes()),
		Province:          domain.ProvinceFromProto(p.GetProvince()),
		Category:          domain.CategoryFromProto(p.GetCategory()),
		SafetyLevel:       domain.SafetyLevelFromProto(p.GetSafetyLevel()),
		SafetySummary:     domain.LocalizedFromProto(p.GetSafetySummary()),
		AccessTypes:       domain.AccessTypesFromProto(p.GetAccessTypes()),
		Facilities:        domain.FacilitiesFromProto(p.GetFacilities()),
		EmergencyContacts: domain.EmergencyContactsFromProto(p.GetEmergencyContacts()),
		Photos:            domain.PhotosFromProto(p.GetPhotos()),
	}
	if p.GetLocation() != nil {
		out.Location = domain.NewGeoJSONPoint(p.GetLocation().GetLng(), p.GetLocation().GetLat())
	}
	if p.GetSignalCoverage() != nil {
		sc := domain.SignalCoverageFromProto(p.GetSignalCoverage())
		out.SignalCoverage = &sc
	}
	if p.GetUpdatedAt() != nil {
		out.UpdatedAt = p.GetUpdatedAt().AsTime().UTC()
	}
	return out
}

// FromUpsertProto converts a flat UpsertMyCheckpointRequest into a record.
func FromUpsertProto(req *denglerv1.UpsertMyCheckpointRequest) *UserCheckpoint {
	if req == nil {
		return &UserCheckpoint{}
	}
	out := &UserCheckpoint{
		ClientID:          strings.TrimSpace(req.GetClientId()),
		Name:              domain.LocalizedFromProto(req.GetName()),
		Notes:             domain.LocalizedFromProto(req.GetNotes()),
		Province:          domain.ProvinceFromProto(req.GetProvince()),
		Category:          domain.CategoryFromProto(req.GetCategory()),
		SafetyLevel:       domain.SafetyLevelFromProto(req.GetSafetyLevel()),
		SafetySummary:     domain.LocalizedFromProto(req.GetSafetySummary()),
		AccessTypes:       domain.AccessTypesFromProto(req.GetAccessTypes()),
		Facilities:        domain.FacilitiesFromProto(req.GetFacilities()),
		EmergencyContacts: domain.EmergencyContactsFromProto(req.GetEmergencyContacts()),
		Photos:            domain.PhotosFromProto(req.GetPhotos()),
	}
	if req.GetLocation() != nil {
		out.Location = domain.NewGeoJSONPoint(req.GetLocation().GetLng(), req.GetLocation().GetLat())
	}
	if req.GetSignalCoverage() != nil {
		sc := domain.SignalCoverageFromProto(req.GetSignalCoverage())
		out.SignalCoverage = &sc
	}
	return out
}

func trimLocalized(l domain.LocalizedText) domain.LocalizedText {
	return domain.LocalizedText{
		EN: strings.TrimSpace(l.EN),
		KM: strings.TrimSpace(l.KM),
	}
}

func validPhotoURL(url string) bool {
	return strings.HasPrefix(url, "/media/") ||
		strings.HasPrefix(url, "https://") ||
		strings.HasPrefix(url, "http://")
}

// normalize validates and canonicalizes a record in place.
func normalize(uc *UserCheckpoint) error {
	if uc == nil {
		return invalid("checkpoint is required")
	}
	uc.ClientID = strings.TrimSpace(uc.ClientID)
	if uc.ClientID == "" {
		return invalid("client_id is required")
	}
	if len(uc.ClientID) > MaxClientIDLen {
		return invalid("client_id is too long")
	}
	if !strings.HasPrefix(uc.ClientID, "uc_") || !clientIDRegex.MatchString(uc.ClientID) {
		return invalid("client_id must match uc_<id> format")
	}

	uc.Name = trimLocalized(uc.Name)
	if uc.Name.EN == "" && uc.Name.KM == "" {
		return invalid("name is required")
	}
	if utf8.RuneCountInString(uc.Name.EN) > MaxNameENRunes {
		return invalid("name.en is too long (max %d characters)", MaxNameENRunes)
	}
	if utf8.RuneCountInString(uc.Name.KM) > MaxNameKMRunes {
		return invalid("name.km is too long (max %d characters)", MaxNameKMRunes)
	}

	uc.Notes = trimLocalized(uc.Notes)
	if utf8.RuneCountInString(uc.Notes.EN) > MaxNotesRunes ||
		utf8.RuneCountInString(uc.Notes.KM) > MaxNotesRunes {
		return invalid("notes is too long (max %d characters)", MaxNotesRunes)
	}

	uc.SafetySummary = trimLocalized(uc.SafetySummary)
	if utf8.RuneCountInString(uc.SafetySummary.EN) > MaxSummaryRunes ||
		utf8.RuneCountInString(uc.SafetySummary.KM) > MaxSummaryRunes {
		return invalid("safety_summary is too long (max %d characters)", MaxSummaryRunes)
	}

	if uc.Province == "" || uc.Province == "UNSPECIFIED" ||
		domain.ProvinceToProto(uc.Province) == denglerv1.Province_PROVINCE_UNSPECIFIED {
		return invalid("province is required")
	}
	if uc.Category == "" || uc.Category == "UNSPECIFIED" ||
		domain.CategoryToProto(uc.Category) == denglerv1.CheckpointCategory_CHECKPOINT_CATEGORY_UNSPECIFIED {
		return invalid("category is required")
	}

	if uc.SafetyLevel == "" || uc.SafetyLevel == "UNSPECIFIED" {
		uc.SafetyLevel = "CAUTION"
	}
	if domain.SafetyLevelToProto(uc.SafetyLevel) == denglerv1.SafetyLevel_SAFETY_LEVEL_UNSPECIFIED {
		return invalid("invalid safety_level")
	}

	lng, lat := uc.Location.Lng(), uc.Location.Lat()
	if err := domain.ValidateCoords(lng, lat); err != nil {
		return invalid("%v", err)
	}
	if lng < cambodiaMinLng || lng > cambodiaMaxLng || lat < cambodiaMinLat || lat > cambodiaMaxLat {
		return invalid("location must be inside Cambodia")
	}

	uc.AccessTypes = domain.AccessTypesFromProto(domain.AccessTypesToProto(uc.AccessTypes))
	uc.Facilities = domain.FacilitiesFromProto(domain.FacilitiesToProto(uc.Facilities))

	if len(uc.EmergencyContacts) > MaxEmergencyContact {
		return invalid("too many emergency contacts (max %d)", MaxEmergencyContact)
	}
	contacts := make([]domain.EmergencyContact, 0, len(uc.EmergencyContacts))
	for _, c := range uc.EmergencyContacts {
		c.Phone = strings.TrimSpace(c.Phone)
		c.Label = trimLocalized(c.Label)
		if c.Phone == "" {
			continue
		}
		if utf8.RuneCountInString(c.Phone) > MaxPhoneLen {
			return invalid("emergency contact phone is too long")
		}
		if c.Type == "" || c.Type == "UNSPECIFIED" {
			c.Type = "LOCAL_AUTHORITY"
		}
		contacts = append(contacts, c)
	}
	uc.EmergencyContacts = contacts

	if len(uc.Photos) > MaxPhotos {
		return invalid("too many photos (max %d)", MaxPhotos)
	}
	photos := make([]domain.Photo, 0, len(uc.Photos))
	for _, p := range uc.Photos {
		p.URL = strings.TrimSpace(p.URL)
		if p.URL == "" {
			continue
		}
		if len(p.URL) > MaxPhotoURLLen || !validPhotoURL(p.URL) {
			return invalid("photo url must be an uploaded /media/ path or http(s) URL")
		}
		p.Caption = trimLocalized(p.Caption)
		photos = append(photos, p)
	}
	uc.Photos = photos

	if uc.SignalCoverage != nil {
		sc := domain.SignalCoverageFromProto(uc.SignalCoverage.ToProto())
		uc.SignalCoverage = &sc
	}
	return nil
}

func cloneUserCheckpoint(in *UserCheckpoint) *UserCheckpoint {
	if in == nil {
		return nil
	}
	cp := *in
	if in.AccessTypes != nil {
		cp.AccessTypes = append([]string(nil), in.AccessTypes...)
	}
	if in.Facilities != nil {
		cp.Facilities = append([]string(nil), in.Facilities...)
	}
	if in.SignalCoverage != nil {
		sc := *in.SignalCoverage
		cp.SignalCoverage = &sc
	}
	if in.EmergencyContacts != nil {
		cp.EmergencyContacts = append([]domain.EmergencyContact(nil), in.EmergencyContacts...)
	}
	if in.Photos != nil {
		cp.Photos = append([]domain.Photo(nil), in.Photos...)
	}
	if in.DeletedAt != nil {
		t := *in.DeletedAt
		cp.DeletedAt = &t
	}
	return &cp
}
