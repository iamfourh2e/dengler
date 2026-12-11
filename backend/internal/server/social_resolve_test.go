package server

import "testing"

func TestBuildSocialEmbedURL(t *testing.T) {
	cases := []struct {
		name     string
		url      string
		wantPlay bool
	}{
		{"youtube watch", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", true},
		{"youtube shorts", "https://youtube.com/shorts/abcDEF12345", true},
		{"youtu.be", "https://youtu.be/dQw4w9WgXcQ", true},
		{"youtube channel", "https://www.youtube.com/@cambodiatravel", false},
		{"tiktok video", "https://www.tiktok.com/@dengler/video/7351234567890123456", true},
		{"tiktok photo", "https://www.tiktok.com/@dengler/photo/7351234567890123456", true},
		{"tiktok profile", "https://www.tiktok.com/@dengler", false},
		{"facebook reel", "https://www.facebook.com/reel/123456789012345", true},
		{"facebook video", "https://www.facebook.com/page/videos/123456789012345", true},
		{"facebook watch", "https://www.facebook.com/watch?v=123456789012345", true},
		{"facebook profile", "https://www.facebook.com/somepage", false},
		{"facebook share unresolved", "https://www.facebook.com/share/v/abc123/", false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			embed := buildSocialEmbedURL(tc.url)
			if tc.wantPlay && embed == "" {
				t.Fatalf("expected embed URL for %q, got empty", tc.url)
			}
			if !tc.wantPlay && embed != "" {
				t.Fatalf("expected empty embed URL for %q, got %q", tc.url, embed)
			}
		})
	}
}
