package usercheckpoint

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/dengler/backend/internal/domain"
)

func testInput(clientID string) *UserCheckpoint {
	return &UserCheckpoint{
		ClientID:    clientID,
		Name:        domain.LocalizedText{EN: "My Spot"},
		Province:    "KAMPOT",
		Category:    "ATTRACTION",
		Location:    domain.NewGeoJSONPoint(104.05, 10.65),
		SafetyLevel: "CAUTION",
	}
}

func findCheckpoint(items []*UserCheckpoint, clientID string) *UserCheckpoint {
	for _, item := range items {
		if item.ClientID == clientID {
			return item
		}
	}
	return nil
}

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

func TestUpsertIdempotentByClientID(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return clock }

	first, err := svc.Upsert(ctx, "user-1", testInput("uc_one"))
	if err != nil {
		t.Fatalf("first upsert: %v", err)
	}
	if first.ID == "" {
		t.Fatalf("expected server id")
	}
	if !first.CreatedAt.Equal(clock) || !first.UpdatedAt.Equal(clock) {
		t.Fatalf("unexpected timestamps: created=%v updated=%v", first.CreatedAt, first.UpdatedAt)
	}

	clock = clock.Add(time.Minute)
	upd := testInput("uc_one")
	upd.Name = domain.LocalizedText{EN: "Renamed Spot"}
	second, err := svc.Upsert(ctx, "user-1", upd)
	if err != nil {
		t.Fatalf("second upsert: %v", err)
	}
	if second.ID != first.ID {
		t.Fatalf("expected same server id, got %q then %q", first.ID, second.ID)
	}
	if !second.CreatedAt.Equal(first.CreatedAt) {
		t.Fatalf("created_at changed: %v -> %v", first.CreatedAt, second.CreatedAt)
	}
	if !second.UpdatedAt.Equal(clock) || !second.UpdatedAt.After(first.UpdatedAt) {
		t.Fatalf("updated_at not advanced: %v", second.UpdatedAt)
	}
	if second.Name.EN != "Renamed Spot" {
		t.Fatalf("expected renamed spot, got %q", second.Name.EN)
	}

	items, next, total, err := svc.List(ctx, "user-1", nil, 0, "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if total != 1 || len(items) != 1 || next != "" {
		t.Fatalf("expected single record, got total=%d len=%d next=%q", total, len(items), next)
	}
}

func TestUpsertDefaultsAndNormalization(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())

	in := testInput("uc_norm")
	in.SafetyLevel = ""
	in.Name = domain.LocalizedText{EN: "  Trimmed Name  ", KM: "  ទីតាំង  "}
	in.AccessTypes = []string{"CAR", "BOGUS"}
	in.Facilities = []string{"PARKING"}
	in.Photos = []domain.Photo{{URL: " /media/public/a.jpg "}, {URL: "  "}}
	in.EmergencyContacts = []domain.EmergencyContact{
		{Label: domain.LocalizedText{EN: " Police "}, Phone: " 117 ", Type: "POLICE_TOURIST"},
		{Label: domain.LocalizedText{EN: "Empty"}, Phone: "   "},
	}

	got, err := svc.Upsert(ctx, "user-1", in)
	if err != nil {
		t.Fatalf("upsert: %v", err)
	}
	if got.SafetyLevel != "CAUTION" {
		t.Fatalf("expected default CAUTION, got %q", got.SafetyLevel)
	}
	if got.Name.EN != "Trimmed Name" || got.Name.KM != "ទីតាំង" {
		t.Fatalf("names not trimmed: %+v", got.Name)
	}
	if len(got.AccessTypes) != 1 || got.AccessTypes[0] != "CAR" {
		t.Fatalf("invalid access types not normalized: %v", got.AccessTypes)
	}
	if len(got.Photos) != 1 || got.Photos[0].URL != "/media/public/a.jpg" {
		t.Fatalf("photos not normalized: %+v", got.Photos)
	}
	if len(got.EmergencyContacts) != 1 || got.EmergencyContacts[0].Phone != "117" {
		t.Fatalf("contacts not normalized: %+v", got.EmergencyContacts)
	}
}

