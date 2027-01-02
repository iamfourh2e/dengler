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
	fbShareCanonicalRe = regexp.MustCompile(`^https?://(?:www\.|web\.|m\.)?facebook\.com/([^?#]+/videos/\d+|reel/\d+|reels/\d+|watch/?\?v=\d+)`)
	ttVideoIDRe        = regexp.MustCompile(`/(?:video|photo)/(\d{6,})`)
	ytVideoIDRe        = regexp.MustCompile(`^[a-zA-Z0-9_-]{6,}$`)
	ogMetaRe           = regexp.MustCompile(`(?is)<meta[^>]+(?:property|name)=["'](og:(?:url|title|image|video(?::secure_url)?))["'][^>]+content=["']([^"']+)["']`)
	ogMetaRevRe        = regexp.MustCompile(`(?is)<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](og:(?:url|title|image|video(?::secure_url)?))["']`)
	canonicalLinkRe    = regexp.MustCompile(`(?is)<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']`)
)

type socialResolveResult struct {
	ResolvedURL  string `json:"resolved_url"`
	EmbedURL     string `json:"embed_url"`
	Playable     bool   `json:"playable"`
	Reason       string `json:"reason,omitempty"`
	VideoURL     string `json:"video_url,omitempty"`
	ThumbnailURL string `json:"thumbnail_url,omitempty"`
	Title        string `json:"title,omitempty"`
	expiresAt    time.Time
}

func isAllowedSocialHost(host string) bool {
	h := strings.ToLower(strings.TrimPrefix(host, "www."))
	switch h {
	case "facebook.com", "web.facebook.com", "m.facebook.com", "fb.watch", "fb.com", "m.fb.com",
		"tiktok.com", "m.tiktok.com", "vt.tiktok.com", "vm.tiktok.com",
		"youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com":
		return true
	default:
		return false
	}
}

func isYouTubeHost(host string) bool {
	h := strings.ToLower(strings.TrimPrefix(host, "www."))
	switch h {
	case "youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com":
		return true
	default:
		return false
	}
}

func extractYouTubeID(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	host := strings.ToLower(strings.TrimPrefix(u.Hostname(), "www."))
	if host == "youtu.be" {
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) > 0 && ytVideoIDRe.MatchString(parts[0]) {
			return parts[0]
		}
		return ""
	}
	if host == "youtube.com" || host == "m.youtube.com" || host == "youtube-nocookie.com" {
		if v := u.Query().Get("v"); ytVideoIDRe.MatchString(v) {
			return v
		}
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) >= 2 {
			switch parts[0] {
			case "shorts", "embed", "live", "v":
				if ytVideoIDRe.MatchString(parts[1]) {
					return parts[1]
				}
			}
		}
	}
	return ""
}

