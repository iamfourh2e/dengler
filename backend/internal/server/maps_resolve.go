package server

import (
	"encoding/json"
	"errors"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

var (
	googleHostRe        = regexp.MustCompile(`^(?:www\.|maps\.)?google\.[a-z.]{2,10}$`)
	maps3d4dRe          = regexp.MustCompile(`!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)`)
	mapsAtLatLngRe      = regexp.MustCompile(`@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)`)
	mapsSearchLatLngRe  = regexp.MustCompile(`/maps/(?:search|place)/(-?\d+(?:\.\d+)?),(?:\+|%20|\s)*(-?\d+(?:\.\d+)?)`)
	mapsPlaceSegmentRe  = regexp.MustCompile(`/maps/place/([^/@?#]+)`)
	mapsCenterEncodedRe = regexp.MustCompile(`(?:center|ll|q|query)=(-?\d+(?:\.\d+)?)(?:,|%2C|\s+)(-?\d+(?:\.\d+)?)`)
	directLatLngRe      = regexp.MustCompile(`^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$`)
	mapsTitleTagRe      = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	mapsDescMetaRe      = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["']og:description["'][^>]+content=["']([^"']+)["']`)
	mapsDescMetaRevRe   = regexp.MustCompile(`(?is)<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:description["']`)
)

type mapsResolveResult struct {
	ResolvedURL string    `json:"resolved_url"`
	Lat         float64   `json:"lat"`
	Lng         float64   `json:"lng"`
	PlaceName   string    `json:"place_name,omitempty"`
	NameEn      string    `json:"name_en,omitempty"`
	NameKm      string    `json:"name_km,omitempty"`
	ImageURL    string    `json:"image_url,omitempty"`
	ImageURLs   []string  `json:"image_urls,omitempty"`
	Description string    `json:"description,omitempty"`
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

func containsKhmer(s string) bool {
	for _, r := range s {
		if unicode.In(r, unicode.Khmer) || (r >= 0x1780 && r <= 0x17FF) {
			return true
		}
	}
	return false
}

func containsLatin(s string) bool {
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') {
			return true
		}
	}
	return false
}

func cleanGooglePlaceTitle(raw string) string {
	s := strings.TrimSpace(html.UnescapeString(raw))
	if s == "" || strings.EqualFold(s, "Google Maps") || s == "Google ផែនទី" {
		return ""
	}
	if idx := strings.Index(s, " · "); idx > 0 {
		s = strings.TrimSpace(s[:idx])
	}
	s = strings.TrimSuffix(s, " - Google Maps")
	s = strings.TrimSuffix(s, " – Google Maps")
	s = strings.TrimSpace(s)
	if directLatLngRe.MatchString(s) {
		return ""
	}
	return s
}

func splitBilingualPlaceName(raw string) (placeName, nameEn, nameKm string) {
	cleaned := cleanGooglePlaceTitle(raw)
	if cleaned == "" {
		return "", "", ""
	}
	placeName = cleaned

	var parts []string
	for _, sep := range []string{"|", "｜"} {
		if strings.Contains(cleaned, sep) {
			for _, p := range strings.Split(cleaned, sep) {
				if trimmed := strings.TrimSpace(p); trimmed != "" {
					parts = append(parts, trimmed)
				}
			}
			break
		}
	}
	if len(parts) == 0 && containsKhmer(cleaned) && containsLatin(cleaned) {
		for _, sep := range []string{" / ", " - ", " – ", " • "} {
			if strings.Contains(cleaned, sep) {
				for _, p := range strings.Split(cleaned, sep) {
					if trimmed := strings.TrimSpace(p); trimmed != "" {
						parts = append(parts, trimmed)
					}
				}
				break
			}
		}
	}
	if len(parts) <= 1 {
		if containsKhmer(cleaned) && !containsLatin(cleaned) {
			return cleaned, cleaned, cleaned
		}
		return cleaned, cleaned, ""
	}

	var enParts, kmParts []string
	for _, part := range parts {
		hasKm := containsKhmer(part)
		hasLat := containsLatin(part)
		if hasKm && !hasLat {
			kmParts = append(kmParts, part)
		} else if hasLat && !hasKm {
			enParts = append(enParts, part)
		} else if hasKm {
			kmParts = append(kmParts, part)
		} else {
			enParts = append(enParts, part)
		}
	}
	nameEn = strings.TrimSpace(strings.Join(enParts, " · "))
	nameKm = strings.TrimSpace(strings.Join(kmParts, " · "))
	if nameEn == "" {
		nameEn = cleaned
	}
	return cleaned, nameEn, nameKm
}

func extractPlaceNameFromMapsURL(rawURL string) string {
	if m := mapsPlaceSegmentRe.FindStringSubmatch(rawURL); len(m) == 2 {
		decoded, err := url.QueryUnescape(m[1])
		if err != nil {
			decoded, _ = url.PathUnescape(m[1])
		}
		if cleaned := cleanGooglePlaceTitle(decoded); cleaned != "" {
			return cleaned
		}
	}
	if parsed, err := url.Parse(rawURL); err == nil {
		for _, key := range []string{"q", "query"} {
			if v := strings.TrimSpace(parsed.Query().Get(key)); v != "" {
				if cleaned := cleanGooglePlaceTitle(v); cleaned != "" {
					return cleaned
				}
			}
		}
	}
	return ""
}

func isValidGooglePlacePhotoURL(raw string) bool {
	u := strings.ToLower(strings.TrimSpace(raw))
	if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "http://") {
		return false
	}
	for _, blocked := range []string{
		"maps.google.com/maps/api/staticmap",
		"/staticmap?",
		"default-user",
		"google_logo",
		"streetviewpixels-pa.googleapis.com",
		"gstatic.com/images/branding",
		"maps.gstatic.com/",
	} {
		if strings.Contains(u, blocked) {
			return false
		}
	}
	return true
}

func extractGoogleMapsHTMLMeta(body, fallbackURL string) (placeName, imageURL, description string) {
	_, ogTitle, ogImage, _ := extractSocialMeta(body)
	if m := mapsDescMetaRe.FindStringSubmatch(body); len(m) == 2 {
		description = strings.TrimSpace(html.UnescapeString(m[1]))
	} else if m := mapsDescMetaRevRe.FindStringSubmatch(body); len(m) == 2 {
		description = strings.TrimSpace(html.UnescapeString(m[1]))
	}

	placeName = cleanGooglePlaceTitle(ogTitle)
	if placeName == "" {
		if m := mapsTitleTagRe.FindStringSubmatch(body); len(m) == 2 {
			placeName = cleanGooglePlaceTitle(m[1])
		}
	}
	if placeName == "" {
		placeName = extractPlaceNameFromMapsURL(fallbackURL)
	}
	if isValidGooglePlacePhotoURL(ogImage) {
		imageURL = ogImage
	}
	return placeName, imageURL, description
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

		inlineLat, inlineLng, inlineCoordsOK := extractCoordsFromMapsURL(rawInput)
		inlinePlaceName := extractPlaceNameFromMapsURL(rawInput)

		parsed, err := url.Parse(rawInput)
		port := ""
		if parsed != nil {
			port = parsed.Port()
		}
		validPort := port == "" || port == "80" || port == "443"
		isAllowedURL := err == nil && parsed != nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && validPort && isAllowedMapsHost(parsed.Hostname())

		if !isAllowedURL {
			if inlineCoordsOK {
				pn, en, km := splitBilingualPlaceName(inlinePlaceName)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(mapsResolveResult{
					ResolvedURL: rawInput,
					Lat:         inlineLat,
					Lng:         inlineLng,
					PlaceName:   pn,
					NameEn:      en,
					NameKm:      km,
				})
				return
			}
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
			if inlineCoordsOK {
				pn, en, km := splitBilingualPlaceName(inlinePlaceName)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(mapsResolveResult{
					ResolvedURL: rawInput,
					Lat:         inlineLat,
					Lng:         inlineLng,
					PlaceName:   pn,
					NameEn:      en,
					NameKm:      km,
				})
				return
			}
			writeJSONError(w, http.StatusBadRequest, "invalid url")
			return
		}
		// Link-preview crawler UA lets Google Maps return rich place og:title, og:image, and og:description meta tags.
		req.Header.Set("User-Agent", "WhatsApp/2.23.20.0")
		req.Header.Set("Accept", "text/html,application/xhtml+xml")

		resp, doErr := client.Do(req)
		if doErr != nil {
			if inlineCoordsOK {
				pn, en, km := splitBilingualPlaceName(inlinePlaceName)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(mapsResolveResult{
					ResolvedURL: rawInput,
					Lat:         inlineLat,
					Lng:         inlineLng,
					PlaceName:   pn,
					NameEn:      en,
					NameKm:      km,
				})
				return
			}
			writeJSONError(w, http.StatusBadGateway, "failed to resolve Google Maps link")
			return
		}
		defer resp.Body.Close()

		finalURL := rawInput
		if resp.Request != nil && resp.Request.URL != nil {
			finalURL = resp.Request.URL.String()
		}

		lat, lng, ok := extractCoordsFromMapsURL(finalURL)
		if !ok && inlineCoordsOK {
			lat, lng, ok = inlineLat, inlineLng, true
		}

		rawBodyBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		bodyStr := ""
		if readErr == nil {
			bodyStr = string(rawBodyBytes)
		}

		if !ok && bodyStr != "" {
			lat, lng, ok = extractCoordsFromMapsHTML(bodyStr)
		}
		if !ok {
			writeJSONError(w, http.StatusUnprocessableEntity, "could not extract coordinates from Google Maps link")
			return
		}

		rawPlaceName, imageURL, desc := extractGoogleMapsHTMLMeta(bodyStr, finalURL)
		if rawPlaceName == "" {
			rawPlaceName = inlinePlaceName
		}
		pn, en, km := splitBilingualPlaceName(rawPlaceName)
		var imageURLs []string
		if imageURL != "" {
			imageURLs = []string{imageURL}
		}

		result := mapsResolveResult{
			ResolvedURL: finalURL,
			Lat:         lat,
			Lng:         lng,
			PlaceName:   pn,
			NameEn:      en,
			NameKm:      km,
			ImageURL:    imageURL,
			ImageURLs:   imageURLs,
			Description: desc,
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