func TestUpsertValidation(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*UserCheckpoint)
	}{
		{"missing client id", func(u *UserCheckpoint) { u.ClientID = "" }},
		{"bad client id prefix", func(u *UserCheckpoint) { u.ClientID = "abc_123" }},
		{"bad client id chars", func(u *UserCheckpoint) { u.ClientID = "uc_bad id" }},
		{"missing name", func(u *UserCheckpoint) { u.Name = domain.LocalizedText{} }},
		{"name too long", func(u *UserCheckpoint) { u.Name.EN = strings.Repeat("a", MaxNameENRunes+1) }},
		{"notes too long", func(u *UserCheckpoint) { u.Notes.EN = strings.Repeat("a", MaxNotesRunes+1) }},
		{"summary too long", func(u *UserCheckpoint) { u.SafetySummary.EN = strings.Repeat("a", MaxSummaryRunes+1) }},
		{"unspecified province", func(u *UserCheckpoint) { u.Province = "UNSPECIFIED" }},
		{"unknown province", func(u *UserCheckpoint) { u.Province = "ATLANTIS" }},
		{"unknown category", func(u *UserCheckpoint) { u.Category = "BOGUS" }},
		{"bad safety level", func(u *UserCheckpoint) { u.SafetyLevel = "BOGUS" }},
		{"outside cambodia", func(u *UserCheckpoint) { u.Location = domain.NewGeoJSONPoint(100.5, 13.7) }},
		{"zero coords", func(u *UserCheckpoint) { u.Location = domain.NewGeoJSONPoint(0, 0) }},
		{"too many photos", func(u *UserCheckpoint) {
			u.Photos = []domain.Photo{{URL: "/media/1.jpg"}, {URL: "/media/2.jpg"}, {URL: "/media/3.jpg"}, {URL: "/media/4.jpg"}}
		}},
		{"unsafe photo url", func(u *UserCheckpoint) { u.Photos = []domain.Photo{{URL: "javascript:alert(1)"}} }},
		{"too many contacts", func(u *UserCheckpoint) {
			for i := 0; i < MaxEmergencyContact+1; i++ {
				u.EmergencyContacts = append(u.EmergencyContacts, domain.EmergencyContact{Phone: fmt.Sprintf("010%04d", i)})
			}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc := NewService(NewMemoryRepository())
			in := testInput("uc_valid")
			tc.mutate(in)
			_, err := svc.Upsert(context.Background(), "user-1", in)
			if !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("expected ErrInvalidInput, got %v", err)
			}
		})
	}

	// Khmer-only name is allowed.
	svc := NewService(NewMemoryRepository())
	in := testInput("uc_khmer")
	in.Name = domain.LocalizedText{KM: "ចំណុចខ្ញុំ"}
	if _, err := svc.Upsert(context.Background(), "user-1", in); err != nil {
		t.Fatalf("khmer-only name should be accepted: %v", err)
	}
}

func TestOwnershipIsolation(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())

	a, err := svc.Upsert(ctx, "user-a", testInput("uc_shared"))
	if err != nil {
		t.Fatalf("user-a upsert: %v", err)
	}

	items, _, total, err := svc.List(ctx, "user-b", nil, 0, "")
	if err != nil {
		t.Fatalf("user-b list: %v", err)
	}
	if total != 0 || len(items) != 0 {
		t.Fatalf("user-b should see nothing, got total=%d items=%d", total, len(items))
	}

	_, deleted, err := svc.Delete(ctx, "user-b", "uc_shared")
	if err != nil {
		t.Fatalf("user-b delete: %v", err)
	}
	if deleted {
		t.Fatalf("user-b should not be able to delete user-a's checkpoint")
	}

	nameB := testInput("uc_shared")
	nameB.Name = domain.LocalizedText{EN: "B Spot"}
	b, err := svc.Upsert(ctx, "user-b", nameB)
	if err != nil {
		t.Fatalf("user-b upsert: %v", err)
	}
	if b.ID == a.ID {
		t.Fatalf("users must not share stored documents")
	}

	aItems, _, _, _ := svc.List(ctx, "user-a", nil, 0, "")
	if len(aItems) != 1 || aItems[0].Name.EN != "My Spot" {
		t.Fatalf("user-a record was affected: %+v", aItems)
	}
	bItems, _, _, _ := svc.List(ctx, "user-b", nil, 0, "")
	if len(bItems) != 1 || bItems[0].Name.EN != "B Spot" {
		t.Fatalf("user-b record not stored separately: %+v", bItems)
	}
}

