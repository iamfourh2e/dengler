package server

import (
	"encoding/json"
	"math"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/popularity"
	"google.golang.org/protobuf/encoding/protojson"
)

type popularFeedStats struct {
	ViewCount       int64    `json:"view_count"`
	LikeCount       int64    `json:"like_count"`
	NavStartCount   int64    `json:"nav_start_count"`
	ConfirmCount    int32    `json:"confirm_count"`
	IsLiked         bool     `json:"is_liked"`
	AverageRating   float64  `json:"average_rating"`
	RatingCount     int64    `json:"rating_count"`
	PopularityScore float64  `json:"popularity_score"`
	DistanceM       *float64 `json:"distance_m,omitempty"`
}

type popularFeedItem struct {
	Checkpoint json.RawMessage  `json:"checkpoint"`
	Stats      popularFeedStats `json:"stats"`
}

func handlePopularFeedHTTP(cpSvc *checkpoint.Service, popRepo popularity.Repository, authSvc *auth.Service) http.HandlerFunc {
	marshaler := protojson.MarshalOptions{UseProtoNames: true}

	return func(w http.ResponseWriter, r *http.Request) {
		rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/v1/popular-feed"), "/")

		// Collection endpoint: GET /v1/popular-feed
		if rest == "" {
			if r.Method != http.MethodGet {
				writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
				return
			}
			if cpSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "checkpoints unavailable")
				return
			}

			q := r.URL.Query()
			tab := strings.ToLower(strings.TrimSpace(q.Get("tab")))
			if tab == "" {
				tab = "trending"
			}
			province := strings.TrimSpace(q.Get("province"))
			category := strings.TrimSpace(q.Get("category"))

			cursor := 0
			if raw := strings.TrimSpace(q.Get("cursor")); raw != "" {
				if n, err := strconv.Atoi(raw); err == nil && n >= 0 {
					cursor = n
				}
			}
			limit := 10
			if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
				if n, err := strconv.Atoi(raw); err == nil && n > 0 {
					limit = min(n, 30)
				}
			}

			var userLat, userLng float64
			hasUserCoords := false
			if latStr, lngStr := strings.TrimSpace(q.Get("lat")), strings.TrimSpace(q.Get("lng")); latStr != "" && lngStr != "" {
				if lat, err1 := strconv.ParseFloat(latStr, 64); err1 == nil {
					if lng, err2 := strconv.ParseFloat(lngStr, 64); err2 == nil {
						userLat = lat
						userLng = lng
						hasUserCoords = true
					}
				}
			}

			currentUserID := ""
			if authSvc != nil {
				if p, status, _ := requireAuthHTTP(r, authSvc); status == http.StatusOK && p != nil {
					currentUserID = p.UserID
				}
			}

			list, _, _, err := cpSvc.List(r.Context(), checkpoint.ListFilter{
				Province:           province,
				Category:           category,
				IncludeUnpublished: false,
				PageSize:           300,
			}, "")
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to load popular feed")
				return
			}

			ids := make([]string, 0, len(list))
			for _, cp := range list {
				ids = append(ids, cp.ID)
			}
			engMap, err := popRepo.GetMap(r.Context(), ids)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to load engagement stats")
				return
			}

			now := time.Now().UTC()
			type scoredCheckpoint struct {
				cp    *checkpoint.Checkpoint
				stats popularFeedStats
			}
			scored := make([]scoredCheckpoint, 0, len(list))
			for _, cp := range list {
				eng := engMap[cp.ID]
				var viewCount, likeCount, navCount, ratingCount int64
				var avgRating float64
				isLiked := false
				if eng != nil {
					viewCount = eng.ViewCount
					likeCount = eng.LikeCount
					navCount = eng.NavStartCount
					ratingCount = eng.RatingCount
					avgRating = eng.AverageRating()
					if currentUserID != "" {
						isLiked = slices.Contains(eng.LikedUserIDs, currentUserID)
					}
				}

				ageHours := math.Max(0, now.Sub(cp.UpdatedAt).Hours())
				rawEngagement := float64(viewCount)*1.0 +
					float64(likeCount)*3.0 +
					float64(cp.Safety.ConfirmCount)*4.0 +
					float64(navCount)*6.0 +
					float64(len(cp.Photos))*2.5
				if rawEngagement <= 0 {
					rawEngagement = 1.0
				}
				score := rawEngagement / math.Pow(ageHours+2.0, 0.25)

				var distPtr *float64
				if hasUserCoords {
					d := haversineMeters(userLat, userLng, cp.Location.Lat(), cp.Location.Lng())
					distPtr = &d
				}

				scored = append(scored, scoredCheckpoint{
					cp: cp,
					stats: popularFeedStats{
						ViewCount:       viewCount,
						LikeCount:       likeCount,
						NavStartCount:   navCount,
						ConfirmCount:    cp.Safety.ConfirmCount,
						IsLiked:         isLiked,
						AverageRating:   avgRating,
						RatingCount:     ratingCount,
						PopularityScore: math.Round(score*100) / 100,
						DistanceM:       distPtr,
					},
				})
			}

			sort.SliceStable(scored, func(i, j int) bool {
				a, b := scored[i], scored[j]
				if tab == "nearby" && a.stats.DistanceM != nil && b.stats.DistanceM != nil {
					if math.Abs(*a.stats.DistanceM-*b.stats.DistanceM) > 150 {
						return *a.stats.DistanceM < *b.stats.DistanceM
					}
				}
				if a.stats.PopularityScore != b.stats.PopularityScore {
					return a.stats.PopularityScore > b.stats.PopularityScore
				}
				aPhotos := len(a.cp.Photos) > 0
				bPhotos := len(b.cp.Photos) > 0
				if aPhotos != bPhotos {
					return aPhotos
				}
				return a.cp.UpdatedAt.After(b.cp.UpdatedAt)
			})

			total := len(scored)
			start := min(cursor, total)
			end := min(start+limit, total)
			page := scored[start:end]

			items := make([]popularFeedItem, 0, len(page))
			for _, s := range page {
				rawCP, err := marshaler.Marshal(s.cp.ToProto(now))
				if err != nil {
					continue
				}
				items = append(items, popularFeedItem{
					Checkpoint: rawCP,
					Stats:      s.stats,
				})
			}

			nextCursor := ""
			hasMore := end < total
			if hasMore {
				nextCursor = strconv.Itoa(end)
			}

			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items":       items,
				"next_cursor": nextCursor,
				"has_more":    hasMore,
				"total":       total,
			})
			return
		}

		// Action endpoints: GET /v1/popular-feed/{checkpoint_id}/rating, POST /v1/popular-feed/{checkpoint_id}/{view|like|nav-start|rate}
		parts := strings.Split(rest, "/")
		if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			writeJSONError(w, http.StatusBadRequest, "invalid popular feed path")
			return
		}
		checkpointID := parts[0]
		action := parts[1]

		if action == "rating" {
			if r.Method != http.MethodGet {
				writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
				return
			}
			var cp *checkpoint.Checkpoint
			if cpSvc != nil {
				loaded, err := cpSvc.GetByID(r.Context(), checkpointID, false)
				if err != nil {
					writeJSONError(w, http.StatusNotFound, "checkpoint not found")
					return
				}
				cp = loaded
			}
			currentUserID := ""
			if authSvc != nil {
				if p, status, _ := requireAuthHTTP(r, authSvc); status == http.StatusOK && p != nil {
					currentUserID = p.UserID
				}
			}
			userConfirmed := currentUserID != "" && cp != nil && slices.Contains(cp.Safety.ConfirmedByUserIDs, currentUserID)
			engMap, err := popRepo.GetMap(r.Context(), []string{checkpointID})
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to load rating")
				return
			}
			eng := engMap[checkpointID]
			var count int64
			if eng != nil {
				count = eng.RatingCount
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"average_rating": eng.AverageRating(),
				"rating_count":   count,
				"user_rating":    eng.UserScore(currentUserID),
				"user_confirmed": userConfirmed,
			})
			return
		}

		if r.Method != http.MethodPost {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}

		if cpSvc != nil {
			if _, err := cpSvc.GetByID(r.Context(), checkpointID, false); err != nil {
				writeJSONError(w, http.StatusNotFound, "checkpoint not found")
				return
			}
		}

		switch action {
		case "view":
			eng, err := popRepo.IncrementView(r.Context(), checkpointID)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to record view")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"view_count":      eng.ViewCount,
				"like_count":      eng.LikeCount,
				"nav_start_count": eng.NavStartCount,
			})
		case "nav-start":
			eng, err := popRepo.IncrementNavStart(r.Context(), checkpointID)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to record navigation start")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"view_count":      eng.ViewCount,
				"like_count":      eng.LikeCount,
				"nav_start_count": eng.NavStartCount,
			})
		case "rate":
			if authSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "auth unavailable")
				return
			}
			p, status, msg := requireAuthHTTP(r, authSvc)
			if status != http.StatusOK {
				writeJSONError(w, status, msg)
				return
			}
			var body struct {
				Score int `json:"score"`
			}
			if err := decodeJSONBody(w, r, &body); err != nil || body.Score < 1 || body.Score > 5 {
				writeJSONError(w, http.StatusBadRequest, "score must be an integer between 1 and 5")
				return
			}
			eng, err := popRepo.SetRating(r.Context(), checkpointID, p.UserID, body.Score)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to save rating")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"average_rating": eng.AverageRating(),
				"rating_count":   eng.RatingCount,
				"user_rating":    eng.UserScore(p.UserID),
			})
		case "like":
			if authSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "auth unavailable")
				return
			}
			p, status, msg := requireAuthHTTP(r, authSvc)
			if status != http.StatusOK {
				writeJSONError(w, status, msg)
				return
			}
			liked, eng, err := popRepo.ToggleLike(r.Context(), checkpointID, p.UserID)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to toggle like")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"liked":      liked,
				"like_count": eng.LikeCount,
			})
		default:
			writeJSONError(w, http.StatusNotFound, "unknown popular feed action")
		}
	}
}

func haversineMeters(lat1, lng1, lat2, lng2 float64) float64 {
	const earthRadiusM = 6371000.0
	toRad := math.Pi / 180.0
	dLat := (lat2 - lat1) * toRad
	dLng := (lng2 - lng1) * toRad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*toRad)*math.Cos(lat2*toRad)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return earthRadiusM * 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}
