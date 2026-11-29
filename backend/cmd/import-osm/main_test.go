package main

import "testing"

func TestExtractLocalizedNames(t *testing.T) {
	en, km := extractLocalizedNames(map[string]string{
		"name":    "វត្តភ្នំ",
		"name:en": "Wat Phnom",
	})
	if en != "Wat Phnom" || km != "វត្តភ្នំ" {
		t.Fatalf("unexpected names: en=%q km=%q", en, km)
	}

	en2, km2 := extractLocalizedNames(map[string]string{
		"name": "Bousra Waterfall",
	})
	if en2 != "Bousra Waterfall" || km2 != "" {
		t.Fatalf("unexpected fallback names: en=%q km=%q", en2, km2)
	}
}

func TestMapOSMCategoryAndSafety(t *testing.T) {
	cases := []struct {
		tags map[string]string
		cat  string
		safe string
	}{
		{map[string]string{"tourism": "camp_site"}, "CAMPING", "CAUTION"},
		{map[string]string{"waterway": "waterfall"}, "ATTRACTION", "CAUTION"},
		{map[string]string{"amenity": "hospital"}, "EMERGENCY_MEDICAL", "SAFE"},
		{map[string]string{"amenity": "police"}, "POLICE_TOURIST", "SAFE"},
		{map[string]string{"amenity": "fuel"}, "FUEL_CHARGING", "SAFE"},
		{map[string]string{"amenity": "drinking_water"}, "WATER_SOURCE", "SAFE"},
	}
	for _, tc := range cases {
		cat, safe := mapOSMCategoryAndSafety(tc.tags)
		if cat != tc.cat || safe != tc.safe {
			t.Fatalf("tags=%v got (%s,%s), want (%s,%s)", tc.tags, cat, safe, tc.cat, tc.safe)
		}
	}
}

func TestInferProvince(t *testing.T) {
	if got := inferProvince(103.8564, 13.3633); got != "SIEM_REAP" {
		t.Fatalf("expected SIEM_REAP, got %s", got)
	}
	if got := inferProvince(104.9282, 11.5564); got != "PHNOM_PENH" {
		t.Fatalf("expected PHNOM_PENH, got %s", got)
	}
	if got := inferProvince(103.2022, 13.0957); got != "BATTAMBANG" {
		t.Fatalf("expected BATTAMBANG, got %s", got)
	}
}
