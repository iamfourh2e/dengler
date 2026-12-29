package media

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/google/uuid"
)

func init() {
	_ = mime.AddExtensionType(".mp3", "audio/mpeg")
	_ = mime.AddExtensionType(".m4a", "audio/mp4")
	_ = mime.AddExtensionType(".wav", "audio/wav")
	_ = mime.AddExtensionType(".ogg", "audio/ogg")
	_ = mime.AddExtensionType(".webp", "image/webp")
	_ = mime.AddExtensionType(".mov", "video/quicktime")
	_ = mime.AddExtensionType(".webm", "video/webm")
	_ = mime.AddExtensionType(".mp4", "video/mp4")
}

const (
	MaxUploadBytes       = 50 << 20 // 50 MB max (photos, videos, and audio/voice tracks)
	MaxPublicUploadBytes = 50 << 20 // 50 MB max (community photos, videos, and audio/voice tracks)
)

var allowedMIMEs = map[string]string{
	"image/jpeg":      ".jpg",
	"image/png":       ".png",
	"image/webp":      ".webp",
	"video/mp4":       ".mp4",
	"video/webm":      ".webm",
	"video/quicktime": ".mov",
	"audio/mpeg":      ".mp3",
	"audio/mp3":       ".mp3",
	"audio/x-mpeg":    ".mp3",
	"audio/x-mp3":     ".mp3",
	"audio/mpeg3":     ".mp3",
	"audio/x-mpeg-3":  ".mp3",
	"audio/mp4":       ".m4a",
	"audio/x-m4a":     ".m4a",
	"audio/m4a":       ".m4a",
	"audio/aac":       ".m4a",
	"audio/wav":       ".wav",
	"audio/wave":      ".wav",
	"audio/x-wav":     ".wav",
	"audio/ogg":       ".ogg",
	"application/ogg": ".ogg",
	"audio/webm":      ".webm",
}

var safeFallbackExt = map[string]string{
	".mp3":  "audio/mpeg",
	".m4a":  "audio/mp4",
	".wav":  "audio/wav",
	".ogg":  "audio/ogg",
	".mp4":  "video/mp4",
	".mov":  "video/quicktime",
	".webm": "video/webm",
}

var dangerousMIMEs = map[string]bool{
	"text/html":              true,
	"text/xml":               true,
	"application/xml":        true,
	"image/svg+xml":          true,
	"application/javascript": true,
	"text/javascript":        true,
}

func canonicalMIME(mimeType, ext string) string {
	switch ext {
	case ".mp3":
		return "audio/mpeg"
	case ".m4a":
		return "audio/mp4"
	case ".wav":
		return "audio/wav"
	case ".ogg":
		return "audio/ogg"
	case ".webm":
		if strings.HasPrefix(mimeType, "audio/") {
			return "audio/webm"
		}
		return "video/webm"
	default:
		return mimeType
	}
}

func isMP3Data(data []byte) bool {
	limit := len(data)
	if limit > 4096 {
		limit = 4096
	}
	i := 0
	for i < limit && data[i] == 0x00 {
		i++
	}
	if i+3 <= len(data) && data[i] == 'I' && data[i+1] == 'D' && data[i+2] == '3' {
		return true
	}
	if i+2 <= len(data) && data[i] == 0xFF && (data[i+1]&0xE0) == 0xE0 && (data[i+1]&0x18) != 0x08 && (data[i+1]&0x06) != 0x00 {
		return true
	}
	return false
}

func detectAllowedMedia(data []byte, headerType string, filename string) (string, string, bool) {
	sniffed := strings.ToLower(strings.TrimSpace(strings.Split(http.DetectContentType(data), ";")[0]))
	if dangerousMIMEs[sniffed] {
		return sniffed, "", false
	}
	if ext, ok := allowedMIMEs[sniffed]; ok {
		return canonicalMIME(sniffed, ext), ext, true
	}

	ht := strings.ToLower(strings.TrimSpace(strings.Split(headerType, ";")[0]))
	extLower := strings.ToLower(filepath.Ext(filename))

	// Sniff audio/video container magic bytes not recognized by http.DetectContentType.
	if isMP3Data(data) {
		return "audio/mpeg", ".mp3", true
	}
	if len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WAVE" {
		return "audio/wav", ".wav", true
	}
	if len(data) >= 4 && string(data[0:4]) == "OggS" {
		return "audio/ogg", ".ogg", true
	}
	if len(data) >= 12 && string(data[4:8]) == "ftyp" {
		brand := string(data[8:12])
		if extLower == ".m4a" || strings.HasPrefix(ht, "audio/") || brand == "M4A " {
			return "audio/mp4", ".m4a", true
		}
		if extLower == ".mov" || brand == "qt  " {
			return "video/quicktime", ".mov", true
		}
		return "video/mp4", ".mp4", true
	}

	if sniffed == "application/octet-stream" {
		if ext, ok := allowedMIMEs[ht]; ok {
			return canonicalMIME(ht, ext), ext, true
		}
	}

	if sniffed == "application/octet-stream" {
		if m, ok := safeFallbackExt[extLower]; ok {
			return m, extLower, true
		}
	}

	return sniffed, "", false
}

