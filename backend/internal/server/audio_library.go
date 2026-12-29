package server

import (
	"encoding/json"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/media"
	"github.com/dengler/backend/internal/submission"
)

const songNameHashPrefix = "#name="

type audioLibraryItem struct {
	URL         string `json:"url"`
	Title       string `json:"title"`
	ContentType string `json:"content_type,omitempty"`
	SourceName  string `json:"source_name,omitempty"`
	CreatedAt   string `json:"created_at,omitempty"`
}

func stripSongTitleFragment(raw string) string {
	idx := strings.Index(raw, songNameHashPrefix)
	if idx >= 0 {
		return strings.TrimSpace(raw[:idx])
	}
	return strings.TrimSpace(raw)
}

func extractSongTitleFragment(raw string) string {
	idx := strings.Index(raw, songNameHashPrefix)
	if idx < 0 {
		return ""
	}
	encoded := strings.TrimSpace(raw[idx+len(songNameHashPrefix):])
	if encoded == "" {
		return ""
	}
	if decoded, err := url.QueryUnescape(encoded); err == nil {
		return strings.TrimSpace(decoded)
	}
	return encoded
}

func isCustomAudioURL(cleanURL string) bool {
	if cleanURL == "" || cleanURL == "https://" || cleanURL == "http://" {
		return false
	}
	return strings.HasPrefix(cleanURL, "/media/") ||
		strings.HasPrefix(cleanURL, "https://") ||
		strings.HasPrefix(cleanURL, "http://")
}

func extractSongRefsFromNotes(notes ...string) []struct {
	cleanURL string
	title    string
} {
	var out []struct {
		cleanURL string
		title    string
	}
	for _, note := range notes {
		for _, line := range strings.Split(note, "\n") {
			trimmed := strings.TrimSpace(line)
			if len(trimmed) < 5 || !strings.EqualFold(trimmed[:5], "song:") {
				continue
			}
			val := strings.TrimSpace(trimmed[5:])
			cleanURL := stripSongTitleFragment(val)
			if !isCustomAudioURL(cleanURL) {
				continue
			}
			out = append(out, struct {
				cleanURL string
				title    string
			}{
				cleanURL: cleanURL,
				title:    extractSongTitleFragment(val),
			})
		}
	}
	return out
}

// handleListAudioHTTP aggregates previously uploaded MP3/audio tracks from media storage,
// published checkpoints, and submissions so users can reuse uploaded songs across places.
func handleListAudioHTTP(
	storage media.MediaStorage,
	cpSvc *checkpoint.Service,
	subSvc *submission.Service,
) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}

		type trackAcc struct {
			url         string
			title       string
			contentType string
			sourceName  string
			createdAt   time.Time
		}

		byURL := make(map[string]*trackAcc)
		localMediaSet := make(map[string]bool)
		_, isLocalStorage := storage.(*media.LocalStorage)

		upsert := func(cleanURL, title, contentType, sourceName string, ts time.Time) {
			if !isCustomAudioURL(cleanURL) {
				return
			}
			cur, exists := byURL[cleanURL]
			if !exists {
				byURL[cleanURL] = &trackAcc{
					url:         cleanURL,
					title:       strings.TrimSpace(title),
					contentType: strings.TrimSpace(contentType),
					sourceName:  strings.TrimSpace(sourceName),
					createdAt:   ts,
				}
				return
			}
			if cleanTitle := strings.TrimSpace(title); cleanTitle != "" && (cur.title == "" || ts.After(cur.createdAt)) {
				cur.title = cleanTitle
			}
			if cur.contentType == "" && strings.TrimSpace(contentType) != "" {
				cur.contentType = strings.TrimSpace(contentType)
			}
			if cur.sourceName == "" && strings.TrimSpace(sourceName) != "" {
				cur.sourceName = strings.TrimSpace(sourceName)
			}
			if ts.After(cur.createdAt) {
				cur.createdAt = ts
			}
		}

		if lister, ok := storage.(media.AudioLibraryStorage); ok && lister != nil {
			if storedTracks, err := lister.ListAudio(r.Context()); err == nil {
				for _, tr := range storedTracks {
					if strings.HasPrefix(tr.URL, "/media/") {
						localMediaSet[tr.URL] = true
					}
					upsert(tr.URL, tr.Title, tr.ContentType, "", tr.CreatedAt)
				}
			}
		}

		shouldKeepURL := func(cleanURL string) bool {
			if isLocalStorage && strings.HasPrefix(cleanURL, "/media/") {
				return localMediaSet[cleanURL]
			}
			return true
		}

		if cpSvc != nil {
			if cps, _, _, err := cpSvc.List(r.Context(), checkpoint.ListFilter{PageSize: 1000}, ""); err == nil {
				for _, cp := range cps {
					sourceName := strings.TrimSpace(cp.Name.EN)
					if sourceName == "" {
						sourceName = strings.TrimSpace(cp.Name.KM)
					}
					for _, ref := range extractSongRefsFromNotes(cp.Notes.EN, cp.Notes.KM) {
						if !shouldKeepURL(ref.cleanURL) {
							continue
						}
						upsert(ref.cleanURL, ref.title, "", sourceName, cp.UpdatedAt)
					}
				}
			}
		}

		if subSvc != nil {
			if subs, _, _, err := subSvc.List(r.Context(), submission.ListFilter{PageSize: 1000}, ""); err == nil {
				for _, sub := range subs {
					sourceName := strings.TrimSpace(sub.Payload.Name.EN)
					if sourceName == "" {
						sourceName = strings.TrimSpace(sub.Payload.Name.KM)
					}
					for _, ref := range extractSongRefsFromNotes(sub.Payload.Notes.EN, sub.Payload.Notes.KM) {
						if !shouldKeepURL(ref.cleanURL) {
							continue
						}
						upsert(ref.cleanURL, ref.title, "", sourceName, sub.UpdatedAt)
					}
				}
			}
		}

		list := make([]*trackAcc, 0, len(byURL))
		for _, item := range byURL {
			list = append(list, item)
		}
		sort.Slice(list, func(i, j int) bool {
			if !list[i].createdAt.Equal(list[j].createdAt) {
				return list[i].createdAt.After(list[j].createdAt)
			}
			if list[i].title != list[j].title {
				return list[i].title < list[j].title
			}
			return list[i].url < list[j].url
		})

		if len(list) > 100 {
			list = list[:100]
		}

		tracks := make([]audioLibraryItem, 0, len(list))
		for _, item := range list {
			ts := ""
			if !item.createdAt.IsZero() {
				ts = item.createdAt.UTC().Format(time.RFC3339)
			}
			tracks = append(tracks, audioLibraryItem{
				URL:         item.url,
				Title:       item.title,
				ContentType: item.contentType,
				SourceName:  item.sourceName,
				CreatedAt:   ts,
			})
		}

		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"tracks": tracks})
	}
}