func buildSocialEmbedURL(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	host := strings.ToLower(strings.TrimPrefix(u.Hostname(), "www."))
	if isYouTubeHost(host) {
		if id := extractYouTubeID(rawURL); id != "" {
			return "https://www.youtube-nocookie.com/embed/" + url.PathEscape(id)
		}
		return ""
	}
	if host == "facebook.com" || host == "web.facebook.com" || host == "m.facebook.com" || host == "fb.watch" {
		canonical := strings.Replace(rawURL, "web.facebook.com", "www.facebook.com", 1)
		canonical = strings.Replace(canonical, "m.facebook.com", "www.facebook.com", 1)
		canonical = strings.Replace(canonical, "/reels/", "/reel/", 1)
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
			return "https://www.tiktok.com/player/v1/" + m[1]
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

func resolveYouTubeOEmbed(client *http.Client, req *http.Request, videoID string) socialResolveResult {
	watchURL := "https://www.youtube.com/watch?v=" + url.QueryEscape(videoID)
	oembedURL := "https://www.youtube.com/oembed?url=" + url.QueryEscape(watchURL) + "&format=json"
	out := socialResolveResult{
		ResolvedURL: watchURL,
		EmbedURL:    "https://www.youtube-nocookie.com/embed/" + url.PathEscape(videoID),
		Playable:    true,
		expiresAt:   time.Now().Add(30 * time.Minute),
	}
	oReq, err := http.NewRequestWithContext(req.Context(), http.MethodGet, oembedURL, nil)
	if err != nil {
		return out
	}
	resp, doErr := client.Do(oReq)
	if doErr != nil {
		// Upstream unreachable: keep structural validity so offline/sandboxed devs aren't blocked.
		return out
	}
	defer func() { _ = resp.Body.Close() }()

	switch resp.StatusCode {
	case http.StatusOK:
		var meta struct {
			Title        string `json:"title"`
			ThumbnailURL string `json:"thumbnail_url"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&meta); err == nil {
			out.Title = meta.Title
			out.ThumbnailURL = meta.ThumbnailURL
		}
		return out
	case http.StatusUnauthorized, http.StatusForbidden:
		out.Playable = false
		out.EmbedURL = ""
		out.Reason = "Video owner disabled embedding on other websites"
		return out
	case http.StatusNotFound, http.StatusBadRequest:
		out.Playable = false
		out.EmbedURL = ""
		out.Reason = "YouTube video is unavailable or private"
		return out
	default:
		return out
	}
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
		port := ""
		if parsed != nil {
			port = parsed.Port()
		}
		validPort := port == "" || port == "80" || port == "443"
		if err != nil || parsed == nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || !validPort || !isAllowedSocialHost(parsed.Hostname()) {
			writeJSONError(w, http.StatusBadRequest, "valid facebook, youtube, or tiktok url required")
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

		var result socialResolveResult
		if isYouTubeHost(parsed.Hostname()) {
			if vid := extractYouTubeID(rawURL); vid == "" {
				result = socialResolveResult{
					ResolvedURL: rawURL,
					EmbedURL:    "",
					Playable:    false,
					Reason:      "Not a YouTube video or Shorts link",
					expiresAt:   time.Now().Add(10 * time.Minute),
				}
			} else {
				result = resolveYouTubeOEmbed(client, r, vid)
			}
		} else {
			target := strings.Replace(rawURL, "web.facebook.com", "www.facebook.com", 1)
			req, reqErr := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
			if reqErr != nil {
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

			embedURL := buildSocialEmbedURL(finalURL)
			if parsedFinal, fErr := url.Parse(finalURL); fErr == nil {
				finalHost := strings.ToLower(strings.TrimPrefix(parsedFinal.Hostname(), "www."))
				if (finalHost == "tiktok.com" || finalHost == "m.tiktok.com") &&
					ttVideoIDRe.MatchString(parsedFinal.Path) &&
					(imageURL == "" || title == "") {
					oembedURL := "https://www.tiktok.com/oembed?url=" + url.QueryEscape(finalURL)
					if oReq, oErr := http.NewRequestWithContext(r.Context(), http.MethodGet, oembedURL, nil); oErr == nil {
						oReq.Header.Set("Accept", "application/json")
						if oResp, oDoErr := client.Do(oReq); oDoErr == nil {
							if oResp.StatusCode == http.StatusOK {
								var meta struct {
									Title        string `json:"title"`
									AuthorName   string `json:"author_name"`
									ThumbnailURL string `json:"thumbnail_url"`
								}
								if decErr := json.NewDecoder(io.LimitReader(oResp.Body, 64*1024)).Decode(&meta); decErr == nil {
									if imageURL == "" && (strings.HasPrefix(meta.ThumbnailURL, "https://") || strings.HasPrefix(meta.ThumbnailURL, "http://")) {
										imageURL = meta.ThumbnailURL
									}
									if title == "" {
										title = strings.TrimSpace(meta.Title)
										if title == "" && strings.TrimSpace(meta.AuthorName) != "" {
											title = "@" + strings.TrimSpace(meta.AuthorName)
										}
									}
								}
							}
							_ = oResp.Body.Close()
						}
					}
				}
			}
			playable := embedURL != ""
			reason := ""
			if !playable {
				reason = "Link could not be resolved to an embeddable Reels video"
			}
			result = socialResolveResult{
				ResolvedURL:  finalURL,
				EmbedURL:     embedURL,
				Playable:     playable,
				Reason:       reason,
				VideoURL:     videoURL,
				ThumbnailURL: imageURL,
				Title:        title,
				expiresAt:    time.Now().Add(30 * time.Minute),
			}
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
