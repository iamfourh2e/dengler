package checkpoint

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/domain"
	"github.com/google/uuid"
)

var (
	ErrConfirmRateLimited = errors.New("confirmation rate limit exceeded (max 10 per hour)")
	ErrAlreadyConfirmed   = errors.New("you have already confirmed this checkpoint")
)

type Service struct {
	repo           Repository
	confirmLimiter *auth.SlidingWindowLimiter
	now            func() time.Time
}

func NewService(repo Repository) *Service {
	return &Service{
		repo:           repo,
		confirmLimiter: auth.NewSlidingWindowLimiter(10, time.Hour),
		now:            func() time.Time { return time.Now().UTC() },
	}
}

type CreateInput struct {
	Name              domain.LocalizedText
	Notes             domain.LocalizedText
	Province          string
	Category          string
	Location          domain.GeoJSONPoint
	SafetyLevel       string
	SafetySummary     domain.LocalizedText
	AccessTypes       []string
	Facilities        []string
	EntryFee          *domain.EntryFee
	SignalCoverage    domain.SignalCoverage
	EmergencyContacts []domain.EmergencyContact
	Photos            []domain.Photo
	IsPublished       bool
	VerifiedBy        string
	TrustLevel        string
}

func (s *Service) Create(ctx context.Context, in CreateInput) (*Checkpoint, error) {
	if strings.TrimSpace(in.Name.EN) == "" {
		return nil, fmt.Errorf("name.en is required")
	}
	if in.Province == "" || in.Province == "UNSPECIFIED" {
		return nil, fmt.Errorf("province is required")
	}
	if in.Category == "" || in.Category == "UNSPECIFIED" {
		return nil, fmt.Errorf("category is required")
	}
	if err := domain.ValidateCoords(in.Location.Lng(), in.Location.Lat()); err != nil {
		return nil, err
	}
	if in.SafetyLevel == "" || in.SafetyLevel == "UNSPECIFIED" {
		in.SafetyLevel = "CAUTION"
	}
	if in.TrustLevel == "" || in.TrustLevel == "UNSPECIFIED" {
		in.TrustLevel = "VERIFIED"
	}

	now := s.now()
	slug := s.uniqueSlug(ctx, in.Name.EN, in.Province)
	cp := &Checkpoint{
		ID:       uuid.NewString(),
		Slug:     slug,
		Name:     in.Name,
		Notes:    in.Notes,
		Province: in.Province,
		Category: in.Category,
		Location: in.Location,
		Safety: Safety{
			Status:         in.SafetyLevel,
			Summary:        in.SafetySummary,
			LastVerifiedAt: &now,
			VerifiedBy:     in.VerifiedBy,
			TrustLevel:     in.TrustLevel,
			ConfirmCount:   0,
		},
		AccessTypes:       in.AccessTypes,
		Facilities:        in.Facilities,
		EntryFee:          in.EntryFee,
		SignalCoverage:    in.SignalCoverage,
		EmergencyContacts: in.EmergencyContacts,
		Photos:            in.Photos,
		IsPublished:       in.IsPublished,
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	if err := s.repo.Create(ctx, cp); err != nil {
		return nil, err
	}
	return cp, nil
}

func (s *Service) GetByID(ctx context.Context, id string, allowUnpublished bool) (*Checkpoint, error) {
	cp, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if !allowUnpublished && !cp.IsPublished {
		return nil, ErrNotFound
	}
	return cp, nil
}

func (s *Service) GetBySlug(ctx context.Context, slug string, allowUnpublished bool) (*Checkpoint, error) {
	cp, err := s.repo.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	if !allowUnpublished && !cp.IsPublished {
		return nil, ErrNotFound
	}
	return cp, nil
}

func parseCheckpointCursor(token string) (*time.Time, string, bool) {
	if !strings.HasPrefix(token, "cur:") {
		return nil, "", false
	}
	rest := strings.TrimPrefix(token, "cur:")
	parts := strings.SplitN(rest, ":", 2)
	if len(parts) != 2 || parts[1] == "" {
		return nil, "", false
	}
	ns, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return nil, "", false
	}
	t := time.Unix(0, ns).UTC()
	return &t, parts[1], true
}

func (s *Service) List(ctx context.Context, filter ListFilter, pageToken string) ([]*Checkpoint, string, int64, error) {
	if filter.PageSize <= 0 {
		filter.PageSize = 100
	}
	if filter.PageSize > 1000 {
		filter.PageSize = 1000
	}
	pageSize := filter.PageSize
	if pageToken != "" {
		if curTime, curID, ok := parseCheckpointCursor(pageToken); ok {
			filter.CursorUpdatedAt = curTime
			filter.CursorID = curID
		} else if offset, err := strconv.Atoi(pageToken); err == nil && offset >= 0 {
			filter.Offset = offset
		}
	}

	filter.PageSize = pageSize + 1
	items, total, err := s.repo.List(ctx, filter)
	if err != nil {
		return nil, "", 0, err
	}

	var nextToken string
	if len(items) > pageSize {
		items = items[:pageSize]
		last := items[len(items)-1]
		nextToken = fmt.Sprintf("cur:%d:%s", last.UpdatedAt.UTC().UnixNano(), last.ID)
	}
	return items, nextToken, total, nil
}