func TestLastWriteWinsStaleUpdateIgnored(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())
	clock := time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return clock }

	rec, err := svc.Upsert(ctx, "user-1", testInput("uc_lww"))
	if err != nil {
		t.Fatalf("upsert: %v", err)
	}
	clock = clock.Add(5 * time.Minute)

	stale := testInput("uc_lww")
	stale.Name = domain.LocalizedText{EN: "Stale Name"}
	stale.UpdatedAt = rec.UpdatedAt.Add(-time.Second)
	got, err := svc.Upsert(ctx, "user-1", stale)
	if err != nil {
		t.Fatalf("stale upsert: %v", err)
	}
	if got.Name.EN != "My Spot" || !got.UpdatedAt.Equal(rec.UpdatedAt) {
		t.Fatalf("stale upsert should be ignored, got %+v", got)
	}

	// Sync with a stale updated_at hint is ignored too and returns the canonical record.
	staleSync := testInput("uc_lww")
	staleSync.Name = domain.LocalizedText{EN: "Stale Sync"}
	staleSync.UpdatedAt = rec.UpdatedAt.Add(-time.Second)
	res, err := svc.Sync(ctx, "user-1", SyncInput{Changed: []*UserCheckpoint{staleSync}})
	if err != nil {
		t.Fatalf("sync stale: %v", err)
	}
	if len(res.Checkpoints) != 1 || res.Checkpoints[0].Name.EN != "My Spot" {
		t.Fatalf("stale sync overwrote record: %+v", res.Checkpoints)
	}

	// A newer updated_at hint is accepted.
	fresh := testInput("uc_lww")
	fresh.Name = domain.LocalizedText{EN: "Fresh Name"}
	fresh.UpdatedAt = rec.UpdatedAt.Add(time.Minute)
	got, err = svc.Upsert(ctx, "user-1", fresh)
	if err != nil {
		t.Fatalf("fresh upsert: %v", err)
	}
	if got.Name.EN != "Fresh Name" {
		t.Fatalf("fresh upsert should update, got %q", got.Name.EN)
	}
}

func TestSoftDeleteAndSyncTombstones(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())

	if _, err := svc.Upsert(ctx, "user-a", testInput("uc_a")); err != nil {
		t.Fatalf("upsert a: %v", err)
	}
	if _, err := svc.Upsert(ctx, "user-a", testInput("uc_b")); err != nil {
		t.Fatalf("upsert b: %v", err)
	}
	if _, err := svc.Upsert(ctx, "user-b", testInput("uc_b")); err != nil {
		t.Fatalf("upsert b for user-b: %v", err)
	}

	tomb, deleted, err := svc.Delete(ctx, "user-a", "uc_a")
	if err != nil || !deleted || tomb.DeletedAt == nil {
		t.Fatalf("expected soft delete, got tomb=%+v deleted=%v err=%v", tomb, deleted, err)
	}
	// Deleting again is idempotent.
	again, deleted, err := svc.Delete(ctx, "user-a", "uc_a")
	if err != nil || !deleted || again.DeletedAt == nil || !again.DeletedAt.Equal(*tomb.DeletedAt) {
		t.Fatalf("idempotent delete changed tombstone: %+v deleted=%v err=%v", again, deleted, err)
	}

	items, _, total, err := svc.List(ctx, "user-a", nil, 0, "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if total != 1 || len(items) != 1 || items[0].ClientID != "uc_b" {
		t.Fatalf("list should exclude soft-deleted, got total=%d items=%+v", total, items)
	}

	res, err := svc.Sync(ctx, "user-a", SyncInput{
		Changed:          []*UserCheckpoint{testInput("uc_c")},
		DeletedClientIDs: []string{"uc_b", "uc_missing"},
	})
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if findCheckpoint(res.Checkpoints, "uc_c") == nil {
		t.Fatalf("expected synced new checkpoint uc_c")
	}
	cb := findCheckpoint(res.Checkpoints, "uc_b")
	if cb == nil || cb.DeletedAt == nil {
		t.Fatalf("expected tombstone for uc_b in sync response, got %+v", cb)
	}
	ca := findCheckpoint(res.Checkpoints, "uc_a")
	if ca == nil || ca.DeletedAt == nil {
		t.Fatalf("expected earlier tombstone for uc_a in sync response, got %+v", ca)
	}
	for _, id := range []string{"uc_a", "uc_b", "uc_missing"} {
		if !containsString(res.DeletedClientIDs, id) {
			t.Fatalf("expected deleted_client_ids to contain %q, got %v", id, res.DeletedClientIDs)
		}
	}

	// user-b's record with the same client_id is untouched.
	bItems, _, _, _ := svc.List(ctx, "user-b", nil, 0, "")
	if len(bItems) != 1 || bItems[0].DeletedAt != nil {
		t.Fatalf("user-b record should remain active: %+v", bItems)
	}
}

