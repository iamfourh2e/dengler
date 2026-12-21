package server_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/bookmark"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/config"
	"github.com/dengler/backend/internal/media"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/dengler/backend/internal/server"
	"github.com/dengler/backend/internal/submission"
)

type stubGoogleVerifier struct{}

func (stubGoogleVerifier) Verify(_ context.Context, idToken string) (*auth.GoogleIdentity, error) {
	switch idToken {
	case "valid-google-token":
		return &auth.GoogleIdentity{
			Sub:       "google-sub-123",
			Email:     "traveler@gmail.com",
			Name:      "Sokha Traveler",
			AvatarURL: "https://example.com/avatar.png",
		}, nil
	case "google-user-2":
		return &auth.GoogleIdentity{Sub: "google-sub-2", Email: "user2@gmail.com", Name: "User 2"}, nil
	case "google-user-3":
		return &auth.GoogleIdentity{Sub: "google-sub-3", Email: "user3@gmail.com", Name: "User 3"}, nil
	default:
		return nil, auth.ErrInvalidCredentials
	}
}

func startTestApp(t *testing.T) (baseURL string, cleanup func()) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())

	authRepo := auth.NewMemoryRepository()
	adminHash, _ := auth.HashPassword("admin-secret")
	approverHash, _ := auth.HashPassword("approver-secret")
	_, _ = authRepo.UpsertUser(ctx, &auth.User{
		Email:        "admin@dengler.app",
		PasswordHash: adminHash,
		DisplayName:  "Admin",
		Role:         auth.RoleAdmin,
		IsActive:     true,
	})
	_, _ = authRepo.UpsertUser(ctx, &auth.User{
		Email:        "ranger@dengler.app",
		PasswordHash: approverHash,
		DisplayName:  "Ranger",
		Role:         auth.RoleApprover,
		IsActive:     true,
	})

	authSvc := auth.NewService(authRepo, "test-jwt-secret-key-at-least-32-bytes", time.Hour, stubGoogleVerifier{})
	cpSvc := checkpoint.NewService(checkpoint.NewMemoryRepository())
	szSvc := safetyzone.NewService(safetyzone.NewMemoryRepository())
	subSvc := submission.NewService(submission.NewMemoryRepository(), cpSvc, szSvc)
	bmRepo := bookmark.NewMemoryRepository()
	localMedia, err := media.NewLocalStorage(t.TempDir())
	if err != nil {
		t.Fatalf("new local storage: %v", err)
	}

	app, err := server.NewApp(ctx, server.Dependencies{
		Config: config.Config{
			GRPCAddr:     "127.0.0.1:0",
			HTTPAddr:     "127.0.0.1:0",
			JWTSecret:    "test-jwt-secret-key-at-least-32-bytes",
			JWTExpiry:    time.Hour,
			AdminOrigins: []string{"http://localhost:5173"},
			SecureCookie: false,
		},
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		AuthSvc:       authSvc,
		CheckpointSvc: cpSvc,
		SafetyZoneSvc: szSvc,
		SubmissionSvc: subSvc,
		BookmarkRepo:  bmRepo,
		MediaStorage:  localMedia,
		MediaHandler:  localMedia.FileServer(),
	})
	if err != nil {
		t.Fatalf("new app: %v", err)
	}
	app.StartAsync()

	return "http://" + app.HTTPAddr, func() {
		shutdownCtx, sc := context.WithTimeout(context.Background(), 5*time.Second)
		defer sc()
		_ = app.Shutdown(shutdownCtx)
		cancel()
	}
}

func doJSON(t *testing.T, client *http.Client, method, url string, body any, headers map[string]string) (*http.Response, map[string]any) {
	t.Helper()
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("do request %s %s: %v", method, url, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return resp, out
}

func newCookieClient(t *testing.T) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookiejar: %v", err)
	}
	return &http.Client{Jar: jar, Timeout: 5 * time.Second}
}

