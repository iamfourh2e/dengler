package server

import "testing"

func TestIsLocalDevOrigin(t *testing.T) {
	allowed := []string{
		"http://localhost:5173",
		"http://127.0.0.1:5173",
		"http://192.168.1.3:5173",
		"http://10.0.0.12:5173",
		"http://172.16.0.5:5173",
		"http://my-mac.local:5173",
	}
	for _, origin := range allowed {
		if !isLocalDevOrigin(origin) {
			t.Errorf("expected %q to be allowed in local dev", origin)
		}
	}

	rejected := []string{
		"https://evil.com",
		"http://evil.com",
		"http://8.8.8.8:5173",
		"https://192.168.1.3:5173",
		"",
	}
	for _, origin := range rejected {
		if isLocalDevOrigin(origin) {
			t.Errorf("expected %q to be rejected", origin)
		}
	}
}
