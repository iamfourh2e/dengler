package media

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"
)

func TestDetectAllowedMedia(t *testing.T) {
	tests := []struct {
		name       string
		data       []byte
		headerType string
		filename   string
		wantOK     bool
		wantMIME   string
		wantExt    string
	}{
		{
			name:       "id3v2 mp3",
			data:       append([]byte("ID3\x04\x00\x00\x00\x00\x00\x00"), make([]byte, 32)...),
			headerType: "audio/mpeg",
			filename:   "song.mp3",
			wantOK:     true,
			wantMIME:   "audio/mpeg",
			wantExt:    ".mp3",
		},
		{
			name:       "raw mpeg sync mp3 with octet-stream header",
			data:       append([]byte{0xFF, 0xFB, 0x90, 0x64}, make([]byte, 32)...),
			headerType: "application/octet-stream",
			filename:   "track.mp3",
			wantOK:     true,
			wantMIME:   "audio/mpeg",
			wantExt:    ".mp3",
		},
		{
			name:       "zero-padded mp3 with audio/mp3 header",
			data:       append(make([]byte, 64), []byte{0xFF, 0xFB, 0x90, 0x64}...),
			headerType: "audio/mp3",
			filename:   "khmer-song.mp3",
			wantOK:     true,
			wantMIME:   "audio/mpeg",
			wantExt:    ".mp3",
		},
		{
			name:       "octet-stream binary with khmer mp3 filename",
			data:       bytes.Repeat([]byte{0x01, 0x02, 0x03, 0x04}, 16),
			headerType: "",
			filename:   "បទចម្រៀងខ្មែរ.mp3",
			wantOK:     true,
			wantMIME:   "audio/mpeg",
			wantExt:    ".mp3",
		},
		{
			name:       "m4a ftyp container",
			data:       append([]byte{0x00, 0x00, 0x00, 0x20, 'f', 't', 'y', 'p', 'M', '4', 'A', ' '}, make([]byte, 20)...),
			headerType: "audio/mp4",
			filename:   "voice.m4a",
			wantOK:     true,
			wantMIME:   "audio/mp4",
			wantExt:    ".m4a",
		},
		{
			name:       "wav riff header",
			data:       append([]byte("RIFF\x24\x00\x00\x00WAVEfmt "), make([]byte, 16)...),
			headerType: "application/octet-stream",
			filename:   "sound.wav",
			wantOK:     true,
			wantMIME:   "audio/wav",
			wantExt:    ".wav",
		},
		{
			name:       "ogg header",
			data:       append([]byte("OggS\x00\x02"), make([]byte, 20)...),
			headerType: "application/octet-stream",
			filename:   "clip.ogg",
			wantOK:     true,
			wantMIME:   "audio/ogg",
			wantExt:    ".ogg",
		},
		{
			name:       "reject html disguised as mp3",
			data:       []byte("<html><body><script>alert(1)</script></body></html>"),
			headerType: "audio/mpeg",
			filename:   "evil.mp3",
			wantOK:     false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			gotMIME, gotExt, gotOK := detectAllowedMedia(tc.data, tc.headerType, tc.filename)
			if gotOK != tc.wantOK {
				t.Fatalf("detectAllowedMedia() ok = %v, want %v (mime=%q)", gotOK, tc.wantOK, gotMIME)
			}
			if tc.wantOK {
				if gotMIME != tc.wantMIME || gotExt != tc.wantExt {
					t.Fatalf("detectAllowedMedia() = (%q, %q), want (%q, %q)", gotMIME, gotExt, tc.wantMIME, tc.wantExt)
				}
			}
		})
	}
}

func TestPublicUploadHandlerAndFileServerMP3(t *testing.T) {
	storage, err := NewLocalStorage(t.TempDir())
	if err != nil {
		t.Fatalf("NewLocalStorage: %v", err)
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	hdr := make(textproto.MIMEHeader)
	hdr.Set("Content-Disposition", `form-data; name="file"; filename="បទខ្មែរ.mp3"`)
	hdr.Set("Content-Type", "audio/mp3")
	part, err := writer.CreatePart(hdr)
	if err != nil {
		t.Fatalf("CreatePart: %v", err)
	}
	mp3Payload := append([]byte{0xFF, 0xFB, 0x90, 0x64}, bytes.Repeat([]byte{0x11}, 256)...)
	if _, err := part.Write(mp3Payload); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/v1/media/public", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.RemoteAddr = "127.0.0.1:12345"

	rec := httptest.NewRecorder()
	PublicUploadHandler(storage).ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("POST /v1/media/public status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var resp map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if !strings.HasPrefix(resp["url"], "/media/sub-") || !strings.HasSuffix(resp["url"], ".mp3") {
		t.Fatalf("unexpected url: %q", resp["url"])
	}
	if resp["content_type"] != "audio/mpeg" {
		t.Fatalf("unexpected content_type: %q", resp["content_type"])
	}
	if resp["title"] != "បទខ្មែរ" {
		t.Fatalf("unexpected title: %q, want %q", resp["title"], "បទខ្មែរ")
	}

	tracks, err := storage.ListAudio(req.Context())
	if err != nil {
		t.Fatalf("ListAudio: %v", err)
	}
	if len(tracks) != 1 || tracks[0].URL != resp["url"] || tracks[0].Title != "បទខ្មែរ" {
		t.Fatalf("ListAudio = %+v, want url=%q title=%q", tracks, resp["url"], "បទខ្មែរ")
	}

	getReq := httptest.NewRequest(http.MethodGet, resp["url"], nil)
	getRec := httptest.NewRecorder()
	storage.FileServer().ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET %s status = %d", resp["url"], getRec.Code)
	}
	if ct := getRec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "audio/mpeg") {
		t.Fatalf("GET %s Content-Type = %q, want audio/mpeg", resp["url"], ct)
	}
	if !bytes.Equal(getRec.Body.Bytes(), mp3Payload) {
		t.Fatalf("served bytes mismatch: got %d, want %d", getRec.Body.Len(), len(mp3Payload))
	}
	_ = fmt.Sprintf("verified %s", resp["url"])
}
