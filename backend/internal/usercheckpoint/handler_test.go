package usercheckpoint

import (
	"context"
	"encoding/json"
	"testing"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protojson"
)

func userCtx(userID string) context.Context {
	return auth.WithPrincipal(context.Background(), &auth.Principal{
		UserID: userID,
		Email:  userID + "@dengler.app",
		Role:   auth.RoleUser,
	})
}

func TestHandlerRequiresAuthentication(t *testing.T) {
	h := NewHandler(NewService(NewMemoryRepository()))
	ctx := context.Background()

	if _, err := h.ListMyCheckpoints(ctx, &denglerv1.ListMyCheckpointsRequest{}); status.Code(err) != codes.Unauthenticated {
		t.Fatalf("list expected Unauthenticated, got %v", err)
	}
	if _, err := h.UpsertMyCheckpoint(ctx, &denglerv1.UpsertMyCheckpointRequest{ClientId: "uc_1"}); status.Code(err) != codes.Unauthenticated {
		t.Fatalf("upsert expected Unauthenticated, got %v", err)
	}
	if _, err := h.DeleteMyCheckpoint(ctx, &denglerv1.DeleteMyCheckpointRequest{ClientId: "uc_1"}); status.Code(err) != codes.Unauthenticated {
		t.Fatalf("delete expected Unauthenticated, got %v", err)
	}
	if _, err := h.SyncMyCheckpoints(ctx, &denglerv1.SyncMyCheckpointsRequest{}); status.Code(err) != codes.Unauthenticated {
		t.Fatalf("sync expected Unauthenticated, got %v", err)
	}
}

func TestUpsertProtojsonRoundTrip(t *testing.T) {
	h := NewHandler(NewService(NewMemoryRepository()))
	ctx := userCtx("user-1")

	raw := []byte(`{
		"client_id": "uc_wire-1",
		"name": {"en": "Offline Spot", "km": "ចំណុច"},
		"notes": {"en": "Near the river"},
		"province": "PROVINCE_KAMPOT",
		"category": "CHECKPOINT_CATEGORY_CAMPING",
		"location": {"lng": 104.05, "lat": 10.65},
		"safety_level": "SAFETY_LEVEL_CAUTION",
		"safety_summary": {"en": "Cell signal is weak"},
		"access_types": ["ACCESS_TYPE_CAR", "ACCESS_TYPE_HIKE_ONLY"],
		"facilities": ["FACILITY_PARKING", "FACILITY_CAMPING_ALLOWED"],
		"signal_coverage": {
			"smart": "SIGNAL_STRENGTH_GOOD",
			"cellcard": "SIGNAL_STRENGTH_WEAK",
			"metfone": "SIGNAL_STRENGTH_GOOD"
		},
		"emergency_contacts": [
			{"label": {"en": "Tourist Police"}, "phone": "117", "type": "EMERGENCY_CONTACT_TYPE_POLICE_TOURIST"}
		],
		"photos": [{"url": "/media/public/photo-1.jpg"}]
	}`)
	req := &denglerv1.UpsertMyCheckpointRequest{}
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(raw, req); err != nil {
		t.Fatalf("unmarshal request: %v", err)
	}

	resp, err := h.UpsertMyCheckpoint(ctx, req)
	if err != nil {
		t.Fatalf("upsert: %v", err)
	}
	out, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(resp)
	if err != nil {
		t.Fatalf("marshal response: %v", err)
	}
	var decoded map[string]any
	if err := json.Unmarshal(out, &decoded); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	cp, ok := decoded["checkpoint"].(map[string]any)
	if !ok {
		t.Fatalf("missing checkpoint in response: %s", out)
	}
	if cp["client_id"] != "uc_wire-1" || cp["id"] == "" {
		t.Fatalf("unexpected identity fields: %v", cp)
	}
	if cp["province"] != "PROVINCE_KAMPOT" || cp["category"] != "CHECKPOINT_CATEGORY_CAMPING" {
		t.Fatalf("unexpected enums: %v %v", cp["province"], cp["category"])
	}
	if cp["safety_level"] != "SAFETY_LEVEL_CAUTION" {
		t.Fatalf("unexpected safety_level: %v", cp["safety_level"])
	}
	if cp["created_at"] == "" || cp["updated_at"] == "" {
		t.Fatalf("expected timestamps: %v", cp)
	}
	if _, hasDeleted := cp["deleted_at"]; hasDeleted {
		t.Fatalf("fresh checkpoint should not have deleted_at: %v", cp)
	}
	photos, _ := cp["photos"].([]any)
	if len(photos) != 1 || photos[0].(map[string]any)["url"] != "/media/public/photo-1.jpg" {
		t.Fatalf("unexpected photos: %v", cp["photos"])
	}
	signal, _ := cp["signal_coverage"].(map[string]any)
	if signal["cellcard"] != "SIGNAL_STRENGTH_WEAK" {
		t.Fatalf("unexpected signal_coverage: %v", cp["signal_coverage"])
	}
	access, _ := cp["access_types"].([]any)
	if len(access) != 2 || access[0] != "ACCESS_TYPE_CAR" {
		t.Fatalf("unexpected access_types: %v", cp["access_types"])
	}
}