func TestLoopbackGatewayAuthAndRBAC(t *testing.T) {
	baseURL, cleanup := startTestApp(t)
	defer cleanup()

	anon := &http.Client{Timeout: 5 * time.Second}

	// 1. Every mutating admin endpoint must return 401 when unauthenticated (proving loopback interceptors run).
	unauthCases := []struct {
		method string
		path   string
		body   any
	}{
		{http.MethodPost, "/v1/checkpoints", map[string]any{"name": map[string]any{"en": "Test"}}},
		{http.MethodDelete, "/v1/checkpoints/nonexistent", nil},
		{http.MethodPost, "/v1/safety-zones", map[string]any{"name": map[string]any{"en": "Zone"}}},
		{http.MethodPost, "/v1/submissions/abc:approve", map[string]any{}},
		{http.MethodGet, "/v1/bookmarks", nil},
	}
	for _, tc := range unauthCases {
		resp, _ := doJSON(t, anon, tc.method, baseURL+tc.path, tc.body, nil)
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("%s %s expected 401, got %d", tc.method, tc.path, resp.StatusCode)
		}
	}

	// 2. Login as APPROVER via cookie.
	approverClient := newCookieClient(t)
	resp, _ := doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/auth/login", map[string]any{
		"email":    "ranger@dengler.app",
		"password": "approver-secret",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("approver login expected 200, got %d", resp.StatusCode)
	}
	if setCookie := resp.Header.Get("Set-Cookie"); !strings.Contains(setCookie, "HttpOnly") {
		t.Fatalf("expected HttpOnly Set-Cookie header, got %q", setCookie)
	}

	// 3. Approver can create a checkpoint, update via FieldMask, and verify it.
	resp, created := doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/checkpoints", map[string]any{
		"name":         map[string]any{"en": "Popokvil Waterfall", "km": "ទឹកជ្រោះពពកវិល"},
		"notes":        map[string]any{"en": "Initial notes"},
		"province":     "PROVINCE_KAMPOT",
		"category":     "CHECKPOINT_CATEGORY_ATTRACTION",
		"location":     map[string]any{"lng": 104.0512, "lat": 10.6598},
		"safety_level": "SAFETY_LEVEL_CAUTION",
		"is_published": true,
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("create checkpoint expected 200, got %d (%v)", resp.StatusCode, created)
	}
	cpMap := created["checkpoint"].(map[string]any)
	cpID := cpMap["id"].(string)

	// FieldMask PATCH: update only `notes` and ensure `name` and `is_published` remain intact.
	resp, patched := doJSON(t, approverClient, http.MethodPatch, baseURL+"/v1/checkpoints/"+cpID, map[string]any{
		"checkpoint":  map[string]any{"notes": map[string]any{"en": "Updated monsoon notes"}},
		"update_mask": "notes",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("patch checkpoint expected 200, got %d (%v)", resp.StatusCode, patched)
	}
	patchedCP := patched["checkpoint"].(map[string]any)
	if patchedCP["name"].(map[string]any)["en"] != "Popokvil Waterfall" {
		t.Fatalf("FieldMask overwrote name: %v", patchedCP["name"])
	}
	if patchedCP["is_published"] != true {
		t.Fatalf("FieldMask overwrote is_published: %v", patchedCP["is_published"])
	}

	// 4. Approver MUST get 403 Forbidden on DELETE.
	resp, _ = doJSON(t, approverClient, http.MethodDelete, baseURL+"/v1/checkpoints/"+cpID, nil, nil)
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("approver delete expected 403, got %d", resp.StatusCode)
	}

	// 5. Admin can DELETE.
	adminClient := newCookieClient(t)
	resp, _ = doJSON(t, adminClient, http.MethodPost, baseURL+"/v1/auth/login", map[string]any{
		"email":    "admin@dengler.app",
		"password": "admin-secret",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("admin login expected 200, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(t, adminClient, http.MethodDelete, baseURL+"/v1/checkpoints/"+cpID, nil, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("admin delete expected 200, got %d", resp.StatusCode)
	}
}

func TestFailClosedSafetyZoneAndETagAndSubmissionApproval(t *testing.T) {
	baseURL, cleanup := startTestApp(t)
	defer cleanup()

	approverClient := newCookieClient(t)
	resp, _ := doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/auth/login", map[string]any{
		"email":    "ranger@dengler.app",
		"password": "approver-secret",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("login failed: %d", resp.StatusCode)
	}

	// 1. Create an expired RESTRICTED safety zone (valid_until in the past).
	expiredAt := time.Now().UTC().Add(-24 * time.Hour).Format(time.RFC3339)
	resp, szOut := doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/safety-zones", map[string]any{
		"name":        map[string]any{"en": "Flash Flood River"},
		"province":    "PROVINCE_KOH_KONG",
		"level":       "SAFETY_LEVEL_RESTRICTED",
		"reason":      map[string]any{"en": "Monsoon swelling"},
		"center":      map[string]any{"lng": 103.44, "lat": 11.33},
		"radius_m":    2000,
		"valid_until": expiredAt,
		"is_active":   true,
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("create safety zone failed: %d (%v)", resp.StatusCode, szOut)
	}

	// 2. Public GET /v1/map-bundle MUST still return the expired zone as EXPIRED_PENDING_REVIEW + ETag.
	anon := &http.Client{Timeout: 5 * time.Second}
	resp, bundle := doJSON(t, anon, http.MethodGet, baseURL+"/v1/map-bundle", nil, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("map-bundle expected 200, got %d", resp.StatusCode)
	}
	etag := resp.Header.Get("ETag")
	if etag == "" {
		t.Fatalf("expected ETag header on /v1/map-bundle")
	}
	zones := bundle["safety_zones"].([]any)
	if len(zones) != 1 {
		t.Fatalf("expected 1 fail-closed safety zone, got %d", len(zones))
	}
	z0 := zones[0].(map[string]any)
	if z0["review_state"] != "REVIEW_STATE_EXPIRED_PENDING_REVIEW" || z0["is_stale"] != true {
		t.Fatalf("expected EXPIRED_PENDING_REVIEW + is_stale=true, got %v", z0)
	}

	// 3. Conditional request with If-None-Match returns 304 Not Modified.
	resp, _ = doJSON(t, anon, http.MethodGet, baseURL+"/v1/map-bundle", nil, map[string]string{
		"If-None-Match": etag,
	})
	if resp.StatusCode != http.StatusNotModified {
		t.Fatalf("expected 304 Not Modified, got %d", resp.StatusCode)
	}

	// 4. Public user submits a NEW_CHECKPOINT request — must NOT appear in map-bundle while PENDING.
	resp, subOut := doJSON(t, anon, http.MethodPost, baseURL+"/v1/submissions", map[string]any{
		"type":     "SUBMISSION_TYPE_NEW_CHECKPOINT",
		"province": "PROVINCE_KAMPOT",
		"payload": map[string]any{
			"name":         map[string]any{"en": "Hidden Cave"},
			"category":     "CHECKPOINT_CATEGORY_ATTRACTION",
			"location":     map[string]any{"lng": 104.22, "lat": 10.61},
			"safety_level": "SAFETY_LEVEL_CAUTION",
		},
		"submitter": map[string]any{"name": "Local Guide"},
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("create submission expected 200, got %d (%v)", resp.StatusCode, subOut)
	}
	subID := subOut["submission"].(map[string]any)["id"].(string)

	resp, bundleBefore := doJSON(t, anon, http.MethodGet, baseURL+"/v1/map-bundle", nil, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("map-bundle failed: %d", resp.StatusCode)
	}
	if cps, ok := bundleBefore["checkpoints"].([]any); ok && len(cps) > 0 {
		t.Fatalf("pending submission leaked into map-bundle: %v", cps)
	}

	// 5. Approver approves -> now visible in map-bundle; second approve fails with 400 FailedPrecondition.
	resp, approved := doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/submissions/"+subID+":approve", map[string]any{
		"review_note": "Verified on site",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("approve submission expected 200, got %d (%v)", resp.StatusCode, approved)
	}

	resp, _ = doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/submissions/"+subID+":approve", map[string]any{}, nil)
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("second approve expected 400 (FailedPrecondition), got %d", resp.StatusCode)
	}

	resp, bundleAfter := doJSON(t, anon, http.MethodGet, baseURL+"/v1/map-bundle", nil, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("map-bundle after approve failed: %d", resp.StatusCode)
	}
	cpsAfter := bundleAfter["checkpoints"].([]any)
	if len(cpsAfter) != 1 {
		t.Fatalf("expected 1 published checkpoint after approval, got %d", len(cpsAfter))
	}
	publishedCP := cpsAfter[0].(map[string]any)
	publishedID := publishedCP["id"].(string)
	safetyMap := publishedCP["safety"].(map[string]any)
	if safetyMap["trust_level"] != "TRUST_LEVEL_COMMUNITY_REPORTED" {
		t.Fatalf("expected default COMMUNITY_REPORTED trust_level, got %v", safetyMap["trust_level"])
	}

	// 6. 1-Tap Confirm Accurate: unauthenticated -> 401; duplicate vote -> 409; 3 distinct users -> VERIFIED.
	resp, _ = doJSON(t, anon, http.MethodPost, baseURL+"/v1/checkpoints/"+publishedID+":confirm", map[string]any{}, nil)
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("unauthenticated confirm expected 401, got %d", resp.StatusCode)
	}

	// Vote 1 by approverClient; duplicate vote by same user -> 409 Conflict.
	resp, _ = doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/checkpoints/"+publishedID+":confirm", map[string]any{}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("vote #1 expected 200, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(t, approverClient, http.MethodPost, baseURL+"/v1/checkpoints/"+publishedID+":confirm", map[string]any{}, nil)
	if resp.StatusCode != http.StatusConflict {
		t.Fatalf("duplicate vote by same user expected 409, got %d", resp.StatusCode)
	}

	// Votes 2 & 3 by 2 distinct Google Sign-In users -> promotes to VERIFIED.
	for i, gTok := range []string{"google-user-2", "google-user-3"} {
		resp, gOut := doJSON(t, anon, http.MethodPost, baseURL+"/v1/auth/google", map[string]any{"id_token": gTok}, nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("google login %s failed: %d", gTok, resp.StatusCode)
		}
		bearer := map[string]string{"Authorization": "Bearer " + gOut["access_token"].(string)}
		resp, confirmed := doJSON(t, anon, http.MethodPost, baseURL+"/v1/checkpoints/"+publishedID+":confirm", map[string]any{}, bearer)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("vote #%d expected 200, got %d (%v)", i+2, resp.StatusCode, confirmed)
		}
		if i == 1 {
			cs := confirmed["checkpoint"].(map[string]any)["safety"].(map[string]any)
			if cs["trust_level"] != "TRUST_LEVEL_VERIFIED" {
				t.Fatalf("expected promotion to TRUST_LEVEL_VERIFIED after 3 distinct users, got %v", cs["trust_level"])
			}
		}
	}
}

