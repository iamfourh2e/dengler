package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/domain"
	"golang.org/x/crypto/argon2"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	RoleUser     = "USER"
	RoleApprover = "APPROVER"
	RoleAdmin    = "ADMIN"

	SessionCookieName    = "dengler_session"
	HeaderSetSession     = "x-set-session-token"
	HeaderClearSession   = "x-clear-session-token"
	MetadataSessionToken = "x-session-token"
)

var (
	ErrUserNotFound       = errors.New("user not found")
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrEmailExists        = errors.New("an account with this email already exists")
	ErrInvalidInput       = errors.New("invalid input")
	ErrSessionRevoked     = errors.New("session revoked or expired")
	ErrRateLimited        = errors.New("too many login attempts, please try again later")
)

type User struct {
	ID           string    `bson:"_id" json:"id"`
	Email        string    `bson:"email" json:"email"`
	GoogleSub    string    `bson:"google_sub,omitempty" json:"google_sub,omitempty"`
	DeviceID     string    `bson:"device_id,omitempty" json:"device_id,omitempty"`
	PasswordHash string    `bson:"password_hash,omitempty" json:"-"`
	DisplayName  string    `bson:"display_name" json:"display_name"`
	AvatarURL    string    `bson:"avatar_url,omitempty" json:"avatar_url,omitempty"`
	Role         string    `bson:"role" json:"role"`
	IsActive     bool      `bson:"is_active" json:"is_active"`
	CreatedAt    time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt    time.Time `bson:"updated_at" json:"updated_at"`
}

func (u *User) ToProto() *denglerv1.UserProfile {
	if u == nil {
		return nil
	}
	return &denglerv1.UserProfile{
		Id:          u.ID,
		Email:       u.Email,
		DisplayName: u.DisplayName,
		AvatarUrl:   u.AvatarURL,
		Role:        domain.UserRoleToProto(u.Role),
		IsActive:    u.IsActive,
		CreatedAt:   timestamppb.New(u.CreatedAt),
	}
}

type Session struct {
	ID        string     `bson:"_id"`
	UserID    string     `bson:"user_id"`
	TokenHash string     `bson:"token_hash"`
	ExpiresAt time.Time  `bson:"expires_at"`
	RevokedAt *time.Time `bson:"revoked_at,omitempty"`
	CreatedAt time.Time  `bson:"created_at"`
}

// Principal represents the authenticated caller stored in request context.
type Principal struct {
	UserID    string
	Email     string
	Role      string
	TokenHash string
}

type ctxKey struct{}

func WithPrincipal(ctx context.Context, p *Principal) context.Context {
	return context.WithValue(ctx, ctxKey{}, p)
}

func FromContext(ctx context.Context) (*Principal, bool) {
	p, ok := ctx.Value(ctxKey{}).(*Principal)
	return p, ok && p != nil
}

func RequireRoles(ctx context.Context, allowed ...string) (*Principal, error) {
	p, ok := FromContext(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "authentication required")
	}
	if len(allowed) == 0 {
		return p, nil
	}
	for _, role := range allowed {
		if p.Role == role {
			return p, nil
		}
	}
	return nil, status.Errorf(codes.PermissionDenied, "role %s is not permitted for this action", p.Role)
}

// HashToken hashes a JWT jti with SHA-256 for safe database storage.
func HashToken(jti string) string {
	sum := sha256.Sum256([]byte(jti))
	return hex.EncodeToString(sum[:])
}

// HashPassword hashes a plaintext password with Argon2id.
func HashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate salt: %w", err)
	}
	hash := argon2.IDKey([]byte(password), salt, 1, 64*1024, 4, 32)
	return fmt.Sprintf("argon2id$%s$%s",
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(hash),
	), nil
}

// VerifyPassword compares a plaintext password against an Argon2id hash.
func VerifyPassword(password, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 3 || parts[0] != "argon2id" {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[1])
	if err != nil {
		return false
	}
	expected, err := base64.RawStdEncoding.DecodeString(parts[2])
	if err != nil {
		return false
	}
	computed := argon2.IDKey([]byte(password), salt, 1, 64*1024, 4, uint32(len(expected)))
	return subtle.ConstantTimeCompare(computed, expected) == 1
}

// SlidingWindowLimiter provides an in-memory per-key rate limiter.
type SlidingWindowLimiter struct {
	mu      sync.Mutex
	limit   int
	window  time.Duration
	entries map[string][]time.Time
}

func NewSlidingWindowLimiter(limit int, window time.Duration) *SlidingWindowLimiter {
	return &SlidingWindowLimiter{
		limit:   limit,
		window:  window,
		entries: make(map[string][]time.Time),
	}
}

func (l *SlidingWindowLimiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now().UTC()
	cutoff := now.Add(-l.window)

	// Evict stale entries periodically to prevent unbounded map growth.
	if len(l.entries) > 1000 {
		for k, v := range l.entries {
			if len(v) == 0 || !v[len(v)-1].After(cutoff) {
				delete(l.entries, k)
			}
		}
	}

	times := l.entries[key]
	kept := times[:0]
	for _, t := range times {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= l.limit {
		l.entries[key] = kept
		return false
	}
	l.entries[key] = append(kept, now)
	return true
}

// IsTrustedProxy reports whether the given IP belongs to loopback or a private network
// (e.g., local Caddy or Docker bridge reverse proxy).
func IsTrustedProxy(host string) bool {
	ip := net.ParseIP(strings.TrimSpace(host))
	if ip == nil {
		return false
	}
	return ip.IsLoopback() || ip.IsPrivate()
}

// ExtractClientIP returns the client IP for rate limiting, trusting X-Forwarded-For
// only when the immediate peer (remoteAddr) is a trusted loopback/private proxy.
func ExtractClientIP(remoteAddr, xForwardedFor string) string {
	host := strings.TrimSpace(remoteAddr)
	if h, _, err := net.SplitHostPort(host); err == nil && h != "" {
		host = h
	}
	if IsTrustedProxy(host) {
		if xff := strings.TrimSpace(xForwardedFor); xff != "" {
			parts := strings.Split(xff, ",")
			// Walk from right to left to find the rightmost untrusted client IP.
			for i := len(parts) - 1; i >= 0; i-- {
				candidate := strings.TrimSpace(parts[i])
				if candidate == "" {
					continue
				}
				if !IsTrustedProxy(candidate) {
					return candidate
				}
			}
			if first := strings.TrimSpace(parts[0]); first != "" {
				return first
			}
		}
	}
	if host != "" {
		return host
	}
	return "unknown"
}
