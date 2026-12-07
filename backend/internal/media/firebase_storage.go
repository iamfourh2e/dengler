package media

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	gcs "cloud.google.com/go/storage"
	firebase "firebase.google.com/go/v4"
	"github.com/google/uuid"
	"google.golang.org/api/option"
)

// FirebaseStorage stores uploaded media in Firebase Cloud Storage and returns
// Firebase download URLs compatible with Uniform Bucket-Level Access and HTML5 Range streaming.
type FirebaseStorage struct {
	bucketName string
	bucket     *gcs.BucketHandle
}

// NewFirebaseStorage initializes Firebase Cloud Storage using the given service account JSON.
// If bucketName is empty, it auto-detects <project_id>.firebasestorage.app or <project_id>.appspot.com.
func NewFirebaseStorage(ctx context.Context, credentialsFile, bucketName string) (*FirebaseStorage, error) {
	if strings.TrimSpace(credentialsFile) == "" {
		return nil, fmt.Errorf("firebase credentials file is required")
	}

	candidates := candidateBuckets(credentialsFile, bucketName)
	if len(candidates) == 0 {
		return nil, fmt.Errorf("could not determine firebase storage bucket name")
	}

	app, err := firebase.NewApp(ctx, &firebase.Config{StorageBucket: candidates[0]}, option.WithCredentialsFile(credentialsFile))
	if err != nil {
		return nil, fmt.Errorf("init firebase app for storage: %w", err)
	}
	client, err := app.Storage(ctx)
	if err != nil {
		return nil, fmt.Errorf("init firebase storage client: %w", err)
	}

	var lastErr error
	for _, name := range candidates {
		b, err := client.Bucket(name)
		if err != nil {
			lastErr = err
			continue
		}
		probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		_, err = b.Attrs(probeCtx)
		cancel()
		if err == nil {
			return &FirebaseStorage{bucketName: name, bucket: b}, nil
		}
		lastErr = err
	}

	return nil, fmt.Errorf("firebase storage bucket unavailable (%s): %w", strings.Join(candidates, ", "), lastErr)
}

// NewFirebaseOrLocalStorage prefers Firebase Storage when credentials and bucket are available,
// and falls back to localFallback otherwise.
func NewFirebaseOrLocalStorage(ctx context.Context, credentialsFile, bucketName string, localFallback MediaStorage, logger *slog.Logger) MediaStorage {
	if strings.TrimSpace(credentialsFile) != "" {
		if _, err := os.Stat(credentialsFile); err == nil {
			fb, err := NewFirebaseStorage(ctx, credentialsFile, bucketName)
			if err == nil {
				if logger != nil {
					logger.Info("firebase cloud storage enabled for media uploads", "bucket", fb.bucketName)
				}
				return fb
			}
			if logger != nil {
				logger.Warn("firebase cloud storage unavailable, falling back to local media storage", "err", err)
			}
		}
	}
	return localFallback
}

func (f *FirebaseStorage) Save(ctx context.Context, filename string, data []byte) (string, error) {
	objectPath := firebaseObjectPath(filename)
	downloadToken := uuid.NewString()

	w := f.bucket.Object(objectPath).NewWriter(ctx)
	w.ContentType = contentTypeForFilename(filename, data)
	w.CacheControl = "public, max-age=31536000"
	w.Metadata = map[string]string{
		"firebaseStorageDownloadTokens": downloadToken,
	}

	if _, err := w.Write(data); err != nil {
		_ = w.Close()
		return "", fmt.Errorf("write firebase storage object: %w", err)
	}
	if err := w.Close(); err != nil {
		return "", fmt.Errorf("close firebase storage object: %w", err)
	}

	return firebaseDownloadURL(f.bucketName, objectPath, downloadToken), nil
}

func firebaseObjectPath(filename string) string {
	clean := filepath.Base(filename)
	switch strings.ToLower(filepath.Ext(clean)) {
	case ".mp3", ".m4a", ".wav", ".ogg":
		return "audio/" + clean
	case ".mp4", ".mov", ".webm":
		return "video/" + clean
	case ".jpg", ".jpeg", ".png", ".webp":
		return "images/" + clean
	default:
		return "media/" + clean
	}
}

func firebaseDownloadURL(bucketName, objectPath, token string) string {
	return fmt.Sprintf(
		"https://firebasestorage.googleapis.com/v0/b/%s/o/%s?alt=media&token=%s",
		url.PathEscape(bucketName),
		url.PathEscape(objectPath),
		url.QueryEscape(token),
	)
}

func contentTypeForFilename(filename string, data []byte) string {
	ext := strings.ToLower(filepath.Ext(filename))
	if ext != "" {
		if m := mime.TypeByExtension(ext); m != "" {
			return strings.TrimSpace(strings.Split(m, ";")[0])
		}
	}
	return http.DetectContentType(data)
}

func candidateBuckets(credentialsFile, explicitBucket string) []string {
	if b := strings.TrimSpace(explicitBucket); b != "" {
		b = strings.TrimPrefix(b, "gs://")
		return []string{strings.TrimSuffix(b, "/")}
	}
	raw, err := os.ReadFile(credentialsFile)
	if err != nil {
		return nil
	}
	var sa struct {
		ProjectID string `json:"project_id"`
	}
	if err := json.Unmarshal(raw, &sa); err != nil || strings.TrimSpace(sa.ProjectID) == "" {
		return nil
	}
	pid := strings.TrimSpace(sa.ProjectID)
	return []string{
		pid + ".firebasestorage.app",
		pid + ".appspot.com",
	}
}