func TestFirebaseCredentialsFileInitializes(t *testing.T) {
	const credPath = "../../secrets/firebase-admin.json"
	if _, err := os.Stat(credPath); os.IsNotExist(err) {
		t.Skip("skipping: backend/secrets/firebase-admin.json not present (expected in CI/fresh clone)")
	}
	verifier, err := auth.NewFirebaseTokenVerifier(context.Background(), credPath)
	if err != nil {
		t.Fatalf("firebase-admin.json failed to initialize Firebase Admin SDK: %v", err)
	}
	if verifier == nil {
		t.Fatalf("expected non-nil FirebaseTokenVerifier")
	}
}

func TestGoogleSignInBookmarksAndLogoutRevocation(t *testing.T) {
	baseURL, cleanup := startTestApp(t)
	defer cleanup()

	mobile := &http.Client{Timeout: 5 * time.Second}

	// Unauthenticated session check returns 200 {"user":null} cleanly.
	resp, sessOut := doJSON(t, mobile, http.MethodGet, baseURL+"/v1/auth/session", nil, nil)
	if resp.StatusCode != http.StatusOK || sessOut["user"] != nil {
		t.Fatalf("expected 200 with user=nil for unauthenticated session, got %d (%v)", resp.StatusCode, sessOut)
	}

	resp, out := doJSON(t, mobile, http.MethodPost, baseURL+"/v1/auth/google", map[string]any{
		"id_token": "valid-google-token",
	}, nil)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("google sign-in expected 200, got %d (%v)", resp.StatusCode, out)
	}
	token := out["access_token"].(string)
	bearer := map[string]string{"Authorization": "Bearer " + token}

	// Authenticated session check returns 200 with user object.
	resp, sessOut = doJSON(t, mobile, http.MethodGet, baseURL+"/v1/auth/session", nil, bearer)
	if resp.StatusCode != http.StatusOK || sessOut["user"] == nil {
		t.Fatalf("expected 200 with user for authenticated session, got %d (%v)", resp.StatusCode, sessOut)
	}

	// Sync local bookmarks on first sign-in.
	resp, synced := doJSON(t, mobile, http.MethodPost, baseURL+"/v1/bookmarks:sync", map[string]any{
		"checkpoint_ids": []string{"cp-1", "cp-2"},
	}, bearer)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("sync bookmarks expected 200, got %d (%v)", resp.StatusCode, synced)
	}
	if len(synced["checkpoint_ids"].([]any)) != 2 {
		t.Fatalf("expected 2 synced bookmarks, got %v", synced)
	}

	// Logout revokes session immediately.
	resp, _ = doJSON(t, mobile, http.MethodPost, baseURL+"/v1/auth/logout", map[string]any{}, bearer)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("logout expected 200, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(t, mobile, http.MethodGet, baseURL+"/v1/auth/me", nil, bearer)
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 after logout revocation, got %d", resp.StatusCode)
	}
	resp, sessOut = doJSON(t, mobile, http.MethodGet, baseURL+"/v1/auth/session", nil, bearer)
	if resp.StatusCode != http.StatusOK || sessOut["user"] != nil {
		t.Fatalf("expected 200 with user=nil after logout revocation, got %d (%v)", resp.StatusCode, sessOut)
	}
}

