package auth

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
)

func TestFirebaseAuthEmulatorVerifierInitializesWithoutCredentials(t *testing.T) {
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")

	v := NewFirebaseOrGoogleVerifier(context.Background(), "/nonexistent/firebase-admin.json", "dengler-fc2a8", "", nil)
	fbVerifier, ok := v.(*FirebaseTokenVerifier)
	if !ok || fbVerifier == nil {
		t.Fatalf("expected non-nil *FirebaseTokenVerifier when FIREBASE_AUTH_EMULATOR_HOST is set, got %T", v)
	}
	if kind := VerifierKind(v); kind != VerifierKindFirebaseEmulator {
		t.Fatalf("expected verifier kind %q, got %q", VerifierKindFirebaseEmulator, kind)
	}
}

func TestFirebaseOrGoogleVerifierWarnsWhenUnconfigured(t *testing.T) {
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))

	v := NewFirebaseOrGoogleVerifier(context.Background(), "/nonexistent/firebase-admin.json", "dengler-fc2a8", "", logger)
	if _, ok := v.(*DefaultGoogleVerifier); !ok {
		t.Fatalf("expected *DefaultGoogleVerifier fallback, got %T", v)
	}
	if kind := VerifierKind(v); kind != VerifierKindUnconfigured {
		t.Fatalf("expected verifier kind %q, got %q", VerifierKindUnconfigured, kind)
	}
	logs := buf.String()
	if !strings.Contains(logs, "google sign-in verifier is not configured") || !strings.Contains(logs, "FIREBASE_AUTH_EMULATOR_HOST") {
		t.Fatalf("expected startup warning with emulator hint, got logs: %s", logs)
	}

	_, err := v.Verify(context.Background(), "bad-token")
	if err == nil {
		t.Fatal("expected error from unconfigured verifier")
	}
	if !strings.Contains(err.Error(), "FIREBASE_AUTH_EMULATOR_HOST") || !strings.Contains(err.Error(), "GOOGLE_CLIENT_ID") {
		t.Fatalf("expected actionable verification error, got: %v", err)
	}
}

func TestVerifierKindForDefaultGoogleVerifier(t *testing.T) {
	if got := VerifierKind(NewDefaultGoogleVerifier("  ")); got != VerifierKindUnconfigured {
		t.Fatalf("empty client id: got %q, want %q", got, VerifierKindUnconfigured)
	}
	if got := VerifierKind(NewDefaultGoogleVerifier("client-id")); got != VerifierKindGoogle {
		t.Fatalf("configured client id: got %q, want %q", got, VerifierKindGoogle)
	}
}
