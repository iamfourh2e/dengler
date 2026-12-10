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

// FirebaseTokenVerifier verifies Firebase ID tokens issued by Firebase Auth (Web & Flutter Google Sign-In).
type FirebaseTokenVerifier struct {
	client *fbauth.Client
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
	return &FirebaseTokenVerifier{client: client}, nil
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

// NewFirebaseOrGoogleVerifier prefers Firebase Admin SDK when credentialsFile exists,
// and falls back to direct Google OAuth ID token verification otherwise.
func NewFirebaseOrGoogleVerifier(ctx context.Context, credentialsFile, googleClientID string, logger *slog.Logger) GoogleTokenVerifier {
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
	return NewDefaultGoogleVerifier(googleClientID)
}