func TestUserCheckpointsPrivateAndSyncNeverLeakPublicly(t *testing.T) {
	baseURL, cleanup := startTestApp(t)
	defer cleanup()

	anon := &http.Client{Timeout: 5 * time.Second}

	// 1. All personal checkpoint endpoints require authentication.
	unauthCases := []struct {
		method string
		path   string
		body   any
	}{
		{http.MethodGet, "/v1/me/checkpoints", nil},
		{http.MethodPut, "/v1/me/checkpoints/uc_one", map[string]any{"client_id": "uc_one", "name": map[string]any{"en": "X"}}},
		{http.MethodDelete, "/v1/me/checkpoints/uc_one", nil},
		{http.MethodPost, "/v1/me/checkpoints:sync", map[string]any{}},
	}
	for _, tc := range unauthCases {
		resp, _ := doJSON(t, anon, tc.method, baseURL+tc.path, tc.body, nil)
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("%s %s expected 401, got %d", tc.method, tc.path, resp.StatusCode)
		}
	}

	login := func(token string) map[string]string {
		t.Helper()
		resp, out := doJSON(t, anon, http.MethodPost, baseURL+"/v1/auth/google", map[string]any{"id_token": token}, nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("google login %s failed: %d (%v)", token, resp.StatusCode, out)
		}
		return map[string]string{"Authorization": "Bearer " + out["access_token"].(string)}
	}
	user1 := login("valid-google-token")
	user2 := login("google-user-2")

	// 2. PUT upsert (body includes client_id, matching the web client request shape).
	payload := map[string]any{
		"client_id":    "uc_private-1",
		"name":         map[string]any{"en": "Secret Camp Spot"},
		"province":     "PROVINCE_KAMPOT",
		"category":     "CHECKPOINT_CATEGORY_CAMPING",
		"location":     map[string]any{"lng": 104.05, "lat": 10.65},
		"safety_level": "SAFETY_LEVEL_CAUTION",
	}
	resp, created := doJSON(t, anon, http.MethodPut, baseURL+"/v1/me/checkpoints/uc_private-1", payload, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("upsert my checkpoint expected 200, got %d (%v)", resp.StatusCode, created)
	}
	cp1, ok := created["checkpoint"].(map[string]any)
	if !ok {
		t.Fatalf("missing checkpoint in upsert response: %v", created)
	}
	serverID, _ := cp1["id"].(string)
	if serverID == "" || cp1["client_id"] != "uc_private-1" {
		t.Fatalf("unexpected upsert response: %v", cp1)
	}
	if _, hasDeleted := cp1["deleted_at"]; hasDeleted {
		t.Fatalf("new personal checkpoint should not be deleted: %v", cp1)
	}

	// Idempotent retry keeps the same server id.
	payload["name"] = map[string]any{"en": "Secret Camp Spot Updated"}
	resp, updated := doJSON(t, anon, http.MethodPut, baseURL+"/v1/me/checkpoints/uc_private-1", payload, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("second upsert expected 200, got %d (%v)", resp.StatusCode, updated)
	}
	updatedCP := updated["checkpoint"].(map[string]any)
	if updatedCP["id"] != serverID {
		t.Fatalf("idempotent upsert changed server id: %v -> %v", serverID, updatedCP["id"])
	}

	// 3. Sync creates a second record and returns canonical list.
	resp, synced := doJSON(t, anon, http.MethodPost, baseURL+"/v1/me/checkpoints:sync", map[string]any{
		"changed": []any{map[string]any{
			"client_id":    "uc_private-2",
			"name":         map[string]any{"en": "Second Secret Spot"},
			"province":     "PROVINCE_KAMPOT",
			"category":     "CHECKPOINT_CATEGORY_VIEWPOINT",
			"location":     map[string]any{"lng": 104.10, "lat": 10.60},
			"safety_level": "SAFETY_LEVEL_SAFE",
		}},
		"deleted_client_ids": []string{},
	}, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("sync my checkpoints expected 200, got %d (%v)", resp.StatusCode, synced)
	}
	syncCPs, _ := synced["checkpoints"].([]any)
	if len(syncCPs) != 2 {
		t.Fatalf("expected 2 synced checkpoints, got %d (%v)", len(syncCPs), synced)
	}
	if synced["synced_at"] == nil || synced["synced_at"] == "" {
		t.Fatalf("expected synced_at timestamp: %v", synced)
	}

	// 4. List returns only the caller's records; pagination works.
	resp, listed := doJSON(t, anon, http.MethodGet, baseURL+"/v1/me/checkpoints?page_size=1", nil, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("list my checkpoints expected 200, got %d (%v)", resp.StatusCode, listed)
	}
	listedCPs, _ := listed["checkpoints"].([]any)
	if len(listedCPs) != 1 || listed["next_page_token"] == nil || listed["next_page_token"] == "" {
		t.Fatalf("expected paginated page of 1 with next_page_token: %v", listed)
	}

	// Another account never sees user 1's records.
	resp, otherList := doJSON(t, anon, http.MethodGet, baseURL+"/v1/me/checkpoints", nil, user2)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("user2 list expected 200, got %d (%v)", resp.StatusCode, otherList)
	}
	if cps, ok := otherList["checkpoints"].([]any); ok && len(cps) != 0 {
		t.Fatalf("user2 saw another account's checkpoints: %v", cps)
	}

	// 5. Private records never appear in public map bundle or public checkpoint list,
	// even when requested by their authenticated owner.
	resp, bundle := doJSON(t, anon, http.MethodGet, baseURL+"/v1/map-bundle", nil, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("map-bundle expected 200, got %d (%v)", resp.StatusCode, bundle)
	}
	if cps, ok := bundle["checkpoints"].([]any); ok && len(cps) != 0 {
		t.Fatalf("personal checkpoints leaked into /v1/map-bundle: %v", cps)
	}
	resp, pubList := doJSON(t, anon, http.MethodGet, baseURL+"/v1/checkpoints", nil, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("public checkpoints expected 200, got %d (%v)", resp.StatusCode, pubList)
	}
	if cps, ok := pubList["checkpoints"].([]any); ok && len(cps) != 0 {
		t.Fatalf("personal checkpoints leaked into /v1/checkpoints: %v", cps)
	}
	rawResp, err := anon.Get(baseURL + "/v1/map-bundle")
	if err != nil {
		t.Fatalf("raw map-bundle: %v", err)
	}
	rawBody, _ := io.ReadAll(rawResp.Body)
	_ = rawResp.Body.Close()
	if strings.Contains(string(rawBody), "Secret Camp Spot") {
		t.Fatalf("personal checkpoint name leaked into map-bundle body")
	}

	// 6. DELETE soft-deletes; next sync exposes tombstone and deleted_client_ids.
	resp, del := doJSON(t, anon, http.MethodDelete, baseURL+"/v1/me/checkpoints/uc_private-2", nil, user1)
	if resp.StatusCode != http.StatusOK || del["deleted"] != true {
		t.Fatalf("delete my checkpoint expected 200 deleted=true, got %d (%v)", resp.StatusCode, del)
	}
	resp, afterDelete := doJSON(t, anon, http.MethodPost, baseURL+"/v1/me/checkpoints:sync", map[string]any{}, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("sync after delete expected 200, got %d (%v)", resp.StatusCode, afterDelete)
	}
	deletedIDs, _ := afterDelete["deleted_client_ids"].([]any)
	if len(deletedIDs) != 1 || deletedIDs[0] != "uc_private-2" {
		t.Fatalf("expected deleted_client_ids=[uc_private-2], got %v", afterDelete["deleted_client_ids"])
	}
	tombstoneFound := false
	for _, rawCP := range afterDelete["checkpoints"].([]any) {
		cp := rawCP.(map[string]any)
		if cp["client_id"] == "uc_private-2" && cp["deleted_at"] != nil {
			tombstoneFound = true
		}
	}
	if !tombstoneFound {
		t.Fatalf("expected tombstone with deleted_at in sync response: %v", afterDelete)
	}

	// 7. User 2 cannot delete user 1's record.
	resp, crossDelete := doJSON(t, anon, http.MethodDelete, baseURL+"/v1/me/checkpoints/uc_private-1", nil, user2)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("cross-account delete should be a no-op 200, got %d (%v)", resp.StatusCode, crossDelete)
	}
	if crossDelete["deleted"] == true {
		t.Fatalf("user2 should not delete user1's checkpoint: %v", crossDelete)
	}
	resp, user1List := doJSON(t, anon, http.MethodGet, baseURL+"/v1/me/checkpoints", nil, user1)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("user1 list expected 200, got %d", resp.StatusCode)
	}
	user1CPs, _ := user1List["checkpoints"].([]any)
	if len(user1CPs) != 1 || user1CPs[0].(map[string]any)["client_id"] != "uc_private-1" {
		t.Fatalf("expected user1 to keep uc_private-1, got %v", user1List)
	}

	// 8. Invalid input maps to 400.
	resp, _ = doJSON(t, anon, http.MethodPut, baseURL+"/v1/me/checkpoints/uc_bad", map[string]any{
		"client_id":    "uc_bad",
		"name":         map[string]any{"en": "Outside"},
		"province":     "PROVINCE_KAMPOT",
		"category":     "CHECKPOINT_CATEGORY_ATTRACTION",
		"location":     map[string]any{"lng": 2.35, "lat": 48.85},
		"safety_level": "SAFETY_LEVEL_CAUTION",
	}, user1)
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid coordinates expected 400, got %d", resp.StatusCode)
	}
}