// AudioTrack describes a previously uploaded audio file in media storage.
type AudioTrack struct {
	URL         string    `json:"url"`
	Title       string    `json:"title"`
	ContentType string    `json:"content_type,omitempty"`
	CreatedAt   time.Time `json:"created_at,omitempty"`
}

// MediaStorage abstracts photo persistence (LocalStorage in dev, R2/S3 in prod).
type MediaStorage interface {
	Save(ctx context.Context, filename string, data []byte) (publicURL string, err error)
}

// AudioTitleStorage is optionally implemented by storage backends that persist original audio titles.
type AudioTitleStorage interface {
	SaveAudio(ctx context.Context, filename string, data []byte, title string) (publicURL string, err error)
}

// AudioLibraryStorage is optionally implemented by storage backends that can enumerate uploaded audio files.
type AudioLibraryStorage interface {
	ListAudio(ctx context.Context) ([]AudioTrack, error)
}

type localAudioMetaEntry struct {
	Title       string    `json:"title"`
	ContentType string    `json:"content_type,omitempty"`
	CreatedAt   time.Time `json:"created_at,omitempty"`
}

const localAudioMetaFile = ".audio-titles.json"

type LocalStorage struct {
	dir     string
	metaMu  sync.Mutex
}

func NewLocalStorage(dir string) (*LocalStorage, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("create media dir: %w", err)
	}
	return &LocalStorage{dir: dir}, nil
}

func (l *LocalStorage) Save(_ context.Context, filename string, data []byte) (string, error) {
	clean := filepath.Base(filename)
	dst := filepath.Join(l.dir, clean)
	if err := os.WriteFile(dst, data, 0o644); err != nil {
		return "", fmt.Errorf("write media file: %w", err)
	}
	return "/media/" + clean, nil
}

func (l *LocalStorage) SaveAudio(ctx context.Context, filename string, data []byte, title string) (string, error) {
	publicURL, err := l.Save(ctx, filename, data)
	if err != nil {
		return "", err
	}
	clean := filepath.Base(filename)
	ext := strings.ToLower(filepath.Ext(clean))
	l.recordAudioMeta(clean, title, canonicalMIME("", ext))
	return publicURL, nil
}

func (l *LocalStorage) loadAudioMetaLocked() map[string]localAudioMetaEntry {
	out := make(map[string]localAudioMetaEntry)
	raw, err := os.ReadFile(filepath.Join(l.dir, localAudioMetaFile))
	if err != nil {
		return out
	}
	_ = json.Unmarshal(raw, &out)
	return out
}

func (l *LocalStorage) recordAudioMeta(filename, title, contentType string) {
	cleanTitle := strings.TrimSpace(title)
	if cleanTitle == "" {
		return
	}
	l.metaMu.Lock()
	defer l.metaMu.Unlock()
	meta := l.loadAudioMetaLocked()
	meta[filename] = localAudioMetaEntry{
		Title:       cleanTitle,
		ContentType: contentType,
		CreatedAt:   time.Now().UTC(),
	}
	if encoded, err := json.MarshalIndent(meta, "", "  "); err == nil {
		_ = os.WriteFile(filepath.Join(l.dir, localAudioMetaFile), encoded, 0o644)
	}
}

func isAudioExtension(ext string) (string, bool) {
	switch strings.ToLower(ext) {
	case ".mp3":
		return "audio/mpeg", true
	case ".m4a":
		return "audio/mp4", true
	case ".wav":
		return "audio/wav", true
	case ".ogg":
		return "audio/ogg", true
	default:
		return "", false
	}
}

func (l *LocalStorage) ListAudio(_ context.Context) ([]AudioTrack, error) {
	entries, err := os.ReadDir(l.dir)
	if err != nil {
		return nil, fmt.Errorf("read media dir: %w", err)
	}
	l.metaMu.Lock()
	meta := l.loadAudioMetaLocked()
	l.metaMu.Unlock()

	var tracks []AudioTrack
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.HasPrefix(name, ".") {
			continue
		}
		ct, ok := isAudioExtension(filepath.Ext(name))
		if !ok {
			continue
		}
		info, err := entry.Info()
		if err != nil || info.Size() == 0 {
			continue
		}
		m := meta[name]
		createdAt := m.CreatedAt
		if createdAt.IsZero() {
			createdAt = info.ModTime().UTC()
		}
		if m.ContentType != "" {
			ct = m.ContentType
		}
		tracks = append(tracks, AudioTrack{
			URL:         "/media/" + name,
			Title:       strings.TrimSpace(m.Title),
			ContentType: ct,
			CreatedAt:   createdAt,
		})
	}
	sort.Slice(tracks, func(i, j int) bool {
		if !tracks[i].CreatedAt.Equal(tracks[j].CreatedAt) {
			return tracks[i].CreatedAt.After(tracks[j].CreatedAt)
		}
		return tracks[i].URL < tracks[j].URL
	})
	return tracks, nil
}

