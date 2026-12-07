package media

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFirebaseObjectPathAndDownloadURL(t *testing.T) {
	if got := firebaseObjectPath("sub-123.mp3"); got != "audio/sub-123.mp3" {
		t.Fatalf("firebaseObjectPath(mp3) = %q, want audio/sub-123.mp3", got)
	}
	if got := firebaseObjectPath("../evil/sub-123.jpg"); got != "images/sub-123.jpg" {
		t.Fatalf("firebaseObjectPath(jpg) = %q, want images/sub-123.jpg", got)
	}
	if got := firebaseObjectPath("clip.mp4"); got != "video/clip.mp4" {
		t.Fatalf("firebaseObjectPath(mp4) = %q, want video/clip.mp4", got)
	}

	gotURL := firebaseDownloadURL("dengler-fc2a8.firebasestorage.app", "audio/sub-123.mp3", "tok-abc")
	wantURL := "https://firebasestorage.googleapis.com/v0/b/dengler-fc2a8.firebasestorage.app/o/audio%2Fsub-123.mp3?alt=media&token=tok-abc"
	if gotURL != wantURL {
		t.Fatalf("firebaseDownloadURL() = %q, want %q", gotURL, wantURL)
	}
}

func TestCandidateBuckets(t *testing.T) {
	if got := candidateBuckets("", "gs://custom-bucket.firebasestorage.app/"); len(got) != 1 || got[0] != "custom-bucket.firebasestorage.app" {
		t.Fatalf("explicit bucket = %v", got)
	}

	credFile := filepath.Join(t.TempDir(), "sa.json")
	if err := os.WriteFile(credFile, []byte(`{"project_id":"dengler-fc2a8"}`), 0o600); err != nil {
		t.Fatalf("write sa.json: %v", err)
	}
	got := candidateBuckets(credFile, "")
	if len(got) != 2 || got[0] != "dengler-fc2a8.firebasestorage.app" || got[1] != "dengler-fc2a8.appspot.com" {
		t.Fatalf("derived buckets = %v", got)
	}
}
