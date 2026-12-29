package submission

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/google/uuid"
)

type Service struct {
	repo        Repository
	cpSvc       *checkpoint.Service
	szSvc       *safetyzone.Service
	rateLimit   *auth.SlidingWindowLimiter
	autoApprove atomic.Bool
	now         func() time.Time
}

func NewService(repo Repository, cpSvc *checkpoint.Service, szSvc *safetyzone.Service) *Service {
	return &Service{
		repo:      repo,
		cpSvc:     cpSvc,
		szSvc:     szSvc,
		rateLimit: auth.NewSlidingWindowLimiter(60, time.Hour),
		now:       func() time.Time { return time.Now().UTC() },
	}
}

func (s *Service) SetAutoApprove(enabled bool) {
	s.autoApprove.Store(enabled)
}

func (s *Service) IsAutoApprove() bool {
	return s.autoApprove.Load()
}

type CreateInput struct {
	Type      string
	TargetID  string
	Province  string
	Payload   Payload
	Submitter SubmitterInfo
	ClientKey string
	ActorRole string
}

func (s *Service) Create(ctx context.Context, in CreateInput) (*Submission, error) {
	if !s.rateLimit.Allow(in.ClientKey) {
		return nil, ErrRateLimited
	}
	if in.Type != TypeNewCheckpoint && in.Type != TypeUpdateCheckpoint && in.Type != TypeNewSafetyZone {
		return nil, fmt.Errorf("invalid submission type: %s", in.Type)
	}
	if in.Province == "" || in.Province == "UNSPECIFIED" {
		return nil, fmt.Errorf("province is required")
	}

	switch in.Type {
	case TypeNewCheckpoint:
		if strings.TrimSpace(in.Payload.Name.EN) == "" {
			return nil, fmt.Errorf("payload.name.en is required for NEW_CHECKPOINT")
		}
		if in.Payload.Location == nil {
			return nil, fmt.Errorf("payload.location is required for NEW_CHECKPOINT")
		}
		if err := domain.ValidateCoords(in.Payload.Location.Lng(), in.Payload.Location.Lat()); err != nil {
			return nil, err
		}
	case TypeUpdateCheckpoint:
		if strings.TrimSpace(in.TargetID) == "" {
			return nil, fmt.Errorf("target_id is required for UPDATE_CHECKPOINT")
		}
		allowUnpublished := in.ActorRole == auth.RoleAdmin || in.ActorRole == auth.RoleApprover
		if _, err := s.cpSvc.GetByID(ctx, in.TargetID, allowUnpublished); err != nil {
			return nil, fmt.Errorf("target checkpoint not found")
		}
	case TypeNewSafetyZone:
		if strings.TrimSpace(in.Payload.Name.EN) == "" {
			return nil, fmt.Errorf("payload.name.en is required for NEW_SAFETY_ZONE")
		}
		if in.Payload.Location == nil {
			return nil, fmt.Errorf("payload.location (center) is required for NEW_SAFETY_ZONE")
		}
		if err := domain.ValidateCoords(in.Payload.Location.Lng(), in.Payload.Location.Lat()); err != nil {
			return nil, err
		}
		if in.Payload.RadiusM < safetyzone.MinRadiusMeters || in.Payload.RadiusM > safetyzone.MaxRadiusMeters {
			return nil, fmt.Errorf("payload.radius_m must be between %.0f and %.0f meters", safetyzone.MinRadiusMeters, safetyzone.MaxRadiusMeters)
		}
	}

	now := s.now()
	sub := &Submission{
		ID:        uuid.NewString(),
		Type:      in.Type,
		Status:    StatusPending,
		TargetID:  strings.TrimSpace(in.TargetID),
		Province:  in.Province,
		Payload:   in.Payload,
		Submitter: in.Submitter,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.repo.Create(ctx, sub); err != nil {
		return nil, err
	}
	isStaff := in.ActorRole == auth.RoleAdmin || in.ActorRole == auth.RoleApprover
	if s.IsAutoApprove() && (isStaff || sub.Type == TypeNewCheckpoint) {
		if approved, appErr := s.Approve(ctx, sub.ID, "system:auto-approve", nil, "Auto-approved on submission", "COMMUNITY_REPORTED"); appErr == nil && approved != nil {
			return approved, nil
		}
	}
	return sub, nil
}

func (s *Service) GetByID(ctx context.Context, id string) (*Submission, error) {
	return s.repo.GetByID(ctx, id)
}

func parseSubmissionCursor(token string) (*time.Time, string, bool) {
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

func (s *Service) List(ctx context.Context, filter ListFilter, pageToken string) ([]*Submission, string, int64, error) {
	if filter.PageSize <= 0 {
		filter.PageSize = 100
	}
	if filter.PageSize > 1000 {
		filter.PageSize = 1000
	}
	pageSize := filter.PageSize
	if pageToken != "" {
		if curTime, curID, ok := parseSubmissionCursor(pageToken); ok {
			filter.CursorCreatedAt = curTime
			filter.CursorID = curID
		} else if offset, err := strconv.Atoi(pageToken); err == nil && offset >= 0 {
			filter.Offset = offset
		}
	}
	// Request one extra row so we know if another page exists in O(1) without Skip().
	filter.PageSize = pageSize + 1
	items, pendingCount, _, err := s.repo.List(ctx, filter)
	if err != nil {
		return nil, "", 0, err
	}
	var nextToken string
	if len(items) > pageSize {
		items = items[:pageSize]
		last := items[len(items)-1]
		nextToken = fmt.Sprintf("cur:%d:%s", last.CreatedAt.UTC().UnixNano(), last.ID)
	}
	return items, nextToken, pendingCount, nil
}

func (s *Service) Approve(ctx context.Context, id, approverID string, override *Payload, reviewNote, trustLevel string) (*Submission, error) {
	sub, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if sub.Status != StatusPending {
		return nil, ErrAlreadyProcessed
	}

	effective := mergePayload(sub.Payload, override)
	if trustLevel == "" || trustLevel == "UNSPECIFIED" {
		trustLevel = "COMMUNITY_REPORTED"
	}
	now := s.now()

	// Atomically claim PENDING -> APPROVED first so concurrent approvers cannot duplicate live entities.
	claimed, err := s.repo.TransitionFromPending(ctx, id, StatusApproved, approverID, strings.TrimSpace(reviewNote), "", now)
	if err != nil {
		return nil, err
	}

	var resultingID string
	switch sub.Type {
	case TypeNewCheckpoint:
		cat := effective.Category
		if cat == "" || cat == "UNSPECIFIED" {
			cat = "ATTRACTION"
		}
		level := effective.SafetyLevel
		if level == "" || level == "UNSPECIFIED" {
			level = "CAUTION"
		}
		if effective.Location == nil {
			_ = s.repo.RevertToPending(ctx, id)
			return nil, fmt.Errorf("location is required to publish checkpoint")
		}
		sig := domain.SignalCoverage{Smart: "NONE", Cellcard: "NONE", Metfone: "NONE"}
		if effective.SignalCoverage != nil {
			sig = *effective.SignalCoverage
		}
		cp, createErr := s.cpSvc.Create(ctx, checkpoint.CreateInput{
			Name:              effective.Name,
			Notes:             effective.Notes,
			Province:          sub.Province,
			Category:          cat,
			Location:          *effective.Location,
			SafetyLevel:       level,
			SafetySummary:     effective.SafetySummary,
			AccessTypes:       effective.AccessTypes,
			Facilities:        effective.Facilities,
			SignalCoverage:    sig,
			EmergencyContacts: effective.EmergencyContacts,
			Photos:            effective.Photos,
			IsPublished:       true,
			VerifiedBy:        approverID,
			TrustLevel:        trustLevel,
		})
		if createErr != nil {
			_ = s.repo.RevertToPending(ctx, id)
			return nil, fmt.Errorf("publish checkpoint from submission: %w", createErr)
		}
		resultingID = cp.ID

	case TypeUpdateCheckpoint:
		var summaryPtr *domain.LocalizedText
		if effective.SafetySummary.EN != "" || effective.SafetySummary.KM != "" {
			tmp := effective.SafetySummary
			summaryPtr = &tmp
		}
		cp, verifyErr := s.cpSvc.Verify(ctx, sub.TargetID, approverID, effective.SafetyLevel, summaryPtr)
		if verifyErr != nil {
			_ = s.repo.RevertToPending(ctx, id)
			return nil, fmt.Errorf("apply checkpoint safety update: %w", verifyErr)
		}
		var patch checkpoint.Checkpoint
		var paths []string
		if strings.TrimSpace(effective.Name.EN) != "" {
			patch.Name = effective.Name
			paths = append(paths, "name")
		}
		patch.Notes = effective.Notes
		paths = append(paths, "notes")
		if sub.Province != "" && sub.Province != "UNSPECIFIED" {
			patch.Province = sub.Province
			paths = append(paths, "province")
		}
		if effective.Category != "" && effective.Category != "UNSPECIFIED" {
			patch.Category = effective.Category
			paths = append(paths, "category")
		}
		if effective.Location != nil {
			patch.Location = *effective.Location
			paths = append(paths, "location")
		}
		if len(effective.AccessTypes) > 0 {
			patch.AccessTypes = effective.AccessTypes
			paths = append(paths, "access_types")
		}
		if len(effective.Facilities) > 0 {
			patch.Facilities = effective.Facilities
			paths = append(paths, "facilities")
		}
		if effective.SignalCoverage != nil {
			patch.SignalCoverage = *effective.SignalCoverage
			paths = append(paths, "signal_coverage")
		}
		if len(effective.Photos) > 0 {
			patch.Photos = effective.Photos
			paths = append(paths, "photos")
		}
		if len(effective.EmergencyContacts) > 0 {
			patch.EmergencyContacts = effective.EmergencyContacts
			paths = append(paths, "emergency_contacts")
		}
		if len(paths) > 0 {
			if patched, patchErr := s.cpSvc.ApplyPatch(ctx, sub.TargetID, &patch, paths); patchErr == nil {
				cp = patched
			}
		}
		resultingID = cp.ID

	case TypeNewSafetyZone:
		level := effective.SafetyLevel
		if level == "" || level == "UNSPECIFIED" {
			level = "CAUTION"
		}
		if effective.Location == nil {
			_ = s.repo.RevertToPending(ctx, id)
			return nil, fmt.Errorf("center location is required to publish safety zone")
		}
		radius := effective.RadiusM
		if radius < safetyzone.MinRadiusMeters {
			radius = 500
		}
		validUntil := now.Add(30 * 24 * time.Hour)
		sz, createErr := s.szSvc.Create(ctx, safetyzone.CreateInput{
			Name:       effective.Name,
			Province:   sub.Province,
			Level:      level,
			Reason:     effective.SafetySummary,
			Center:     *effective.Location,
			RadiusM:    radius,
			ValidUntil: &validUntil,
			IsActive:   true,
			VerifiedBy: approverID,
		})
		if createErr != nil {
			_ = s.repo.RevertToPending(ctx, id)
			return nil, fmt.Errorf("publish safety zone from submission: %w", createErr)
		}
		resultingID = sz.ID
	}

	if err := s.repo.SetResultingEntityID(ctx, id, resultingID); err != nil {
		return nil, fmt.Errorf("persist resulting_entity_id: %w", err)
	}
	claimed.ResultingEntityID = resultingID
	return claimed, nil
}

func (s *Service) Reject(ctx context.Context, id, approverID, reviewNote string) (*Submission, error) {
	note := strings.TrimSpace(reviewNote)
	if note == "" {
		return nil, fmt.Errorf("review_note is required when rejecting a submission")
	}
	return s.repo.TransitionFromPending(ctx, id, StatusRejected, approverID, note, "", s.now())
}

func mergePayload(base Payload, override *Payload) Payload {
	if override == nil {
		return base
	}
	out := base
	if override.Name.EN != "" {
		out.Name.EN = override.Name.EN
	}
	if override.Name.KM != "" {
		out.Name.KM = override.Name.KM
	}
	if override.Notes.EN != "" {
		out.Notes.EN = override.Notes.EN
	}
	if override.Notes.KM != "" {
		out.Notes.KM = override.Notes.KM
	}
	if override.Category != "" && override.Category != "UNSPECIFIED" {
		out.Category = override.Category
	}
	if override.Location != nil {
		out.Location = override.Location
	}
	if override.RadiusM > 0 {
		out.RadiusM = override.RadiusM
	}
	if override.SafetyLevel != "" && override.SafetyLevel != "UNSPECIFIED" {
		out.SafetyLevel = override.SafetyLevel
	}
	if override.SafetySummary.EN != "" {
		out.SafetySummary.EN = override.SafetySummary.EN
	}
	if override.SafetySummary.KM != "" {
		out.SafetySummary.KM = override.SafetySummary.KM
	}
	if len(override.AccessTypes) > 0 {
		out.AccessTypes = override.AccessTypes
	}
	if len(override.Facilities) > 0 {
		out.Facilities = override.Facilities
	}
	if override.SignalCoverage != nil {
		out.SignalCoverage = override.SignalCoverage
	}
	return out
}
