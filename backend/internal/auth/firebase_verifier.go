package auth

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strings"

	firebase "firebase.google.com/go/v4"
	fbauth "firebase.google.com/go/v4/auth"
	"google.golang.org/api/option"
)

// Verifier kinds reported by VerifierKind and exposed on the /healthz endpoint.
const (
	VerifierKindFirebaseEmulator = "firebase-emulator"
	VerifierKindFirebaseAdmin    = "firebase-admin"
	VerifierKindGoogle           = "google"
	VerifierKindUnconfigured     = "unconfigured"
)

// FirebaseTokenVerifier verifies Firebase ID tokens issued by Firebase Auth (Web & Flutter Google Sign-In).
type FirebaseTokenVerifier struct {
	client *fbauth.Client
	mode   string
}

func NewFirebaseTokenVerifier(ctx context.Context, credentialsFile string) (*FirebaseTokenVerifier, error) {
	app, err := firebase.NewApp(ctx, nil, option.WithCredentialsFile(credentialsFile))
	if err != nil {
		return nil, fmt.Errorf("init firebase app: %w", err)
	}
	client, err := app.Auth(ctx)
	if err != nil {
		return nil, fmt.Errorf("init firebase auth client: %w", err)
	}
	return &FirebaseTokenVerifier{client: client, mode: VerifierKindFirebaseAdmin}, nil
}

// NewFirebaseEmulatorVerifier initializes Firebase Auth Admin SDK targeting the local
// Firebase Auth Emulator (requires FIREBASE_AUTH_EMULATOR_HOST to be set, e.g. 127.0.0.1:9099).
func NewFirebaseEmulatorVerifier(ctx context.Context, projectID string) (*FirebaseTokenVerifier, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		projectID = "dengler-fc2a8"
	}
	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, option.WithoutAuthentication())
	if err != nil {
		return nil, fmt.Errorf("init firebase emulator app: %w", err)
	}
	client, err := app.Auth(ctx)
	if err != nil {
		return nil, fmt.Errorf("init firebase emulator auth client: %w", err)
	}
	return &FirebaseTokenVerifier{client: client, mode: VerifierKindFirebaseEmulator}, nil
}

// VerifierKind returns a short label describing how Firebase/Google ID tokens are verified.
// The dev runner uses it (via /healthz) to detect reused backends that were started
// before the Firebase Auth Emulator environment was configured.
func VerifierKind(v GoogleTokenVerifier) string {
	switch verifier := v.(type) {
	case *FirebaseTokenVerifier:
		if verifier != nil && verifier.mode != "" {
			return verifier.mode
		}
		return VerifierKindFirebaseAdmin
	case *DefaultGoogleVerifier:
		if verifier != nil && verifier.clientID != "" {
			return VerifierKindGoogle
		}
		return VerifierKindUnconfigured
	default:
		return "unknown"
	}
}

func (v *FirebaseTokenVerifier) Verify(ctx context.Context, rawToken string) (*GoogleIdentity, error) {
	tok, err := v.client.VerifyIDToken(ctx, rawToken)
	if err != nil {
		return nil, fmt.Errorf("verify firebase id token: %w", err)
	}
	email, _ := tok.Claims["email"].(string)
	emailVerified, _ := tok.Claims["email_verified"].(bool)
	phoneNumber, _ := tok.Claims["phone_number"].(string)
	name, _ := tok.Claims["name"].(string)
	picture, _ := tok.Claims["picture"].(string)
	if tok.UID == "" {
		return nil, fmt.Errorf("firebase token missing uid")
	}

	switch tok.Firebase.SignInProvider {
	case "", "google.com":
		if email == "" || !emailVerified {
			return nil, fmt.Errorf("google token missing verified email")
		}
	case "phone":
		phoneNumber = strings.TrimSpace(phoneNumber)
		if phoneNumber == "" {
			return nil, fmt.Errorf("phone token missing verified phone number")
		}
		// Never trust an unverified email claim on a phone-auth token (prevents email-based account takeover).
		if email == "" || !emailVerified {
			digits := strings.Map(func(r rune) rune {
				if r >= '0' && r <= '9' {
					return r
				}
				return -1
			}, phoneNumber)
			if digits == "" {
				digits = tok.UID
			}
			email = digits + "@phone.dengler.local"
		}
		if name == "" {
			name = phoneNumber
		}
	default:
		return nil, fmt.Errorf("only google or phone verification is supported (got %s)", tok.Firebase.SignInProvider)
	}

	if name == "" {
		name = strings.Split(email, "@")[0]
	}
	return &GoogleIdentity{
		Sub:       tok.UID,
		Email:     strings.ToLower(strings.TrimSpace(email)),
		Name:      name,
		AvatarURL: picture,
	}, nil
}

// NewFirebaseOrGoogleVerifier prefers the Firebase Auth Emulator when FIREBASE_AUTH_EMULATOR_HOST is set,
// otherwise prefers Firebase Admin SDK when credentialsFile exists,
// and falls back to direct Google OAuth ID token verification otherwise.
func NewFirebaseOrGoogleVerifier(ctx context.Context, credentialsFile, projectID, googleClientID string, logger *slog.Logger) GoogleTokenVerifier {
	if emulatorHost := strings.TrimSpace(os.Getenv("FIREBASE_AUTH_EMULATOR_HOST")); emulatorHost != "" {
		fb, err := NewFirebaseEmulatorVerifier(ctx, projectID)
		if err == nil {
			if logger != nil {
				logger.Info("firebase auth emulator verifier enabled", "emulator_host", emulatorHost, "project_id", projectID)
			}
			return fb
		}
		if logger != nil {
			logger.Warn("failed to initialize firebase auth emulator verifier", "emulator_host", emulatorHost, "err", err)
		}
	}
	if credentialsFile != "" {
		if _, err := os.Stat(credentialsFile); err == nil {
			fb, err := NewFirebaseTokenVerifier(ctx, credentialsFile)
			if err == nil {
				if logger != nil {
					logger.Info("firebase admin auth verifier enabled", "credentials_file", credentialsFile)
				}
				return fb
			}
			if logger != nil {
				logger.Warn("failed to initialize firebase admin verifier, falling back to google idtoken", "err", err)
			}
		}
	}
	clientID := strings.TrimSpace(googleClientID)
	if logger != nil {
		if clientID == "" {
			logger.Warn("google sign-in verifier is not configured",
				"hint", "set FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 and restart the backend for the local Firebase Auth Emulator, or configure FIREBASE_CREDENTIALS_FILE / GOOGLE_CLIENT_ID")
		} else {
			logger.Info("google sign-in uses direct Google ID token verification", "google_client_id_configured", true)
		}
	}
	return NewDefaultGoogleVerifier(clientID)
}
