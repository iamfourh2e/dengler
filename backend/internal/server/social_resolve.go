package server

import (
	"encoding/json"
	"errors"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

var (
	fbShareCanonicalRe = regexp.MustCompile(`^https?://(?:www\.|web\.|m\.)?facebook\.com/([^?#]+/videos/\d+|reel/\d+|watch/?\?v=\d+)`)
	ttVideoIDRe        = regexp.MustCompile(`/video/(\d+)`)
	ogMetaRe           = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["'](og:(?:url|title|image|video(?::secure_url)?))["'][^>]+content=["']([^"']+)["']`)
	ogMetaRevRe        = regexp.MustCompile(`(?is)<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](og:(?:url|title|image|video(?::secure_url)?))["']`)
	canonicalLinkRe    = regexp.MustCompile(`(?is)<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']`)
)

type socialResolveResult struct {
	ResolvedURL  string `json:"resolved_url"`
	EmbedURL     string `json:"embed_url"`
	VideoURL     string `json:"video_url,omitempty"`
	ThumbnailURL string `json:"thumbnail_url,omitempty"`
	Title        string `json:"title,omitempty"`
	expiresAt    time.Time
}

func isAllowedSocialHost(host string) bool {
	h := strings.ToLower(strings.TrimPrefix(host, "www."))
	switch h {
	case "facebook.com", "web.facebook.com", "m.facebook.com", "fb.watch",
		"tiktok.com", "m.tiktok.com", "vt.tiktok.com", "vm.tiktok.com":
		return true
	default:
		return false
	}
}

func buildSocialEmbedURL(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	host := strings.ToLower(strings.TrimPrefix(u.Hostname(), "www."))
	if host == "facebook.com" || host == "web.facebook.com" || host == "m.facebook.com" || host == "fb.watch" {
		canonical := strings.Replace(rawURL, "web.facebook.com", "www.facebook.com", 1)
		canonical = strings.Replace(canonical, "m.facebook.com", "www.facebook.com", 1)
		if parsed, pErr := url.Parse(canonical); pErr == nil {
			v := parsed.Query().Get("v")
			parsed.RawQuery = ""
			if v != "" {
				q := parsed.Query()
				q.Set("v", v)
				parsed.RawQuery = q.Encode()
			}
			canonical = parsed.String()
		}
		// Only embed when we have a real canonical video/reel/watch URL;
		// /share/v/ URLs always show "Video unavailable" inside plugins/video.php.
		if fbShareCanonicalRe.MatchString(canonical) {
			return "https://www.facebook.com/plugins/video.php?href=" + url.QueryEscape(canonical) + "&show_text=false&width=360"
		}
		return ""
	}
	if host == "tiktok.com" || host == "m.tiktok.com" {
		if m := ttVideoIDRe.FindStringSubmatch(u.Path); len(m) == 2 {
			return "https://www.tiktok.com/embed/v2/" + m[1]
		}
	}
	return ""
}

func extractSocialMeta(body string) (ogURL, title, imageURL, videoURL string) {
	apply := func(prop, val string) {
		val = html.UnescapeString(strings.TrimSpace(val))
		if val == "" {
			return
		}
		switch strings.ToLower(prop) {
		case "og:url":
			if ogURL == "" {
				ogURL = val
			}
		case "og:title":
			if title == "" {
				title = val
			}
		case "og:image":
			if imageURL == "" && (strings.HasPrefix(val, "https://") || strings.HasPrefix(val, "http://")) {
				imageURL = val
			}
		case "og:video", "og:video:secure_url":
			if videoURL == "" && (strings.HasPrefix(val, "https://") || strings.HasPrefix(val, "http://")) {
				videoURL = val
			}
		}
	}

	for _, m := range ogMetaRe.FindAllStringSubmatch(body, -1) {
		apply(m[1], m[2])
	}
	for _, m := range ogMetaRevRe.FindAllStringSubmatch(body, -1) {
		apply(m[2], m[1])
	}
	if ogURL == "" {
		if m := canonicalLinkRe.FindStringSubmatch(body); len(m) == 2 {
			ogURL = html.UnescapeString(strings.TrimSpace(m[1]))
		}
	}
	return ogURL, title, imageURL, videoURL
}

func handleSocialResolveHTTP() http.HandlerFunc {
	var cacheMu sync.RWMutex
	cache := make(map[string]socialResolveResult)

	client := &http.Client{
		Timeout: 6 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 6 {
				return http.ErrUseLastResponse
			}
			if !isAllowedSocialHost(req.URL.Hostname()) {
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
		rawURL := strings.TrimSpace(r.URL.Query().Get("url"))
		parsed, err := url.Parse(rawURL)
		port := parsed.Port()
		validPort := port == "" || port == "80" || port == "443"
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || !validPort || !isAllowedSocialHost(parsed.Hostname()) {
			writeJSONError(w, http.StatusBadRequest, "valid facebook or tiktok url required")
			return
		}

		cacheMu.RLock()
		if entry, ok := cache[rawURL]; ok && time.Now().Before(entry.expiresAt) {
			cacheMu.RUnlock()
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(entry)
			return
		}
		cacheMu.RUnlock()

		target := strings.Replace(rawURL, "web.facebook.com", "www.facebook.com", 1)
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid url")
			return
		}
		req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; DenglerBot/1.0; +https://dengler.app)")
		req.Header.Set("Accept", "text/html,application/xhtml+xml")

		finalURL := target
		var title, imageURL, videoURL string
		if resp, doErr := client.Do(req); doErr == nil {
			if resp.Request != nil && resp.Request.URL != nil {
				finalURL = resp.Request.URL.String()
			}
			if rawBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 256*1024)); readErr == nil {
				ogURL, ogTitle, ogImage, ogVideo := extractSocialMeta(string(rawBody))
				if ogURL != "" && !strings.Contains(ogURL, "/login") && fbShareCanonicalRe.MatchString(ogURL) {
					finalURL = ogURL
				}
				title = ogTitle
				imageURL = ogImage
				videoURL = ogVideo
			}
			_ = resp.Body.Close()
		}

		result := socialResolveResult{
			ResolvedURL:  finalURL,
			EmbedURL:     buildSocialEmbedURL(finalURL),
			VideoURL:     videoURL,
			ThumbnailURL: imageURL,
			Title:        title,
			expiresAt:    time.Now().Add(30 * time.Minute),
		}

		cacheMu.Lock()
		const maxSocialCacheEntries = 500
		if len(cache) >= maxSocialCacheEntries {
			now := time.Now()
			for k, v := range cache {
				if now.After(v.expiresAt) {
					delete(cache, k)
				}
			}
			// If still at capacity, evict an arbitrary entry to keep memory strictly bounded.
			if len(cache) >= maxSocialCacheEntries {
				for k := range cache {
					delete(cache, k)
					break
				}
			}
		}
		cache[rawURL] = result
		cacheMu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(result)
	}
}