func TestListSyncDeleteFlowAndErrorMapping(t *testing.T) {
	h := NewHandler(NewService(NewMemoryRepository()))
	ctx := userCtx("user-1")

	// Invalid coordinates map to InvalidArgument.
	_, err := h.UpsertMyCheckpoint(ctx, &denglerv1.UpsertMyCheckpointRequest{
		ClientId:    "uc_bad",
		Name:        &denglerv1.LocalizedText{En: "Bad"},
		Province:    denglerv1.Province_PROVINCE_KAMPOT,
		Category:    denglerv1.CheckpointCategory_CHECKPOINT_CATEGORY_ATTRACTION,
		Location:    &denglerv1.GeoPoint{Lng: 2.35, Lat: 48.85},
		SafetyLevel: denglerv1.SafetyLevel_SAFETY_LEVEL_CAUTION,
	})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("expected InvalidArgument, got %v", err)
	}

	// Sync creates two records.
	syncReq := &denglerv1.SyncMyCheckpointsRequest{
		Changed: []*denglerv1.UserCheckpoint{
			{
				ClientId:    "uc_a",
				Name:        &denglerv1.LocalizedText{En: "A"},
				Province:    denglerv1.Province_PROVINCE_KAMPOT,
				Category:    denglerv1.CheckpointCategory_CHECKPOINT_CATEGORY_ATTRACTION,
				Location:    &denglerv1.GeoPoint{Lng: 104.05, Lat: 10.65},
				SafetyLevel: denglerv1.SafetyLevel_SAFETY_LEVEL_CAUTION,
			},
			{
				ClientId:    "uc_b",
				Name:        &denglerv1.LocalizedText{En: "B"},
				Province:    denglerv1.Province_PROVINCE_KAMPOT,
				Category:    denglerv1.CheckpointCategory_CHECKPOINT_CATEGORY_VIEWPOINT,
				Location:    &denglerv1.GeoPoint{Lng: 104.10, Lat: 10.60},
				SafetyLevel: denglerv1.SafetyLevel_SAFETY_LEVEL_SAFE,
			},
		},
	}
	syncResp, err := h.SyncMyCheckpoints(ctx, syncReq)
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(syncResp.GetCheckpoints()) != 2 || syncResp.GetSyncedAt() == nil {
		t.Fatalf("unexpected sync response: %+v", syncResp)
	}

	// List returns both records + total_count.
	listResp, err := h.ListMyCheckpoints(ctx, &denglerv1.ListMyCheckpointsRequest{PageSize: 10})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if listResp.GetTotalCount() != 2 || len(listResp.GetCheckpoints()) != 2 {
		t.Fatalf("unexpected list response: total=%d len=%d", listResp.GetTotalCount(), len(listResp.GetCheckpoints()))
	}
	listJSON, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(listResp)
	if err != nil {
		t.Fatalf("marshal list: %v", err)
	}
	var listMap map[string]any
	_ = json.Unmarshal(listJSON, &listMap)
	if _, ok := listMap["total_count"]; !ok {
		t.Fatalf("expected total_count wire field: %s", listJSON)
	}

	// Delete returns deleted=true; unknown delete returns deleted=false.
	delResp, err := h.DeleteMyCheckpoint(ctx, &denglerv1.DeleteMyCheckpointRequest{ClientId: "uc_b"})
	if err != nil || !delResp.GetDeleted() {
		t.Fatalf("expected delete true, got %+v err=%v", delResp, err)
	}
	delResp, err = h.DeleteMyCheckpoint(ctx, &denglerv1.DeleteMyCheckpointRequest{ClientId: "uc_missing"})
	if err != nil || delResp.GetDeleted() {
		t.Fatalf("expected delete false for missing, got %+v err=%v", delResp, err)
	}

	// Next sync returns tombstone + deleted client id in protojson wire shape.
	syncAfter, err := h.SyncMyCheckpoints(ctx, &denglerv1.SyncMyCheckpointsRequest{})
	if err != nil {
		t.Fatalf("sync after delete: %v", err)
	}
	syncRaw, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(syncAfter)
	if err != nil {
		t.Fatalf("marshal sync: %v", err)
	}
	var syncMap map[string]any
	_ = json.Unmarshal(syncRaw, &syncMap)
	deletedIDs, _ := syncMap["deleted_client_ids"].([]any)
	if len(deletedIDs) != 1 || deletedIDs[0] != "uc_b" {
		t.Fatalf("unexpected deleted_client_ids: %s", syncRaw)
	}
	foundTombstone := false
	for _, rawCP := range syncMap["checkpoints"].([]any) {
		cp := rawCP.(map[string]any)
		if cp["client_id"] == "uc_b" && cp["deleted_at"] != nil {
			foundTombstone = true
		}
	}
	if !foundTombstone {
		t.Fatalf("expected uc_b tombstone with deleted_at: %s", syncRaw)
	}

	// Other users cannot see or delete user-1's records.
	otherCtx := userCtx("user-2")
	otherList, err := h.ListMyCheckpoints(otherCtx, &denglerv1.ListMyCheckpointsRequest{})
	if err != nil {
		t.Fatalf("other list: %v", err)
	}
	if otherList.GetTotalCount() != 0 || len(otherList.GetCheckpoints()) != 0 {
		t.Fatalf("other user should see nothing: %+v", otherList)
	}
	otherDel, err := h.DeleteMyCheckpoint(otherCtx, &denglerv1.DeleteMyCheckpointRequest{ClientId: "uc_a"})
	if err != nil || otherDel.GetDeleted() {
		t.Fatalf("other user should not delete uc_a: %+v err=%v", otherDel, err)
	}
}
