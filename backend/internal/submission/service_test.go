package submission

import (
	"context"
	"testing"

	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/safetyzone"
)

func TestUpdateCheckpointSubmissionPersistsSignalAccessAndFacilities(t *testing.T) {
	ctx := context.Background()
	cpSvc := checkpoint.NewService(checkpoint.NewMemoryRepository())
	szSvc := safetyzone.NewService(safetyzone.NewMemoryRepository())
	subSvc := NewService(NewMemoryRepository(), cpSvc, szSvc)

	cp, err := cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:     domain.LocalizedText{EN: "Phnom Kulen"},
		Province: "SIEM_REAP",
		Category: "WATERFALL",
		Location: domain.NewGeoJSONPoint(104.11, 13.56),
		SafetyLevel: "SAFE",
		SignalCoverage: domain.SignalCoverage{
			Smart:    "GOOD",
			Cellcard: "WEAK",
			Metfone:  "GOOD",
		},
		AccessTypes: []string{"CAR"},
		Facilities:  []string{"PARKING"},
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create checkpoint: %v", err)
	}

	// 1. Update with explicit SignalCoverage, AccessTypes, and Facilities
	sub1, err := subSvc.Create(ctx, CreateInput{
		Type:     TypeUpdateCheckpoint,
		TargetID: cp.ID,
		Province: "SIEM_REAP",
		Payload: Payload{
			Name:        domain.LocalizedText{EN: "Phnom Kulen"},
			SafetyLevel: "CAUTION",
			AccessTypes: []string{"CAR", "MOTORBIKE"},
			Facilities:  []string{"PARKING", "RESTROOM"},
			SignalCoverage: &domain.SignalCoverage{
				Smart:    "WEAK",
				Cellcard: "GOOD",
				Metfone:  "NONE",
			},
		},
		ClientKey: "test-client-1",
	})
	if err != nil {
		t.Fatalf("create sub1: %v", err)
	}
	if _, err := subSvc.Approve(ctx, sub1.ID, "reviewer-1", nil, "ok", "VERIFIED"); err != nil {
		t.Fatalf("approve sub1: %v", err)
	}

	got1, err := cpSvc.GetByID(ctx, cp.ID, true)
	if err != nil {
		t.Fatalf("get checkpoint after sub1: %v", err)
	}
	if got1.SignalCoverage.Smart != "WEAK" || got1.SignalCoverage.Cellcard != "GOOD" || got1.SignalCoverage.Metfone != "NONE" {
		t.Fatalf("unexpected SignalCoverage after sub1: %+v", got1.SignalCoverage)
	}
	if len(got1.AccessTypes) != 2 || len(got1.Facilities) != 2 {
		t.Fatalf("expected updated access/facilities, got access=%v facilities=%v", got1.AccessTypes, got1.Facilities)
	}

	// 2. Update with explicit NONE/NONE/NONE SignalCoverage
	sub2, err := subSvc.Create(ctx, CreateInput{
		Type:     TypeUpdateCheckpoint,
		TargetID: cp.ID,
		Province: "SIEM_REAP",
		Payload: Payload{
			Name:        domain.LocalizedText{EN: "Phnom Kulen"},
			SafetyLevel: "CAUTION",
			SignalCoverage: &domain.SignalCoverage{
				Smart:    "NONE",
				Cellcard: "NONE",
				Metfone:  "NONE",
			},
		},
		ClientKey: "test-client-2",
	})
	if err != nil {
		t.Fatalf("create sub2: %v", err)
	}
	if _, err := subSvc.Approve(ctx, sub2.ID, "reviewer-1", nil, "no signal", "VERIFIED"); err != nil {
		t.Fatalf("approve sub2: %v", err)
	}
	got2, err := cpSvc.GetByID(ctx, cp.ID, true)
	if err != nil {
		t.Fatalf("get checkpoint after sub2: %v", err)
	}
	if got2.SignalCoverage.Smart != "NONE" || got2.SignalCoverage.Cellcard != "NONE" || got2.SignalCoverage.Metfone != "NONE" {
		t.Fatalf("expected all NONE after sub2, got %+v", got2.SignalCoverage)
	}

	// 3. Update with nil SignalCoverage preserves existing checkpoint signal coverage
	_, err = cpSvc.ApplyPatch(ctx, cp.ID, &checkpoint.Checkpoint{
		SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "GOOD", Metfone: "WEAK"},
	}, []string{"signal_coverage"})
	if err != nil {
		t.Fatalf("seed signal_coverage: %v", err)
	}
	sub3, err := subSvc.Create(ctx, CreateInput{
		Type:     TypeUpdateCheckpoint,
		TargetID: cp.ID,
		Province: "SIEM_REAP",
		Payload: Payload{
			Name:           domain.LocalizedText{EN: "Phnom Kulen"},
			SafetyLevel:    "SAFE",
			SignalCoverage: nil,
		},
		ClientKey: "test-client-3",
	})
	if err != nil {
		t.Fatalf("create sub3: %v", err)
	}
	if _, err := subSvc.Approve(ctx, sub3.ID, "reviewer-1", nil, "safe", "VERIFIED"); err != nil {
		t.Fatalf("approve sub3: %v", err)
	}
	got3, err := cpSvc.GetByID(ctx, cp.ID, true)
	if err != nil {
		t.Fatalf("get checkpoint after sub3: %v", err)
	}
	if got3.SignalCoverage.Smart != "GOOD" || got3.SignalCoverage.Cellcard != "GOOD" || got3.SignalCoverage.Metfone != "WEAK" {
		t.Fatalf("expected existing SignalCoverage preserved when nil, got %+v", got3.SignalCoverage)
	}
}

func TestSubmissionKeysetCursorPagination(t *testing.T) {
	ctx := context.Background()
	cpSvc := checkpoint.NewService(checkpoint.NewMemoryRepository())
	szSvc := safetyzone.NewService(safetyzone.NewMemoryRepository())
	subSvc := NewService(NewMemoryRepository(), cpSvc, szSvc)

	for i := 0; i < 5; i++ {
		if _, err := subSvc.Create(ctx, CreateInput{
			Type:     TypeNewCheckpoint,
			Province: "KAMPOT",
			Payload: Payload{
				Name:     domain.LocalizedText{EN: "Spot"},
				Location: &domain.GeoJSONPoint{Type: "Point", Coordinates: [2]float64{104.18, 10.61}},
			},
			ClientKey: "cursor-test",
		}); err != nil {
			t.Fatalf("create submission %d: %v", i, err)
		}
	}

	seen := map[string]bool{}
	token := ""
	pages := 0
	for {
		items, nextToken, _, err := subSvc.List(ctx, ListFilter{PageSize: 2}, token)
		if err != nil {
			t.Fatalf("list page %d: %v", pages, err)
		}
		pages++
		for _, it := range items {
			if seen[it.ID] {
				t.Fatalf("duplicate submission id %s across cursor pages", it.ID)
			}
			seen[it.ID] = true
		}
		if nextToken == "" {
			break
		}
		token = nextToken
	}

	if len(seen) != 5 {
		t.Fatalf("expected 5 unique submissions across pages, got %d", len(seen))
	}
	if pages != 3 {
		t.Fatalf("expected 3 pages of size 2 for 5 items, got %d", pages)
	}
}
