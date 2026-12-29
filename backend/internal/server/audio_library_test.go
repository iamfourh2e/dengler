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

	// 2. Also create a checkpoint with an external custom MP3 + #name fragment.
	_, err = cpSvc.Create(ctx, checkpoint.CreateInput{
		Name:        domain.LocalizedText{EN: "Kirirom"},
		Notes:       domain.LocalizedText{EN: "Cool breeze\nSong: https://cdn.example.com/romvong.mp3#name=Romvong%20Mix"},
		Province:    "KAMPONG_SPEU",
		Category:    "CAMPING",
		Location:    domain.NewGeoJSONPoint(104.05, 11.31),
		SafetyLevel: "SAFE",
		IsPublished: true,
	})
	if err != nil {
		t.Fatalf("create checkpoint: %v", err)
	}

	// 3. Query handleListAudioHTTP and verify both tracks appear.
	listReq := httptest.NewRequest(http.MethodGet, "/v1/media/audio", nil)
	listRec := httptest.NewRecorder()
	handleListAudioHTTP(localMedia, cpSvc, subSvc).ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /v1/media/audio status = %d, body = %s", listRec.Code, listRec.Body.String())
	}
	var out struct {
		Tracks []audioLibraryItem `json:"tracks"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode audio list: %v", err)
	}
	if len(out.Tracks) != 2 {
		t.Fatalf("expected 2 tracks, got %+v", out.Tracks)
	}

	byURL := map[string]string{}
	for _, tr := range out.Tracks {
		byURL[tr.URL] = tr.Title
	}
	if byURL[uploaded.URL] != "មន្តស្នេហ៍សៀមរាប" {
		t.Fatalf("uploaded track title = %q, want %q", byURL[uploaded.URL], "មន្តស្នេហ៍សៀមរាប")
	}
	if byURL["https://cdn.example.com/romvong.mp3"] != "Romvong Mix" {
		t.Fatalf("checkpoint track title = %q, want %q", byURL["https://cdn.example.com/romvong.mp3"], "Romvong Mix")
	}
}
