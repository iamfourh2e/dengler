package config

import (
	"os"
	"strings"
	"time"
)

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
	FirebaseStorageBucket   string
	AdminOrigins            []string
	MediaDir       string
	SecureCookie   bool
}

func Load() Config {
	originsRaw := envOrDefault("ADMIN_ORIGIN", "http://localhost:5173,http://127.0.0.1:5173")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	return Config{
		MongoURI:       envOrDefault("MONGO_URI", "mongodb://localhost:27017"),
		MongoDB:        envOrDefault("MONGO_DB", "dengler"),
		GRPCAddr:       envOrDefault("GRPC_ADDR", ":50051"),
		HTTPAddr:       envOrDefault("HTTP_ADDR", ":8080"),
		JWTSecret:               envOrDefault("JWT_SECRET", "dev-secret-change-in-production-min-32-chars"),
		JWTExpiry:               24 * time.Hour,
		GoogleClientID:          os.Getenv("GOOGLE_CLIENT_ID"),
		FirebaseCredentialsFile: firstExistingEnvOrDefault("FIREBASE_CREDENTIALS_FILE", "./secrets/firebase-admin.json", "./secret/firebase-admin.json"),
		FirebaseStorageBucket:   strings.TrimSpace(os.Getenv("FIREBASE_STORAGE_BUCKET")),
		AdminOrigins:            origins,
		MediaDir:       envOrDefault("MEDIA_DIR", "./data/media"),
		SecureCookie:   strings.EqualFold(os.Getenv("SECURE_COOKIE"), "true"),
	}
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
