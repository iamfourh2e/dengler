package config

import (
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"
)

const DefaultDevJWTSecret = "dev-secret-change-in-production-min-32-chars"

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	MongoURI       string
	MongoDB        string
	GRPCAddr       string
	HTTPAddr       string
	JWTSecret               string
	JWTExpiry               time.Duration
	GoogleClientID          string
	FirebaseCredentialsFile string
	FirebaseProjectID       string
	FirebaseStorageBucket   string
	AdminOrigins            []string
	MediaDir       string
	SecureCookie   bool
	CookieSameSite http.SameSite
}

func Load() Config {
	originsRaw := envOrDefault("ADMIN_ORIGIN", "http://localhost:5173,http://127.0.0.1:5173")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimRight(strings.TrimSpace(o), "/"); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	secureCookie := strings.EqualFold(os.Getenv("SECURE_COOKIE"), "true")
	sameSite := parseSameSite(os.Getenv("COOKIE_SAMESITE"), secureCookie)

	return Config{
		MongoURI:                envOrDefault("MONGO_URI", "mongodb://localhost:27017"),
		MongoDB:                 envOrDefault("MONGO_DB", "dengler"),
		GRPCAddr:                envOrDefault("GRPC_ADDR", ":50051"),
		HTTPAddr:                envOrDefault("HTTP_ADDR", ":8080"),
		JWTSecret:               envOrDefault("JWT_SECRET", DefaultDevJWTSecret),
		JWTExpiry:               24 * time.Hour,
		GoogleClientID:          os.Getenv("GOOGLE_CLIENT_ID"),
		FirebaseCredentialsFile: firstExistingEnvOrDefault("FIREBASE_CREDENTIALS_FILE", "./secrets/firebase-admin.json", "./secret/firebase-admin.json"),
		FirebaseProjectID:       envOrDefault("FIREBASE_PROJECT_ID", envOrDefault("GCLOUD_PROJECT", "dengler-fc2a8")),
		FirebaseStorageBucket:   strings.TrimSpace(os.Getenv("FIREBASE_STORAGE_BUCKET")),
		AdminOrigins:            origins,
		MediaDir:                envOrDefault("MEDIA_DIR", "./data/media"),
		SecureCookie:            secureCookie,
		CookieSameSite:          sameSite,
	}
}

func parseSameSite(raw string, secureCookie bool) http.SameSite {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "strict":
		return http.SameSiteStrictMode
	case "lax":
		return http.SameSiteLaxMode
	case "none":
		if secureCookie {
			return http.SameSiteNoneMode
		}
		return http.SameSiteLaxMode
	default:
		// In HTTPS production (e.g. Vercel frontend + Linode API), default to SameSite=None
		// so cross-site session cookies work out of the box; use Lax for local HTTP dev.
		if secureCookie {
			return http.SameSiteNoneMode
		}
		return http.SameSiteLaxMode
	}
}

// Validate checks security-critical configuration. In local dev (SECURE_COOKIE=false),
// a default/weak JWT_SECRET logs a warning; in production (SECURE_COOKIE=true), it fails startup.
func (c Config) Validate(logger *slog.Logger) error {
	weakSecret := c.JWTSecret == DefaultDevJWTSecret || len(c.JWTSecret) < 32
	if weakSecret {
		if c.SecureCookie {
			return fmt.Errorf("JWT_SECRET must be set to a unique random value (>= 32 chars) when SECURE_COOKIE=true")
		}
		if logger != nil {
			logger.Warn("using default or short JWT_SECRET (acceptable for local dev only; set a strong >=32-char JWT_SECRET in production)")
		}
	}
	return nil
}

func envOrDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func firstExistingEnvOrDefault(key string, candidates ...string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	if len(candidates) > 0 {
		return candidates[0]
	}
	return ""
}