func TestSyncPullAndCrossDeviceUpdate(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())
	clock := time.Date(2026, 2, 1, 8, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return clock }

	one := testInput("uc_1")
	two := testInput("uc_2")
	res, err := svc.Sync(ctx, "user-1", SyncInput{Changed: []*UserCheckpoint{one, two}})
	if err != nil {
		t.Fatalf("sync device 1: %v", err)
	}
	if len(res.Checkpoints) != 2 {
		t.Fatalf("expected 2 checkpoints, got %d", len(res.Checkpoints))
	}
	origOne := findCheckpoint(res.Checkpoints, "uc_1")
	if origOne == nil || origOne.ID == "" || origOne.CreatedAt.IsZero() || origOne.UpdatedAt.IsZero() {
		t.Fatalf("expected canonical timestamps/id, got %+v", origOne)
	}

	// Device 2 pulls without changes.
	pull, err := svc.Sync(ctx, "user-1", SyncInput{})
	if err != nil {
		t.Fatalf("sync device 2 pull: %v", err)
	}
	if len(pull.Checkpoints) != 2 {
		t.Fatalf("expected device 2 to pull 2 records, got %d", len(pull.Checkpoints))
	}

	// Device 2 edits uc_1.
	clock = clock.Add(time.Minute)
	edited := testInput("uc_1")
	edited.Name = domain.LocalizedText{EN: "Edited On Device 2"}
	editRes, err := svc.Sync(ctx, "user-1", SyncInput{Changed: []*UserCheckpoint{edited}})
	if err != nil {
		t.Fatalf("sync device 2 edit: %v", err)
	}
	gotOne := findCheckpoint(editRes.Checkpoints, "uc_1")
	if gotOne == nil || gotOne.ID != origOne.ID || !gotOne.CreatedAt.Equal(origOne.CreatedAt) {
		t.Fatalf("edit should preserve server id/created_at: %+v", gotOne)
	}
	if gotOne.Name.EN != "Edited On Device 2" || !gotOne.UpdatedAt.After(origOne.UpdatedAt) {
		t.Fatalf("edit not persisted: %+v", gotOne)
	}

	// Device 1 pulls the edit.
	pull2, err := svc.Sync(ctx, "user-1", SyncInput{})
	if err != nil {
		t.Fatalf("sync device 1 pull: %v", err)
	}
	if got := findCheckpoint(pull2.Checkpoints, "uc_1"); got == nil || got.Name.EN != "Edited On Device 2" {
		t.Fatalf("device 1 did not receive edit: %+v", got)
	}
}

func TestQuotaEnforcement(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryRepository()
	svc := NewService(repo)
	now := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)

	for i := 0; i < MaxPerUser; i++ {
		doc := testInput(fmt.Sprintf("uc_seed_%03d", i))
		doc.ID = fmt.Sprintf("seed-%03d", i)
		doc.UserID = "user-1"
		doc.CreatedAt = now
		doc.UpdatedAt = now
		if err := repo.Upsert(ctx, doc); err != nil {
			t.Fatalf("seed upsert: %v", err)
		}
	}

	if _, err := svc.Upsert(ctx, "user-1", testInput("uc_overflow")); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected ErrQuotaExceeded on upsert, got %v", err)
	}
	if _, err := svc.Sync(ctx, "user-1", SyncInput{Changed: []*UserCheckpoint{testInput("uc_overflow")}}); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected ErrQuotaExceeded on sync, got %v", err)
	}

	// Deleting one and creating a replacement in the same sync is allowed.
	res, err := svc.Sync(ctx, "user-1", SyncInput{
		Changed:          []*UserCheckpoint{testInput("uc_replacement")},
		DeletedClientIDs: []string{"uc_seed_000"},
	})
	if err != nil {
		t.Fatalf("sync delete+create at quota: %v", err)
	}
	if findCheckpoint(res.Checkpoints, "uc_replacement") == nil {
		t.Fatalf("expected replacement checkpoint")
	}
	active, err := repo.CountActive(ctx, "user-1")
	if err != nil || active != MaxPerUser {
		t.Fatalf("expected %d active records, got %d (err=%v)", MaxPerUser, active, err)
	}

	// A different user is not affected by user-1's quota.
	if _, err := svc.Upsert(ctx, "user-2", testInput("uc_other_user")); err != nil {
		t.Fatalf("other user should not be blocked by quota: %v", err)
	}
}

