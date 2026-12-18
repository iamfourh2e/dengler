package auth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"google.golang.org/api/idtoken"
)

// GoogleIdentity is the verified identity extracted from a Google ID token.
type GoogleIdentity struct {
	Sub       string
	Email     string
	Name      string
	AvatarURL string
}

// GoogleTokenVerifier verifies a Google ID token and returns its identity claims.
type GoogleTokenVerifier interface {
	Verify(ctx context.Context, idToken string) (*GoogleIdentity, error)
}

type DefaultGoogleVerifier struct {
	clientID string
}

func NewDefaultGoogleVerifier(clientID string) *DefaultGoogleVerifier {
	return &DefaultGoogleVerifier{clientID: strings.TrimSpace(clientID)}
}

func (v *DefaultGoogleVerifier) Verify(ctx context.Context, rawToken string) (*GoogleIdentity, error) {
	if v.clientID == "" {
		return nil, fmt.Errorf("google sign-in is not configured: restart the backend with FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 for the local Firebase Auth Emulator, or set GOOGLE_CLIENT_ID")
	}
	payload, err := idtoken.Validate(ctx, rawToken, v.clientID)
	if err != nil {
		return nil, fmt.Errorf("invalid google id token: %w", err)
	}
	email, _ := payload.Claims["email"].(string)
	emailVerified, _ := payload.Claims["email_verified"].(bool)
	name, _ := payload.Claims["name"].(string)
	picture, _ := payload.Claims["picture"].(string)
	if email == "" || payload.Subject == "" || !emailVerified {
		return nil, fmt.Errorf("google token missing verified email or subject")
	}
	if name == "" {
		name = strings.Split(email, "@")[0]
	}
	return &GoogleIdentity{
		Sub:       payload.Subject,
		Email:     strings.ToLower(email),
		Name:      name,
		AvatarURL: picture,
	}, nil
}

type jwtClaims struct {
	Role string `json:"role"`
	jwt.RegisteredClaims
}

type Service struct {
	repo           Repository
	jwtSecret      []byte
	jwtExpiry      time.Duration
	googleVerifier GoogleTokenVerifier
	loginLimiter   *SlidingWindowLimiter
}

func NewService(repo Repository, jwtSecret string, jwtExpiry time.Duration, verifier GoogleTokenVerifier) *Service {
	if jwtExpiry <= 0 {
		jwtExpiry = 24 * time.Hour
	}
	return &Service{
		repo:           repo,
		jwtSecret:      []byte(jwtSecret),
		jwtExpiry:      jwtExpiry,
		googleVerifier: verifier,
		loginLimiter:   NewSlidingWindowLimiter(5, 15*time.Minute),
	}
}

type AuthResult struct {
	User        *User
	AccessToken string
	ExpiresAt   time.Time
}

func (s *Service) Login(ctx context.Context, email, password, rateLimitKey string) (*AuthResult, error) {
	normEmail := strings.ToLower(strings.TrimSpace(email))
	if normEmail == "" || password == "" {
		return nil, ErrInvalidCredentials
	}
	if !s.loginLimiter.Allow(rateLimitKey + ":" + normEmail) {
		return nil, ErrRateLimited
	}

	user, err := s.repo.GetUserByEmail(ctx, normEmail)
	if err != nil {
		return nil, ErrInvalidCredentials
	}
	if !user.IsActive || user.PasswordHash == "" || !VerifyPassword(password, user.PasswordHash) {
		return nil, ErrInvalidCredentials
	}

	return s.issueSession(ctx, user)
}

// Register creates a standard USER account with email + Argon2id password and issues a session.
func (s *Service) Register(ctx context.Context, email, password, displayName, rateLimitKey string) (*AuthResult, error) {
	normEmail := strings.ToLower(strings.TrimSpace(email))
	if !strings.Contains(normEmail, "@") || len(password) < 6 {
		return nil, fmt.Errorf("%w: valid email and password (min 6 chars) required", ErrInvalidInput)
	}
	if !s.loginLimiter.Allow("reg:" + rateLimitKey) {
		return nil, ErrRateLimited
	}

	_, err := s.repo.GetUserByEmail(ctx, normEmail)
	if err == nil {
		return nil, ErrEmailExists
	}
	if !errors.Is(err, ErrUserNotFound) {
		return nil, err
	}

	hash, err := HashPassword(password)
	if err != nil {
		return nil, fmt.Errorf("hash password: %w", err)
	}

	name := strings.TrimSpace(displayName)
	if name == "" {
		name = strings.Split(normEmail, "@")[0]
	}

	user, err := s.repo.UpsertUser(ctx, &User{
		Email:        normEmail,
		PasswordHash: hash,
		DisplayName:  name,
		Role:         RoleUser,
		IsActive:     true,
	})
	if err != nil {
		return nil, err
	}
	return s.issueSession(ctx, user)
}

