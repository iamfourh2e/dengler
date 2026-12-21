package usercheckpoint

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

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

func parseCursor(token string) (*time.Time, string, bool) {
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

func (s *Service) List(
	ctx context.Context,
	userID string,
	updatedSince *time.Time,
	pageSize int,
	pageToken string,
) ([]*UserCheckpoint, string, int64, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, "", 0, invalid("user is required")
	}
	if pageSize <= 0 {
		pageSize = 100
	}
	if pageSize > MaxPerUser {
		pageSize = MaxPerUser
	}
	filter := ListFilter{UpdatedSince: updatedSince, PageSize: pageSize + 1}
	if pageToken != "" {
		if curTime, curID, ok := parseCursor(pageToken); ok {
			filter.CursorUpdatedAt = curTime
			filter.CursorID = curID
		} else if offset, err := strconv.Atoi(pageToken); err == nil && offset >= 0 {
			filter.Offset = offset
		}
	}

	items, total, err := s.repo.List(ctx, userID, filter)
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

func (s *Service) checkQuota(ctx context.Context, userID string) error {
	count, err := s.repo.CountActive(ctx, userID)
	if err != nil {
		return err
	}
	if count >= MaxPerUser {
		return ErrQuotaExceeded
	}
	return nil
}

// Upsert creates or updates a user's checkpoint keyed by (user_id, client_id).
// A stale incoming updated_at (older than the stored record) is ignored (last-write-wins).
func (s *Service) Upsert(ctx context.Context, userID string, in *UserCheckpoint) (*UserCheckpoint, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, invalid("user is required")
	}
	if err := normalize(in); err != nil {
		return nil, err
	}

	now := s.now()
	existing, err := s.repo.GetByClientID(ctx, userID, in.ClientID)
	if err != nil {
		if !errors.Is(err, ErrNotFound) {
			return nil, err
		}
		existing = nil
	}
	if existing != nil && !in.UpdatedAt.IsZero() && in.UpdatedAt.Before(existing.UpdatedAt) {
		return existing, nil
	}

	if existing != nil {
		if existing.DeletedAt != nil {
			if err := s.checkQuota(ctx, userID); err != nil {
				return nil, err
			}
		}
		in.ID = existing.ID
		in.CreatedAt = existing.CreatedAt
	} else {
		if err := s.checkQuota(ctx, userID); err != nil {
			return nil, err
		}
		in.ID = uuid.NewString()
		in.CreatedAt = now
	}

	in.UserID = userID
	in.UpdatedAt = now
	in.DeletedAt = nil
	if err := s.repo.Upsert(ctx, in); err != nil {
		return nil, err
	}
	return in, nil
}

// Delete soft-deletes a user's checkpoint. Returns deleted=false when it does not exist.
func (s *Service) Delete(ctx context.Context, userID, clientID string) (*UserCheckpoint, bool, error) {
	clientID = strings.TrimSpace(clientID)
	if clientID == "" {
		return nil, false, invalid("client_id is required")
	}
	if strings.TrimSpace(userID) == "" {
		return nil, false, invalid("user is required")
	}
	existing, err := s.repo.GetByClientID(ctx, userID, clientID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, false, nil
		}
		return nil, false, err
	}
	if existing.DeletedAt != nil {
		return existing, true, nil
	}
	now := s.now()
	existing.DeletedAt = &now
	existing.UpdatedAt = now
	if err := s.repo.Upsert(ctx, existing); err != nil {
		return nil, false, err
	}
	return existing, true, nil
}

type SyncInput struct {
	Changed          []*UserCheckpoint
	DeletedClientIDs []string
}

type SyncResult struct {
	Checkpoints      []*UserCheckpoint
	DeletedClientIDs []string
	SyncedAt         time.Time
}

