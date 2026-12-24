package server

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	googleHostRe        = regexp.MustCompile(`^(?:www\.|maps\.)?google\.[a-z.]{2,10}$`)
	maps3d4dRe          = regexp.MustCompile(`!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)`)
	mapsAtLatLngRe      = regexp.MustCompile(`@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)`)
	mapsSearchLatLngRe  = regexp.MustCompile(`/maps/(?:search|place)/(-?\d+(?:\.\d+)?),(?:\+|%20|\s)*(-?\d+(?:\.\d+)?)`)
	mapsCenterEncodedRe = regexp.MustCompile(`(?:center|ll|q|query)=(-?\d+(?:\.\d+)?)(?:,|%2C|\s+)(-?\d+(?:\.\d+)?)`)
	directLatLngRe      = regexp.MustCompile(`^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$`)
)

type mapsResolveResult struct {
	ResolvedURL string  `json:"resolved_url"`
	Lat         float64 `json:"lat"`
	Lng         float64 `json:"lng"`
	expiresAt   time.Time
}

func isAllowedMapsHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "maps.app.goo.gl" || h == "goo.gl" || h == "consent.google.com" {
		return true
	}
	return googleHostRe.MatchString(h)
}

func isValidLatLng(lat, lng float64) bool {
	if lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		return false
	}
	return !(lat == 0 && lng == 0)
}

func parseCoordPair(latStr, lngStr string) (float64, float64, bool) {
	lat, err1 := strconv.ParseFloat(strings.TrimSpace(latStr), 64)
	lng, err2 := strconv.ParseFloat(strings.TrimSpace(lngStr), 64)
	if err1 != nil || err2 != nil || !isValidLatLng(lat, lng) {
		return 0, 0, false
	}
	return lat, lng, true
}

func extractCoordsFromMapsURL(rawURL string) (float64, float64, bool) {
	if m := directLatLngRe.FindStringSubmatch(rawURL); len(m) == 3 {
		if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
			return lat, lng, true
		}
	}

	if m := maps3d4dRe.FindStringSubmatch(rawURL); len(m) == 3 {
		if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
			return lat, lng, true
		}
	}

	if parsed, err := url.Parse(rawURL); err == nil {
		q := parsed.Query()
		for _, key := range []string{"q", "ll", "query", "center", "destination", "sll"} {
			if val := q.Get(key); val != "" {
				if m := directLatLngRe.FindStringSubmatch(val); len(m) == 3 {
					if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
						return lat, lng, true
					}
				}
			}
		}
	}

	if m := mapsSearchLatLngRe.FindStringSubmatch(rawURL); len(m) == 3 {
		if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
			return lat, lng, true
		}
	}

	if m := mapsAtLatLngRe.FindStringSubmatch(rawURL); len(m) == 3 {
		if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
			return lat, lng, true
		}
	}

	return 0, 0, false
}

func extractCoordsFromMapsHTML(body string) (float64, float64, bool) {
	for _, re := range []*regexp.Regexp{maps3d4dRe, mapsCenterEncodedRe, mapsAtLatLngRe} {
		if m := re.FindStringSubmatch(body); len(m) == 3 {
			if lat, lng, ok := parseCoordPair(m[1], m[2]); ok {
				return lat, lng, true
			}
		}
	}
	return 0, 0, false
}

func handleMapsResolveHTTP() http.HandlerFunc {
	var cacheMu sync.RWMutex
	cache := make(map[string]mapsResolveResult)

	client := &http.Client{
		Timeout: 8 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 8 {
				return http.ErrUseLastResponse
			}
			if !isAllowedMapsHost(req.URL.Hostname()) {
				return errors.New("disallowed redirect host")
			}
			return nil
		},
	}

	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}

		rawInput := strings.TrimSpace(r.URL.Query().Get("url"))
		if rawInput == "" {
			writeJSONError(w, http.StatusBadRequest, "url or coordinates required")
			return
		}

		if lat, lng, ok := extractCoordsFromMapsURL(rawInput); ok {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(mapsResolveResult{
				ResolvedURL: rawInput,
				Lat:         lat,
				Lng:         lng,
			})
			return
		}

		parsed, err := url.Parse(rawInput)
		port := ""
		if parsed != nil {
			port = parsed.Port()
		}
		validPort := port == "" || port == "80" || port == "443"
		if err != nil || parsed == nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || !validPort || !isAllowedMapsHost(parsed.Hostname()) {
			writeJSONError(w, http.StatusBadRequest, "valid Google Maps share URL or lat, lng coordinates required")
			return
		}

		cacheMu.RLock()
		if entry, ok := cache[rawInput]; ok && time.Now().Before(entry.expiresAt) {
			cacheMu.RUnlock()
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(entry)
			return
		}
		cacheMu.RUnlock()

		req, reqErr := http.NewRequestWithContext(r.Context(), http.MethodGet, rawInput, nil)
		if reqErr != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid url")
			return
		}
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
		req.Header.Set("Accept", "text/html,application/xhtml+xml")

		resp, doErr := client.Do(req)
		if doErr != nil {
			writeJSONError(w, http.StatusBadGateway, "failed to resolve Google Maps link")
			return
		}
		defer resp.Body.Close()

		finalURL := rawInput
		if resp.Request != nil && resp.Request.URL != nil {
			finalURL = resp.Request.URL.String()
		}

		lat, lng, ok := extractCoordsFromMapsURL(finalURL)
		if !ok {
			if rawBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 512*1024)); readErr == nil {
				lat, lng, ok = extractCoordsFromMapsHTML(string(rawBody))
			}
		}
		if !ok {
			writeJSONError(w, http.StatusUnprocessableEntity, "could not extract coordinates from Google Maps link")
			return
		}

		result := mapsResolveResult{
			ResolvedURL: finalURL,
			Lat:         lat,
			Lng:         lng,
			expiresAt:   time.Now().Add(1 * time.Hour),
		}

		cacheMu.Lock()
		const maxMapsCacheEntries = 500
		if len(cache) >= maxMapsCacheEntries {
			now := time.Now()
			for k, v := range cache {
				if now.After(v.expiresAt) {
					delete(cache, k)
				}
			}
			if len(cache) >= maxMapsCacheEntries {
				for k := range cache {
					delete(cache, k)
					break
				}
			}
		}
		cache[rawInput] = result
		cacheMu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(result)
	}
}