// GuestSignIn creates or reuses a device-bound USER session with no password or external OAuth required.
func (s *Service) GuestSignIn(ctx context.Context, displayName, deviceID, rateLimitKey string) (*AuthResult, error) {
	if !s.loginLimiter.Allow("guest:" + rateLimitKey) {
		return nil, ErrRateLimited
	}

	name := strings.TrimSpace(displayName)
	if name == "" {
		name = "Guest Traveler"
	}

	cleanDeviceID := strings.TrimSpace(deviceID)
	var guestEmail string
	if cleanDeviceID != "" {
		sum := sha256.Sum256([]byte(cleanDeviceID))
		guestEmail = fmt.Sprintf("guest-%s@guest.dengler.local", hex.EncodeToString(sum[:6]))
		if existing, err := s.repo.GetUserByEmail(ctx, guestEmail); err == nil && existing != nil && existing.IsActive {
			changed := false
			if existing.DeviceID == "" {
				existing.DeviceID = cleanDeviceID
				changed = true
			}
			if displayName != "" && (existing.DisplayName == "" || existing.DisplayName == "Guest Traveler") {
				existing.DisplayName = name
				changed = true
			}
			if changed {
				if updated, upErr := s.repo.UpsertUser(ctx, existing); upErr == nil {
					existing = updated
				}
			}
			return s.issueSession(ctx, existing)
		}
	} else {
		guestID := uuid.NewString()[:8]
		guestEmail = fmt.Sprintf("guest-%s@guest.dengler.local", guestID)
	}

	user, err := s.repo.UpsertUser(ctx, &User{
		Email:       guestEmail,
		DeviceID:    cleanDeviceID,
		DisplayName: name,
		Role:        RoleUser,
		IsActive:    true,
	})
	if err != nil {
		return nil, err
	}
	return s.issueSession(ctx, user)
}

// UpgradeGuest converts an active Guest account in-place into a permanent email/password account,
// preserving the user's ID, bookmarks, likes, comments, and submissions.
func (s *Service) UpgradeGuest(ctx context.Context, currentUserID, email, password, displayName string) (*AuthResult, error) {
	normEmail := strings.ToLower(strings.TrimSpace(email))
	if !strings.Contains(normEmail, "@") || len(password) < 6 {
		return nil, fmt.Errorf("%w: valid email and password (min 6 chars) required", ErrInvalidInput)
	}

	if existing, err := s.repo.GetUserByEmail(ctx, normEmail); err == nil && existing != nil && existing.ID != currentUserID {
		return nil, ErrEmailExists
	} else if err != nil && !errors.Is(err, ErrUserNotFound) {
		return nil, err
	}

	currentUser, err := s.repo.GetUserByID(ctx, currentUserID)
	if err != nil {
		return nil, err
	}
	if !strings.HasSuffix(currentUser.Email, "@guest.dengler.local") {
		return nil, fmt.Errorf("%w: only guest accounts can be upgraded via this endpoint", ErrInvalidInput)
	}

	hash, err := HashPassword(password)
	if err != nil {
		return nil, fmt.Errorf("hash password: %w", err)
	}

	name := strings.TrimSpace(displayName)
	if name == "" {
		if currentUser.DisplayName != "" && currentUser.DisplayName != "Guest Traveler" {
			name = currentUser.DisplayName
		} else {
			name = strings.Split(normEmail, "@")[0]
		}
	}

	currentUser.Email = normEmail
	currentUser.PasswordHash = hash
	currentUser.DisplayName = name
	updated, err := s.repo.UpsertUser(ctx, currentUser)
	if err != nil {
		return nil, err
	}
	return s.issueSession(ctx, updated)
}