func TestTombstoneCleanup(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryRepository()
	svc := NewService(repo)
	clock := time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return clock }

	if _, err := svc.Upsert(ctx, "user-1", testInput("uc_old")); err != nil {
		t.Fatalf("upsert: %v", err)
	}
	if _, _, err := svc.Delete(ctx, "user-1", "uc_old"); err != nil {
		t.Fatalf("delete: %v", err)
	}

	all, _ := repo.ListAll(ctx, "user-1")
	if len(all) != 1 || all[0].DeletedAt == nil {
		t.Fatalf("expected tombstone to exist before retention window")
	}

	clock = clock.Add(TombstoneRetention + time.Hour)
	res, err := svc.Sync(ctx, "user-1", SyncInput{})
	if err != nil {
		t.Fatalf("sync after retention: %v", err)
	}
	if len(res.Checkpoints) != 0 {
		t.Fatalf("expected purged tombstone, got %+v", res.Checkpoints)
	}
	if containsString(res.DeletedClientIDs, "uc_old") {
		t.Fatalf("purged tombstone should not be reported: %v", res.DeletedClientIDs)
	}
	all, _ = repo.ListAll(ctx, "user-1")
	if len(all) != 0 {
		t.Fatalf("expected repository tombstone cleanup, got %+v", all)
	}
}

func TestListPaginationAndUpdatedSince(t *testing.T) {
	ctx := context.Background()
	svc := NewService(NewMemoryRepository())
	clock := time.Date(2026, 5, 1, 0, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return clock }

	for _, id := range []string{"uc_1", "uc_2", "uc_3"} {
		clock = clock.Add(time.Minute)
		if _, err := svc.Upsert(ctx, "user-1", testInput(id)); err != nil {
			t.Fatalf("upsert %s: %v", id, err)
		}
	}

	page1, next, total, err := svc.List(ctx, "user-1", nil, 2, "")
	if err != nil {
		t.Fatalf("list page 1: %v", err)
	}
	if total != 3 || len(page1) != 2 || next == "" {
		t.Fatalf("unexpected page 1: total=%d len=%d next=%q", total, len(page1), next)
	}
	if page1[0].ClientID != "uc_3" || page1[1].ClientID != "uc_2" {
		t.Fatalf("expected newest first, got %s, %s", page1[0].ClientID, page1[1].ClientID)
	}

	page2, next2, total2, err := svc.List(ctx, "user-1", nil, 2, next)
	if err != nil {
		t.Fatalf("list page 2: %v", err)
	}
	if len(page2) != 1 || page2[0].ClientID != "uc_1" || next2 != "" || total2 != 3 {
		t.Fatalf("unexpected page 2: len=%d next=%q total=%d", len(page2), next2, total2)
	}

	since := clock // equals uc_3's timestamp
	filtered, _, filteredTotal, err := svc.List(ctx, "user-1", &since, 0, "")
	if err != nil {
		t.Fatalf("list updated since: %v", err)
	}
	if filteredTotal != 0 || len(filtered) != 0 {
		t.Fatalf("updated_since should be strictly after, got total=%d len=%d", filteredTotal, len(filtered))
	}
	since = clock.Add(-30 * time.Second)
	filtered, _, filteredTotal, err = svc.List(ctx, "user-1", &since, 0, "")
	if err != nil {
		t.Fatalf("list updated since 2: %v", err)
	}
	if filteredTotal != 1 || len(filtered) != 1 || filtered[0].ClientID != "uc_3" {
		t.Fatalf("unexpected updated_since result: total=%d items=%+v", filteredTotal, filtered)
	}
}
