package media

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/google/uuid"
)

const MaxUploadBytes = 20 << 20 // 20 MB (supports photos and short videos)

var allowedMIMEs = map[string]string{
	"image/jpeg":      ".jpg",
	"image/png":       ".png",
	"image/webp":      ".webp",
	"video/mp4":       ".mp4",
	"video/webm":      ".webm",
	"video/quicktime": ".mov",
	"audio/mpeg":      ".mp3",
	"audio/mp4":       ".m4a",
	"audio/x-m4a":     ".m4a",
	"audio/wav":       ".wav",
	"audio/wave":      ".wav",
	"audio/ogg":       ".ogg",
	"application/ogg": ".ogg",
}

func detectAllowedMedia(data []byte, headerType string) (string, string, bool) {
	mimeType := http.DetectContentType(data)
	if ext, ok := allowedMIMEs[mimeType]; ok {
		return mimeType, ext, true
	}
	// QuickTime (.mov) or some MP4 variants may sniff as application/octet-stream
	if mimeType == "application/octet-stream" {
		ht := strings.ToLower(strings.TrimSpace(strings.Split(headerType, ";")[0]))
		if ext, ok := allowedMIMEs[ht]; ok {
			return ht, ext, true
		}
	}
	return mimeType, "", false
}

// MediaStorage abstracts photo persistence (LocalStorage in dev, R2/S3 in prod).
type MediaStorage interface {
	Save(ctx context.Context, filename string, data []byte) (publicURL string, err error)
}

type LocalStorage struct {
	dir string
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

func (l *LocalStorage) FileServer() http.Handler {
	fs := http.StripPrefix("/media/", http.FileServer(http.Dir(l.dir)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		fs.ServeHTTP(w, r)
	})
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

		r.Body = http.MaxBytesReader(w, r.Body, MaxUploadBytes+1024)
		if err := r.ParseMultipartForm(MaxUploadBytes); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid multipart upload or file exceeds 5 MB")
			return
		}

		file, hdr, err := r.FormFile("file")
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "missing 'file' form field")
			return
		}
		defer file.Close()

		data, err := io.ReadAll(io.LimitReader(file, MaxUploadBytes+1))
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "failed to read uploaded file")
			return
		}
		if len(data) == 0 || len(data) > MaxUploadBytes {
			writeJSONError(w, http.StatusBadRequest, "file must be between 1 byte and 20 MB")
			return
		}

		mimeType, ext, ok := detectAllowedMedia(data, hdr.Header.Get("Content-Type"))
		if !ok {
			writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("unsupported media type: %s (allowed: jpeg, png, webp, mp4, webm, mov)", mimeType))
			return
		}

		publicURL, err := storage.Save(r.Context(), uuid.NewString()+ext, data)
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, "failed to store media")
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"url":          publicURL,
			"content_type": mimeType,
		})
	}
}

// PublicUploadHandler accepts rate-limited (30/hr per IP) evidence photos/videos for community submissions & feedback.
func PublicUploadHandler(storage MediaStorage) http.HandlerFunc {
	limiter := auth.NewSlidingWindowLimiter(30, time.Hour)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ip := r.Header.Get("X-Forwarded-For")
		if ip == "" {
			if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
				ip = host
			} else {
				ip = r.RemoteAddr
			}
		}
		if !limiter.Allow(ip) {
			writeJSONError(w, http.StatusTooManyRequests, "media upload rate limit exceeded (max 30/hour)")
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, MaxUploadBytes+1024)
		if err := r.ParseMultipartForm(MaxUploadBytes); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid multipart upload or file exceeds 20 MB")
			return
		}
		file, hdr, err := r.FormFile("file")
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "missing 'file' form field")
			return
		}
		defer file.Close()

		data, err := io.ReadAll(io.LimitReader(file, MaxUploadBytes+1))
		if err != nil || len(data) == 0 || len(data) > MaxUploadBytes {
			writeJSONError(w, http.StatusBadRequest, "file must be between 1 byte and 20 MB")
			return
		}
		mimeType, ext, ok := detectAllowedMedia(data, hdr.Header.Get("Content-Type"))
		if !ok {
			writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("unsupported media type: %s", mimeType))
			return
		}
		publicURL, err := storage.Save(r.Context(), "sub-"+uuid.NewString()+ext, data)
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, "failed to store media")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"url":          publicURL,
			"content_type": mimeType,
		})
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
