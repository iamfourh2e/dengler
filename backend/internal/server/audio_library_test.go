package server

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"testing"

	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/media"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/dengler/backend/internal/submission"
)

func TestListAudioHTTP(t *testing.T) {
	ctx := context.Background()
	cpSvc := checkpoint.NewService(checkpoint.NewMemoryRepository())
	szSvc := safetyzone.NewService(safetyzone.NewMemoryRepository())
	subSvc := submission.NewService(submission.NewMemoryRepository(), cpSvc, szSvc)
	localMedia, err := media.NewLocalStorage(t.TempDir())
	if err != nil {
		t.Fatalf("new local storage: %v", err)
	}

	// 1. Upload an MP3 file directly via PublicUploadHandler.
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	hdr := make(textproto.MIMEHeader)
	hdr.Set("Content-Disposition", `form-data; name="file"; filename="មន្តស្នេហ៍សៀមរាប.mp3"`)
	hdr.Set("Content-Type", "audio/mpeg")
	part, err := writer.CreatePart(hdr)
	if err != nil {
		t.Fatalf("CreatePart: %v", err)
	}
	_, _ = part.Write(append([]byte("ID3\x04\x00\x00\x00\x00\x00\x00"), bytes.Repeat([]byte{0x22}, 64)...))
	_ = writer.Close()

	upReq := httptest.NewRequest(http.MethodPost, "/v1/media/public", &body)
	upReq.Header.Set("Content-Type", writer.FormDataContentType())
	upReq.RemoteAddr = "127.0.0.1:12345"
	upRec := httptest.NewRecorder()
	media.PublicUploadHandler(localMedia).ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusCreated {
		t.Fatalf("upload status = %d, body = %s", upRec.Code, upRec.Body.String())
	}
	var uploaded struct {
		URL   string `json:"url"`
		Title string `json:"title"`
	}
	if err := json.Unmarshal(upRec.Body.Bytes(), &uploaded); err != nil {
		t.Fatalf("decode upload: %v", err)
	}

	// 2. Also create checkpoints with an external custom MP3 + #name&start&dur fragment and a preset song.
	_, err = cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:        domain.LocalizedText{EN: "Kirirom"},
		Notes:       domain.LocalizedText{EN: "Cool breeze\nSong: https://cdn.example.com/romvong.mp3#name=Romvong%20Mix&start=25&dur=20"},
		Province:    "KAMPONG_SPEU",
		Category:    "CAMPING",
		Location:    domain.NewGeoJSONPoint(104.05, 11.31),
		SafetyLevel: "SAFE",
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create checkpoint: %v", err)
	}
	_, err = cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:        domain.LocalizedText{EN: "Kep Beach"},
		Notes:       domain.LocalizedText{EN: "Song: khmer_romvong", KM: "Song: khmer_romvong"},
		Province:    "KEP",
		Category:    "BEACH_ISLAND",
		Location:    domain.NewGeoJSONPoint(104.29, 10.48),
		SafetyLevel: "SAFE",
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create checkpoint 2: %v", err)
	}

	// 3. Query handleListAudioHTTP and verify tracks + usage_count + preset_usage.
	listReq := httptest.NewRequest(http.MethodGet, "/v1/media/audio", nil)
	listRec := httptest.NewRecorder()
	handleListAudioHTTP(localMedia, cpSvc, subSvc).ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /v1/media/audio status = %d, body = %s", listRec.Code, listRec.Body.String())
	}
	var out struct {
		Tracks      []audioLibraryItem `json:"tracks"`
		PresetUsage map[string]int     `json:"preset_usage"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode audio list: %v", err)
	}
	if len(out.Tracks) != 2 {
		t.Fatalf("expected 2 tracks, got %+v", out.Tracks)
	}

	byURL := map[string]audioLibraryItem{}
	for _, tr := range out.Tracks {
		byURL[tr.URL] = tr
	}
	if byURL[uploaded.URL].Title != "មន្តស្នេហ៍សៀមរាប" {
		t.Fatalf("uploaded track title = %q, want %q", byURL[uploaded.URL].Title, "មន្តស្នេហ៍សៀមរាប")
	}
	if got := byURL["https://cdn.example.com/romvong.mp3"]; got.Title != "Romvong Mix" || got.UsageCount != 1 {
		t.Fatalf("checkpoint track = %+v, want title=%q usage=1", got, "Romvong Mix")
	}
	if out.PresetUsage["khmer_romvong"] != 1 {
		t.Fatalf("preset_usage[khmer_romvong] = %d, want 1", out.PresetUsage["khmer_romvong"])
	}
}