func (l *LocalStorage) FileServer() http.Handler {
	fs := http.StripPrefix("/media/", http.FileServer(http.Dir(l.dir)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/media/")
		if rel == "" || strings.HasSuffix(r.URL.Path, "/") || strings.Contains(rel, "/") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		fs.ServeHTTP(w, r)
	})
}

func formatAudioTitleFromFilename(filename string) string {
	base := strings.TrimSpace(filepath.Base(filename))
	ext := filepath.Ext(base)
	if ext != "" {
		base = strings.TrimSpace(strings.TrimSuffix(base, ext))
	}
	return base
}

func handleMultipartUpload(w http.ResponseWriter, r *http.Request, storage MediaStorage, prefix string, maxBytes int64) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes+(1<<20))
	if err := r.ParseMultipartForm(maxBytes); err != nil {
		writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("invalid multipart upload or file exceeds %d MB", maxBytes>>20))
		return
	}

	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, "missing 'file' form field")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, "failed to read uploaded file")
		return
	}
	if len(data) == 0 || int64(len(data)) > maxBytes {
		writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("file must be between 1 byte and %d MB", maxBytes>>20))
		return
	}

	mimeType, ext, ok := detectAllowedMedia(data, hdr.Header.Get("Content-Type"), hdr.Filename)
	if !ok {
		writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("unsupported media type: %s (allowed: jpeg, png, webp, mp4, webm, mov, mp3, m4a, wav, ogg)", mimeType))
		return
	}

	audioTitle := ""
	if strings.HasPrefix(mimeType, "audio/") {
		audioTitle = strings.TrimSpace(r.FormValue("title"))
		if audioTitle == "" {
			audioTitle = formatAudioTitleFromFilename(hdr.Filename)
		}
	}

	objectName := prefix + uuid.NewString() + ext
	var publicURL string
	if audioTitle != "" {
		if titleSaver, ok := storage.(AudioTitleStorage); ok {
			publicURL, err = titleSaver.SaveAudio(r.Context(), objectName, data, audioTitle)
		} else {
			publicURL, err = storage.Save(r.Context(), objectName, data)
		}
	} else {
		publicURL, err = storage.Save(r.Context(), objectName, data)
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "failed to store media")
		return
	}

	resp := map[string]string{
		"url":          publicURL,
		"content_type": mimeType,
	}
	if audioTitle != "" {
		resp["title"] = audioTitle
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(resp)
}

// UploadHandler handles authenticated POST /v1/media multipart uploads (APPROVER/ADMIN).
func UploadHandler(authSvc *auth.Service, storage MediaStorage) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		token := extractHTTPToken(r)
		principal, err := authSvc.AuthenticateToken(r.Context(), token)
		if err != nil || principal == nil {
			writeJSONError(w, http.StatusUnauthorized, "authentication required")
			return
		}
		if principal.Role != auth.RoleAdmin && principal.Role != auth.RoleApprover {
			writeJSONError(w, http.StatusForbidden, "approver or admin role required")
			return
		}

		handleMultipartUpload(w, r, storage, "", MaxUploadBytes)
	}
}

// PublicUploadHandler accepts rate-limited (30/hr per IP) evidence photos/videos/audio for community submissions & feedback.
func PublicUploadHandler(storage MediaStorage) http.HandlerFunc {
	limiter := auth.NewSlidingWindowLimiter(30, time.Hour)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ip := auth.ExtractClientIP(r.RemoteAddr, r.Header.Get("X-Forwarded-For"))
		if !limiter.Allow(ip) {
			writeJSONError(w, http.StatusTooManyRequests, "media upload rate limit exceeded (max 30/hour)")
			return
		}

		handleMultipartUpload(w, r, storage, "sub-", MaxPublicUploadBytes)
	}
}

func extractHTTPToken(r *http.Request) string {
	if h := strings.TrimSpace(r.Header.Get("Authorization")); strings.HasPrefix(strings.ToLower(h), "bearer ") {
		return strings.TrimSpace(h[7:])
	}
	if c, err := r.Cookie(auth.SessionCookieName); err == nil {
		return strings.TrimSpace(c.Value)
	}
	return ""
}

func writeJSONError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