// Sync applies a client's changed records and deletions, then returns every
// canonical record (active + recent tombstones) for the account.
func (s *Service) Sync(ctx context.Context, userID string, in SyncInput) (*SyncResult, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, invalid("user is required")
	}
	now := s.now()

	if err := s.repo.PurgeTombstonesBefore(ctx, userID, now.Add(-TombstoneRetention)); err != nil {
		return nil, err
	}

	// Validate the entire batch before mutating anything.
	seenChanged := make(map[string]struct{}, len(in.Changed))
	changed := make([]*UserCheckpoint, 0, len(in.Changed))
	for _, rec := range in.Changed {
		if rec == nil {
			continue
		}
		if err := normalize(rec); err != nil {
			return nil, err
		}
		if _, dup := seenChanged[rec.ClientID]; dup {
			return nil, invalid("duplicate client_id %q in changed", rec.ClientID)
		}
		seenChanged[rec.ClientID] = struct{}{}
		changed = append(changed, rec)
	}

	deletedIDs := make([]string, 0, len(in.DeletedClientIDs))
	seenDeleted := make(map[string]struct{}, len(in.DeletedClientIDs))
	for _, id := range in.DeletedClientIDs {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		if _, dup := seenDeleted[id]; dup {
			continue
		}
		seenDeleted[id] = struct{}{}
		deletedIDs = append(deletedIDs, id)
	}

	existingList, err := s.repo.ListAll(ctx, userID)
	if err != nil {
		return nil, err
	}
	existingByID := make(map[string]*UserCheckpoint, len(existingList))
	projectedActive := make(map[string]struct{}, len(existingList))
	for _, rec := range existingList {
		existingByID[rec.ClientID] = rec
		if rec.DeletedAt == nil {
			projectedActive[rec.ClientID] = struct{}{}
		}
	}

	// Simulate deletes then upserts to enforce the quota before applying writes.
	for _, id := range deletedIDs {
		delete(projectedActive, id)
	}
	for _, rec := range changed {
		ex := existingByID[rec.ClientID]
		if ex != nil && !rec.UpdatedAt.IsZero() && rec.UpdatedAt.Before(ex.UpdatedAt) {
			continue
		}
		projectedActive[rec.ClientID] = struct{}{}
	}
	if len(projectedActive) > MaxPerUser {
		return nil, ErrQuotaExceeded
	}

	// Apply deletions first (tombstones), then upserts.
	for _, id := range deletedIDs {
		ex, ok := existingByID[id]
		if !ok || ex.DeletedAt != nil {
			continue
		}
		deletedAt := now
		ex.DeletedAt = &deletedAt
		ex.UpdatedAt = now
		if err := s.repo.Upsert(ctx, ex); err != nil {
			return nil, err
		}
	}
	for _, rec := range changed {
		ex := existingByID[rec.ClientID]
		if ex != nil && !rec.UpdatedAt.IsZero() && rec.UpdatedAt.Before(ex.UpdatedAt) {
			continue
		}
		if ex != nil {
			rec.ID = ex.ID
			rec.CreatedAt = ex.CreatedAt
		} else {
			rec.ID = uuid.NewString()
			rec.CreatedAt = now
		}
		rec.UserID = userID
		rec.UpdatedAt = now
		rec.DeletedAt = nil
		if err := s.repo.Upsert(ctx, rec); err != nil {
			return nil, err
		}
		existingByID[rec.ClientID] = rec
	}

	all, err := s.repo.ListAll(ctx, userID)
	if err != nil {
		return nil, err
	}
	checkpoints := make([]*UserCheckpoint, 0, len(all))
	deletedClientIDs := make([]string, 0, len(deletedIDs))
	acknowledged := make(map[string]struct{}, len(all))
	for _, rec := range all {
		checkpoints = append(checkpoints, rec)
		if rec.DeletedAt != nil {
			deletedClientIDs = append(deletedClientIDs, rec.ClientID)
			acknowledged[rec.ClientID] = struct{}{}
		}
	}
	// Acknowledge deletes of records that never existed server-side.
	for _, id := range deletedIDs {
		if _, ok := acknowledged[id]; ok {
			continue
		}
		if _, recreated := seenChanged[id]; recreated {
			continue
		}
		acknowledged[id] = struct{}{}
		deletedClientIDs = append(deletedClientIDs, id)
	}

	return &SyncResult{
		Checkpoints:      checkpoints,
		DeletedClientIDs: deletedClientIDs,
		SyncedAt:         now,
	}, nil
}