func (s *Service) GoogleSignIn(ctx context.Context, rawIDToken string) (*AuthResult, error) {
	if strings.TrimSpace(rawIDToken) == "" {
		return nil, ErrInvalidCredentials
	}
	if s.googleVerifier == nil {
		return nil, fmt.Errorf("google sign-in verifier not configured")
	}

	ident, err := s.googleVerifier.Verify(ctx, rawIDToken)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidCredentials, err)
	}

	user, err := s.repo.GetUserByGoogleSub(ctx, ident.Sub)
	if errors.Is(err, ErrUserNotFound) {
		// Check if an account with the same email already exists (e.g., seeded Approver/Admin).
		user, err = s.repo.GetUserByEmail(ctx, ident.Email)
		if errors.Is(err, ErrUserNotFound) {
			user, err = s.repo.UpsertUser(ctx, &User{
				Email:       ident.Email,
				GoogleSub:   ident.Sub,
				DisplayName: ident.Name,
				AvatarURL:   ident.AvatarURL,
				Role:        RoleUser,
				IsActive:    true,
			})
			if err != nil {
				return nil, err
			}
		} else if err != nil {
			return nil, err
		} else {
			user.GoogleSub = ident.Sub
			if ident.Name != "" && (user.DisplayName == "" || user.DisplayName == "Guest Traveler") {
				user.DisplayName = ident.Name
			}
			if ident.AvatarURL != "" {
				user.AvatarURL = ident.AvatarURL
			}
			user, err = s.repo.UpsertUser(ctx, user)
			if err != nil {
				return nil, err
			}
		}
	} else if err != nil {
		return nil, err
	} else {
		// Sync updated name/avatar from Google/Facebook on returning sign-ins
		changed := false
		if ident.Name != "" && (user.DisplayName == "" || user.DisplayName == "Guest Traveler") {
			user.DisplayName = ident.Name
			changed = true
		}
		if ident.AvatarURL != "" && user.AvatarURL != ident.AvatarURL {
			user.AvatarURL = ident.AvatarURL
			changed = true
		}
		if changed {
			if updated, upErr := s.repo.UpsertUser(ctx, user); upErr == nil {
				user = updated
			}
		}
	}

	if !user.IsActive {
		return nil, ErrInvalidCredentials
	}
	return s.issueSession(ctx, user)
}

// LinkSocialAccount links a Google or Facebook Firebase identity to the currently signed-in account
// (for example, upgrading a Guest session to a permanent Google/Facebook account), or switches to the
// existing social account if that social identity is already registered.
func (s *Service) LinkSocialAccount(ctx context.Context, currentUserID, rawIDToken string) (*AuthResult, error) {
	if strings.TrimSpace(rawIDToken) == "" {
		return nil, ErrInvalidCredentials
	}
	if s.googleVerifier == nil {
		return nil, fmt.Errorf("social sign-in verifier not configured")
	}
	ident, err := s.googleVerifier.Verify(ctx, rawIDToken)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidCredentials, err)
	}

	// If another user already owns this social sub or email, sign into that account instead of duplicating.
	if existing, err := s.repo.GetUserByGoogleSub(ctx, ident.Sub); err == nil {
		if !existing.IsActive {
			return nil, ErrInvalidCredentials
		}
		return s.issueSession(ctx, existing)
	}
	if existing, err := s.repo.GetUserByEmail(ctx, ident.Email); err == nil && existing.ID != currentUserID {
		existing.GoogleSub = ident.Sub
		if ident.AvatarURL != "" {
			existing.AvatarURL = ident.AvatarURL
		}
		if ident.Name != "" && existing.DisplayName == "" {
			existing.DisplayName = ident.Name
		}
		if !existing.IsActive {
			return nil, ErrInvalidCredentials
		}
		updated, upErr := s.repo.UpsertUser(ctx, existing)
		if upErr != nil {
			return nil, upErr
		}
		return s.issueSession(ctx, updated)
	}

	cur, err := s.repo.GetUserByID(ctx, currentUserID)
	if err != nil {
		return nil, err
	}
	if !cur.IsActive {
		return nil, ErrInvalidCredentials
	}
	if strings.HasSuffix(cur.Email, "@guest.dengler.local") || cur.Email == "" {
		cur.Email = ident.Email
	}
	cur.GoogleSub = ident.Sub
	if ident.Name != "" && (cur.DisplayName == "" || cur.DisplayName == "Guest Traveler") {
		cur.DisplayName = ident.Name
	}
	if ident.AvatarURL != "" {
		cur.AvatarURL = ident.AvatarURL
	}
	updated, err := s.repo.UpsertUser(ctx, cur)
	if err != nil {
		return nil, err
	}
	return s.issueSession(ctx, updated)
}

