package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/popularity"
)

func TestPopularFeedRankingAndActions(t *testing.T) {
	ctx := context.Background()
	cpSvc := checkpoint.NewService(checkpoint.NewMemoryRepository())
	popRepo := popularity.NewMemoryRepository()
	authSvc := auth.NewService(auth.NewMemoryRepository(), "test-secret-key-at-least-32-bytes!", 0, nil)

	cp1, err := cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:        domain.LocalizedText{EN: "Angkor Sunrise", KM: "ថ្ងៃរះអង្គរ"},
		Province:    "SIEM_REAP",
		Category:    "TEMPLE",
		Location:    domain.NewGeoJSONPoint(103.8669, 13.4125),
		SafetyLevel: "SAFE",
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create cp1: %v", err)
	}
	cp2, err := cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:        domain.LocalizedText{EN: "Phnom Kulen Waterfall", KM: "ទឹកជ្រោះភ្នំគូលែន"},
		Province:    "SIEM_REAP",
		Category:    "WATERFALL",
		Location:    domain.NewGeoJSONPoint(104.107, 13.568),
		SafetyLevel: "SAFE",
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create cp2: %v", err)
	}

	handler := handlePopularFeedHTTP(cpSvc, popRepo, authSvc)

	// Unauthenticated like must fail with 401
	unauthReq := httptest.NewRequest(http.MethodPost, "/v1/popular-feed/"+cp2.ID+"/like", nil)
	unauthRec := httptest.NewRecorder()
	handler(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated like, got %d", unauthRec.Code)
	}

	// Increment view + nav-start on cp2 so cp2 outranks cp1
	for range 3 {
		req := httptest.NewRequest(http.MethodPost, "/v1/popular-feed/"+cp2.ID+"/view", nil)
		rec := httptest.NewRecorder()
		handler(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 on view, got %d", rec.Code)
		}
	}
	navReq := httptest.NewRequest(http.MethodPost, "/v1/popular-feed/"+cp2.ID+"/nav-start", nil)
	navRec := httptest.NewRecorder()
	handler(navRec, navReq)
	if navRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on nav-start, got %d", navRec.Code)
	}

	// Fetch trending feed
	feedReq := httptest.NewRequest(http.MethodGet, "/v1/popular-feed?tab=trending&limit=10", nil)
	feedRec := httptest.NewRecorder()
	handler(feedRec, feedReq)
	if feedRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on feed, got %d", feedRec.Code)
	}

	var resp struct {
		Items []struct {
			Checkpoint struct {
				ID string `json:"id"`
			} `json:"checkpoint"`
			Stats popularFeedStats `json:"stats"`
		} `json:"items"`
		Total   int  `json:"total"`
		HasMore bool `json:"has_more"`
	}
	if err := json.NewDecoder(feedRec.Body).Decode(&resp); err != nil {
		t.Fatalf("decode feed response: %v", err)
	}
	if resp.Total != 2 || len(resp.Items) != 2 {
		t.Fatalf("expected 2 items, got total=%d len=%d", resp.Total, len(resp.Items))
	}
	if resp.Items[0].Checkpoint.ID != cp2.ID {
		t.Fatalf("expected cp2 (%s) to rank first, got %s", cp2.ID, resp.Items[0].Checkpoint.ID)
	}
	if resp.Items[0].Stats.ViewCount != 3 || resp.Items[0].Stats.NavStartCount != 1 {
		t.Fatalf("unexpected stats on cp2: %+v", resp.Items[0].Stats)
	}

	// Unauthenticated rate must fail with 401
	unauthRateReq := httptest.NewRequest(http.MethodPost, "/v1/popular-feed/"+cp2.ID+"/rate", bytes.NewBufferString(`{"score":5}`))
	unauthRateRec := httptest.NewRecorder()
	handler(unauthRateRec, unauthRateReq)
	if unauthRateRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated rate, got %d", unauthRateRec.Code)
	}

	// Authenticated user rates 4, then updates to 5
	authRes, err := authSvc.GuestSignIn(ctx, "Tester", "dev-rate-1", "127.0.0.1")
	if err != nil {
		t.Fatalf("guest sign-in: %v", err)
	}
	for _, wantScore := range []int{4, 5} {
		rateReq := httptest.NewRequest(http.MethodPost, "/v1/popular-feed/"+cp2.ID+"/rate", bytes.NewBufferString(`{"score":`+string(rune('0'+wantScore))+`}`))
		rateReq.Header.Set("Authorization", "Bearer "+authRes.AccessToken)
		rateRec := httptest.NewRecorder()
		handler(rateRec, rateReq)
		if rateRec.Code != http.StatusOK {
			t.Fatalf("expected 200 on rate, got %d: %s", rateRec.Code, rateRec.Body.String())
		}
	}

	if _, err := cpSvc.Confirm(ctx, cp2.ID, authRes.User.ID); err != nil {
		t.Fatalf("confirm cp2: %v", err)
	}

	getRatingReq := httptest.NewRequest(http.MethodGet, "/v1/popular-feed/"+cp2.ID+"/rating", nil)
	getRatingReq.Header.Set("Authorization", "Bearer "+authRes.AccessToken)
	getRatingRec := httptest.NewRecorder()
	handler(getRatingRec, getRatingReq)
	if getRatingRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on get rating, got %d", getRatingRec.Code)
	}
	var rBody struct {
		AverageRating float64 `json:"average_rating"`
		RatingCount   int64   `json:"rating_count"`
		UserRating    int     `json:"user_rating"`
		UserConfirmed bool    `json:"user_confirmed"`
	}
	if err := json.NewDecoder(getRatingRec.Body).Decode(&rBody); err != nil {
		t.Fatalf("decode rating: %v", err)
	}
	if rBody.AverageRating != 5 || rBody.RatingCount != 1 || rBody.UserRating != 5 || !rBody.UserConfirmed {
		t.Fatalf("unexpected rating result: %+v", rBody)
	}
	_ = cp1
}
