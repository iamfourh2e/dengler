package checkpoint

import (
	"context"
	"testing"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/protobuf/encoding/protojson"
)

func TestUpdateCheckpointProtojsonFieldMaskPaths(t *testing.T) {
	ctx := auth.WithPrincipal(context.Background(), &auth.Principal{
		UserID: "admin-1",
		Role:   auth.RoleAdmin,
	})
	svc := NewService(NewMemoryRepository())
	handler := NewHandler(svc)

	cp, err := svc.Create(ctx, CreateInput{
		Name:        domain.LocalizedText{EN: "Bokor Peak"},
		Province:    "KAMPOT",
		Category:    "VIEWPOINT",
		Location:    domain.NewGeoJSONPoint(104.02, 10.62),
		SafetyLevel: "SAFE",
		SignalCoverage: domain.SignalCoverage{
			Smart:    "NONE",
			Cellcard: "NONE",
			Metfone:  "NONE",
		},
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create checkpoint: %v", err)
	}

	rawJSON := []byte(`{
		"checkpoint": {
			"name": {"en": "Bokor Peak Updated", "km": "ភ្នំបូកគោ"},
			"notes": {"en": "Cool mist\nSong: khmer_roneat"},
			"province": "PROVINCE_KAMPOT",
			"category": "CHECKPOINT_CATEGORY_VIEWPOINT",
			"location": {"lng": 104.03, "lat": 10.63},
			"safety": {
				"status": "SAFETY_LEVEL_CAUTION",
				"summary": {"en": "Foggy road", "km": "ផ្លូវមានអ័ព្ទ"}
			},
			"access_types": ["ACCESS_TYPE_CAR", "ACCESS_TYPE_MOTORBIKE"],
			"facilities": ["FACILITY_PARKING", "FACILITY_RESTROOM"],
			"entry_fee": {"local_khr": 2000, "foreigner_usd": 5},
			"signal_coverage": {
				"smart": "SIGNAL_STRENGTH_GOOD",
				"cellcard": "SIGNAL_STRENGTH_WEAK",
				"metfone": "SIGNAL_STRENGTH_GOOD"
			},
			"emergency_contacts": [{"label": {"en": "Ranger"}, "phone": "012345678", "type": "EMERGENCY_CONTACT_TYPE_RANGER"}],
			"photos": [{"url": "/media/test.jpg", "caption": {"en": "View"}}],
			"is_published": true
		},
		"update_mask": "name,notes,province,category,location,safety.status,safety.summary,accessTypes,facilities,entryFee,signalCoverage,emergencyContacts,photos,isPublished"
	}`)

	var req denglerv1.UpdateCheckpointRequest
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(rawJSON, &req); err != nil {
		t.Fatalf("protojson unmarshal UpdateCheckpointRequest: %v", err)
	}
	req.Id = cp.ID

	resp, err := handler.UpdateCheckpoint(ctx, &req)
	if err != nil {
		t.Fatalf("handler.UpdateCheckpoint: %v", err)
	}
	got := resp.GetCheckpoint()
	if got.GetName().GetEn() != "Bokor Peak Updated" {
		t.Fatalf("unexpected name.en: %q", got.GetName().GetEn())
	}
	if len(got.GetAccessTypes()) != 2 || len(got.GetFacilities()) != 2 {
		t.Fatalf("expected 2 access_types and 2 facilities, got %v / %v", got.GetAccessTypes(), got.GetFacilities())
	}
	if got.GetSignalCoverage().GetSmart() != denglerv1.SignalStrength_SIGNAL_STRENGTH_GOOD ||
		got.GetSignalCoverage().GetCellcard() != denglerv1.SignalStrength_SIGNAL_STRENGTH_WEAK ||
		got.GetSignalCoverage().GetMetfone() != denglerv1.SignalStrength_SIGNAL_STRENGTH_GOOD {
		t.Fatalf("unexpected signal_coverage: %+v", got.GetSignalCoverage())
	}
}