func (s *Service) Logout(ctx context.Context, tokenHash string) error {
	if tokenHash == "" {
		return nil
	}
	return s.repo.RevokeSession(ctx, tokenHash)
}

func (s *Service) GetUserByID(ctx context.Context, id string) (*User, error) {
	return s.repo.GetUserByID(ctx, id)
}

func (s *Service) ListUsers(ctx context.Context) ([]*User, error) {
	return s.repo.ListUsers(ctx)
}

// UpdateUserAccess updates a user's role or active status while preventing self-demotion/self-lockout.
func (s *Service) UpdateUserAccess(ctx context.Context, actorID, targetID, role string, isActive *bool) (*User, error) {
	u, err := s.repo.GetUserByID(ctx, targetID)
	if err != nil {
		return nil, err
	}
	if role != "" {
		normRole := strings.TrimPrefix(strings.ToUpper(strings.TrimSpace(role)), "USER_ROLE_")
		if normRole != RoleUser && normRole != RoleApprover && normRole != RoleAdmin {
			return nil, fmt.Errorf("%w: invalid role %q", ErrInvalidInput, role)
		}
		if actorID == targetID && normRole != RoleAdmin {
			return nil, fmt.Errorf("%w: cannot remove your own ADMIN role", ErrInvalidInput)
		}
		u.Role = normRole
	}
	if isActive != nil {
		if actorID == targetID && !*isActive {
			return nil, fmt.Errorf("%w: cannot deactivate your own account", ErrInvalidInput)
		}
		u.IsActive = *isActive
	}
	return s.repo.UpsertUser(ctx, u)
}

func (s *Service) AuthenticateToken(ctx context.Context, rawToken string) (*Principal, error) {
	token, err := jwt.ParseWithClaims(rawToken, &jwtClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return s.jwtSecret, nil
	})
	if err != nil || !token.Valid {
		return nil, ErrSessionRevoked
	}

	claims, ok := token.Claims.(*jwtClaims)
	if !ok || claims.ID == "" || claims.Subject == "" {
		return nil, ErrSessionRevoked
	}

	tokenHash := HashToken(claims.ID)
	sess, err := s.repo.GetSessionByTokenHash(ctx, tokenHash)
	if err != nil {
		return nil, ErrSessionRevoked
	}
	if sess.RevokedAt != nil || time.Now().UTC().After(sess.ExpiresAt) {
		return nil, ErrSessionRevoked
	}

	user, err := s.repo.GetUserByID(ctx, claims.Subject)
	if err != nil || !user.IsActive {
		return nil, ErrSessionRevoked
	}

	return &Principal{
		UserID:    user.ID,
		Email:     user.Email,
		Role:      user.Role,
		TokenHash: tokenHash,
	}, nil
}

func (s *Service) issueSession(ctx context.Context, user *User) (*AuthResult, error) {
	now := time.Now().UTC()
	expiresAt := now.Add(s.jwtExpiry)
	jti := uuid.NewString()

	claims := jwtClaims{
		Role: user.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        jti,
			Subject:   user.ID,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	rawToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.jwtSecret)
	if err != nil {
		return nil, fmt.Errorf("sign jwt: %w", err)
	}

	if err := s.repo.CreateSession(ctx, &Session{
		UserID:    user.ID,
		TokenHash: HashToken(jti),
		ExpiresAt: expiresAt,
		CreatedAt: now,
	}); err != nil {
		return nil, fmt.Errorf("persist session: %w", err)
	}

	return &AuthResult{
		User:        user,
		AccessToken: rawToken,
		ExpiresAt:   expiresAt,
	}, nil
}
