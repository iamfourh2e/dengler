package auth

import (
	"context"
	"testing"
)

func TestFirebaseAuthEmulatorVerifierInitializesWithoutCredentials(t *testing.T) {
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")

	v := NewFirebaseOrGoogleVerifier(context.Background(), "/nonexistent/firebase-admin.json", "dengler-fc2a8", "", nil)
	fbVerifier, ok := v.(*FirebaseTokenVerifier)
	if !ok || fbVerifier == nil {
		t.Fatalf("expected non-nil *FirebaseTokenVerifier when FIREBASE_AUTH_EMULATOR_HOST is set, got %T", v)
	}
}
