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

type audioLibraryItem struct {
	URL         string `json:"url"`
	Title       string `json:"title"`
	ContentType string `json:"content_type,omitempty"`
	SourceName  string `json:"source_name,omitempty"`
	CreatedAt   string `json:"created_at,omitempty"`
	UsageCount  int    `json:"usage_count"`
}

func findSongFragmentIndex(raw string) int {
	for _, prefix := range []string{"#name=", "#start=", "#dur="} {
		if idx := strings.Index(raw, prefix); idx >= 0 {
			return idx
		}
	}
	return -1
}

func stripSongTitleFragment(raw string) string {
	if idx := findSongFragmentIndex(raw); idx >= 0 {
		return strings.TrimSpace(raw[:idx])
	}
	return strings.TrimSpace(raw)
}

func extractSongTitleFragment(raw string) string {
	idx := findSongFragmentIndex(raw)
	if idx < 0 {
		return ""
	}
	frag := strings.TrimSpace(strings.TrimPrefix(raw[idx:], "#"))
	if frag == "" {
		return ""
	}
	if vals, err := url.ParseQuery(frag); err == nil {
		if title := strings.TrimSpace(vals.Get("name")); title != "" {
			return title
		}
	}
	if strings.HasPrefix(frag, "name=") {
		encoded := strings.TrimPrefix(frag, "name=")
		if amp := strings.IndexByte(encoded, '&'); amp >= 0 {
			encoded = encoded[:amp]
		}
		if decoded, err := url.QueryUnescape(encoded); err == nil {
			return strings.TrimSpace(decoded)
		}
		return strings.TrimSpace(encoded)
	}
	return ""
}

func isCustomAudioURL(cleanURL string) bool {
	if cleanURL == "" || cleanURL == "https://" || cleanURL == "http://" {
		return false
	}
	return strings.HasPrefix(cleanURL, "/media/") ||
		strings.HasPrefix(cleanURL, "https://") ||
		strings.HasPrefix(cleanURL, "http://")
}

type extractedSongRef struct {
	raw      string
	cleanURL string
	title    string
	isCustom bool
}

func extractAllSongRefsFromNotes(notes ...string) []extractedSongRef {
	var out []extractedSongRef
	for _, note := range notes {
		for _, line := range strings.Split(note, "\n") {
			trimmed := strings.TrimSpace(line)
			if len(trimmed) < 5 || !strings.EqualFold(trimmed[:5], "song:") {
				continue
			}
			val := strings.TrimSpace(trimmed[5:])
			if val == "" || val == "https://" || val == "http://" {
				continue
			}
			cleanURL := stripSongTitleFragment(val)
			out = append(out, extractedSongRef{
				raw:      val,
				cleanURL: cleanURL,
				title:    extractSongTitleFragment(val),
				isCustom: isCustomAudioURL(cleanURL),
			})
		}
	}
	return out
}

// handleListAudioHTTP aggregates previously uploaded MP3/audio tracks from media storage,
// published checkpoints, and submissions with usage counts so popular songs rank first.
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
			owners      map[string]bool
		}

		byURL := make(map[string]*trackAcc)
		presetOwners := make(map[string]map[string]bool)
		localMediaSet := make(map[string]bool)
		_, isLocalStorage := storage.(*media.LocalStorage)

		upsert := func(cleanURL, title, contentType, sourceName string, ts time.Time, ownerKey string) {
			if !isCustomAudioURL(cleanURL) {
				return
			}
			cur, exists := byURL[cleanURL]
			if !exists {
				owners := make(map[string]bool)
				if ownerKey != "" {
					owners[ownerKey] = true
				}
				byURL[cleanURL] = &trackAcc{
					url:         cleanURL,
					title:       strings.TrimSpace(title),
					contentType: strings.TrimSpace(contentType),
					sourceName:  strings.TrimSpace(sourceName),
					createdAt:   ts,
					owners:      owners,
				}
				return
			}
			if ownerKey != "" {
				cur.owners[ownerKey] = true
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
					upsert(tr.URL, tr.Title, tr.ContentType, "", tr.CreatedAt, "")
				}
			}
		}

		shouldKeepURL := func(cleanURL string) bool {
			if isLocalStorage && strings.HasPrefix(cleanURL, "/media/") {
				return localMediaSet[cleanURL]
			}
			return true
		}

		recordPresetOwner := func(presetID, ownerKey string) {
			if presetID == "" || ownerKey == "" {
				return
			}
			m := presetOwners[presetID]
			if m == nil {
				m = make(map[string]bool)
				presetOwners[presetID] = m
			}
			m[ownerKey] = true
		}

		if cpSvc != nil {
			if cps, _, _, err := cpSvc.List(r.Context(), checkpoint.ListFilter{PageSize: 1000}, ""); err == nil {
				for _, cp := range cps {
					sourceName := strings.TrimSpace(cp.Name.EN)
					if sourceName == "" {
						sourceName = strings.TrimSpace(cp.Name.KM)
					}
					ownerKey := "cp:" + cp.ID
					for _, ref := range extractAllSongRefsFromNotes(cp.Notes.EN, cp.Notes.KM) {
						if !ref.isCustom {
							recordPresetOwner(ref.cleanURL, ownerKey)
							continue
						}
						if !shouldKeepURL(ref.cleanURL) {
							continue
						}
						upsert(ref.cleanURL, ref.title, "", sourceName, cp.UpdatedAt, ownerKey)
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
					ownerKey := "sub:" + sub.ID
					if sub.ResultingEntityID != "" {
						ownerKey = "cp:" + sub.ResultingEntityID
					}
					for _, ref := range extractAllSongRefsFromNotes(sub.Payload.Notes.EN, sub.Payload.Notes.KM) {
						if !ref.isCustom {
							recordPresetOwner(ref.cleanURL, ownerKey)
							continue
						}
						if !shouldKeepURL(ref.cleanURL) {
							continue
						}
						upsert(ref.cleanURL, ref.title, "", sourceName, sub.UpdatedAt, ownerKey)
					}
				}
			}
		}

		list := make([]*trackAcc, 0, len(byURL))
		for _, item := range byURL {
			list = append(list, item)
		}
		sort.Slice(list, func(i, j int) bool {
			ui, uj := len(list[i].owners), len(list[j].owners)
			if ui != uj {
				return ui > uj
			}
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
				UsageCount:  len(item.owners),
			})
		}

		presetUsage := make(map[string]int, len(presetOwners))
		for id, owners := range presetOwners {
			presetUsage[id] = len(owners)
		}

		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"tracks":       tracks,
			"preset_usage": presetUsage,
		})
	}
}
