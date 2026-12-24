package server

import (
	"math"
	"testing"
)

func TestExtractCoordsFromMapsURL(t *testing.T) {
	cases := []struct {
		name    string
		input   string
		wantLat float64
		wantLng float64
		wantOK  bool
	}{
		{
			name:    "direct lat lng",
			input:   "11.528559982190956, 104.81327229474547",
			wantLat: 11.528559982190956,
			wantLng: 104.81327229474547,
			wantOK:  true,
		},
		{
			name:    "google maps place 3d 4d prefers pin",
			input:   "https://www.google.com/maps/place/Test/@11.5000,104.8000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d11.52856!4d104.81327",
			wantLat: 11.52856,
			wantLng: 104.81327,
			wantOK:  true,
		},
		{
			name:    "google maps @lat,lng",
			input:   "https://www.google.com/maps/@11.52856,104.81327,15z",
			wantLat: 11.52856,
			wantLng: 104.81327,
			wantOK:  true,
		},
		{
			name:    "google maps query q=lat,lng",
			input:   "https://maps.google.com/?q=11.52856,104.81327",
			wantLat: 11.52856,
			wantLng: 104.81327,
			wantOK:  true,
		},
		{
			name:    "google maps search with plus after comma",
			input:   "https://www.google.com/maps/search/11.528582,+104.813318?entry=tts",
			wantLat: 11.528582,
			wantLng: 104.813318,
			wantOK:  true,
		},
		{
			name:   "short share link without inline coords",
			input:  "https://maps.app.goo.gl/hhrh5WBP49hWpAHq5",
			wantOK: false,
		},
		{
			name:   "out of range coords",
			input:  "95.123, 104.813",
			wantOK: false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			lat, lng, ok := extractCoordsFromMapsURL(tc.input)
			if ok != tc.wantOK {
				t.Fatalf("got ok=%v, want %v", ok, tc.wantOK)
			}
			if !ok {
				return
			}
			if math.Abs(lat-tc.wantLat) > 1e-6 || math.Abs(lng-tc.wantLng) > 1e-6 {
				t.Fatalf("got (%v, %v), want (%v, %v)", lat, lng, tc.wantLat, tc.wantLng)
			}
		})
	}
}

func TestIsAllowedMapsHost(t *testing.T) {
	if !isAllowedMapsHost("maps.app.goo.gl") {
		t.Fatal("expected maps.app.goo.gl to be allowed")
	}
	if !isAllowedMapsHost("www.google.com") {
		t.Fatal("expected www.google.com to be allowed")
	}
	if isAllowedMapsHost("evil.example.com") {
		t.Fatal("expected evil.example.com to be rejected")
	}
}

