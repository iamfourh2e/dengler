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

func TestExtractGoogleMapsPlaceNameAndMeta(t *testing.T) {
	u := "https://www.google.com/maps/place/Kaiyo+Cafe+%26+Eatery+%7C+%E1%9E%81%E1%9F%83%E1%9E%99%E1%9F%89%E1%9E%BC/@13.1100202,103.1744572,3790m/data=!3m1!1e3!4m6!3m5!1s0x3105354fc490082b:0xdc4fff94ca3aa04d!8m2!3d13.1115625!4d103.1656875!16s%2Fg%2F11xvlxh74h"
	lat, lng, ok := extractCoordsFromMapsURL(u)
	if !ok || math.Abs(lat-13.1115625) > 1e-6 || math.Abs(lng-103.1656875) > 1e-6 {
		t.Fatalf("expected pin (13.1115625, 103.1656875), got (%v, %v, %v)", lat, lng, ok)
	}
	rawName := extractPlaceNameFromMapsURL(u)
	pn, en, km := splitBilingualPlaceName(rawName)
	if pn != "Kaiyo Cafe & Eatery | ខៃយ៉ូ" || en != "Kaiyo Cafe & Eatery" || km != "ខៃយ៉ូ" {
		t.Fatalf("unexpected split: pn=%q en=%q km=%q", pn, en, km)
	}

	sampleHTML := `<meta content="Kaiyo Cafe &amp; Eatery | ខៃយ៉ូ · 4568+J79, ក្រុងបាត់ដំបង" property="og:title">` +
		`<meta content="https://lh3.googleusercontent.com/grass-cs/sample=w900-h900-p-k-no" property="og:image">` +
		`<meta content="★★★★★ · ហាង​កាហ្វេ" property="og:description">`
	pn2, img2, desc2 := extractGoogleMapsHTMLMeta(sampleHTML, u)
	if pn2 != "Kaiyo Cafe & Eatery | ខៃយ៉ូ" {
		t.Fatalf("unexpected og:title place name: %q", pn2)
	}
	if img2 != "https://lh3.googleusercontent.com/grass-cs/sample=w900-h900-p-k-no" {
		t.Fatalf("unexpected og:image: %q", img2)
	}
	if desc2 == "" {
		t.Fatal("expected non-empty description")
	}
	if isValidGooglePlacePhotoURL("https://maps.google.com/maps/api/staticmap?center=13,103") {
		t.Fatal("expected staticmap fallback to be filtered out")
	}
}