// ListAllPublished returns every published checkpoint for the offline map bundle.
func (s *Service) ListAllPublished(ctx context.Context, province string) ([]*Checkpoint, error) {
	items, _, err := s.repo.List(ctx, ListFilter{
		Province:           province,
		IncludeUnpublished: false,
		PageSize:           0,
	})
	return items, err
}

// ApplyPatch updates only the fields specified in paths (FieldMask).
func (s *Service) ApplyPatch(ctx context.Context, id string, patch *Checkpoint, paths []string) (*Checkpoint, error) {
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
		case "notes":
			existing.Notes = patch.Notes
		case "province":
			if patch.Province == "" || patch.Province == "UNSPECIFIED" {
				return nil, fmt.Errorf("province cannot be unspecified")
			}
			existing.Province = patch.Province
		case "category":
			if patch.Category == "" || patch.Category == "UNSPECIFIED" {
				return nil, fmt.Errorf("category cannot be unspecified")
			}
			existing.Category = patch.Category
		case "location":
			if err := domain.ValidateCoords(patch.Location.Lng(), patch.Location.Lat()); err != nil {
				return nil, err
			}
			existing.Location = patch.Location
		case "safety.status":
			if patch.Safety.Status == "" || patch.Safety.Status == "UNSPECIFIED" {
				return nil, fmt.Errorf("safety.status cannot be unspecified")
			}
			existing.Safety.Status = patch.Safety.Status
		case "safety.summary":
			existing.Safety.Summary = patch.Safety.Summary
		case "access_types":
			existing.AccessTypes = patch.AccessTypes
		case "facilities":
			existing.Facilities = patch.Facilities
		case "entry_fee":
			existing.EntryFee = patch.EntryFee
		case "signal_coverage":
			existing.SignalCoverage = patch.SignalCoverage
		case "emergency_contacts":
			existing.EmergencyContacts = patch.EmergencyContacts
		case "photos":
			existing.Photos = patch.Photos
		case "is_published":
			existing.IsPublished = patch.IsPublished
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

func (s *Service) Verify(ctx context.Context, id, verifierID, safetyLevel string, summary *domain.LocalizedText) (*Checkpoint, error) {
	existing, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	now := s.now()
	if safetyLevel != "" && safetyLevel != "UNSPECIFIED" {
		existing.Safety.Status = safetyLevel
	}
	if summary != nil && (summary.EN != "" || summary.KM != "") {
		existing.Safety.Summary = *summary
	}
	existing.Safety.LastVerifiedAt = &now
	existing.Safety.VerifiedBy = verifierID
	existing.Safety.TrustLevel = "VERIFIED"
	existing.UpdatedAt = now

	if err := s.repo.Update(ctx, existing); err != nil {
		return nil, err
	}
	return existing, nil
}

// Confirm lets a signed-in user (1 vote per user per checkpoint) confirm that conditions are accurate.
func (s *Service) Confirm(ctx context.Context, id, userID string) (*Checkpoint, error) {
	if !s.confirmLimiter.Allow(userID) {
		return nil, ErrConfirmRateLimited
	}
	existing, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if !existing.IsPublished {
		return nil, ErrNotFound
	}
	for _, uid := range existing.Safety.ConfirmedByUserIDs {
		if uid == userID {
			return nil, ErrAlreadyConfirmed
		}
	}

	now := s.now()
	existing.Safety.ConfirmedByUserIDs = append(existing.Safety.ConfirmedByUserIDs, userID)
	existing.Safety.ConfirmCount = int32(len(existing.Safety.ConfirmedByUserIDs))
	existing.Safety.LastVerifiedAt = &now
	if existing.Safety.ConfirmCount >= 3 {
		existing.Safety.TrustLevel = "VERIFIED"
	}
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

func (s *Service) uniqueSlug(ctx context.Context, nameEN, province string) string {
	base := domain.Slugify(nameEN, province)
	candidate := base
	for i := 2; i <= 50; i++ {
		_, err := s.repo.GetBySlug(ctx, candidate)
		if errors.Is(err, ErrNotFound) {
			return candidate
		}
		candidate = fmt.Sprintf("%s-%d", base, i)
	}
	return fmt.Sprintf("%s-%s", base, uuid.NewString()[:8])
}
