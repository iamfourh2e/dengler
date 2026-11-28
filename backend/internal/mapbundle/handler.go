package mapbundle

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/safetyzone"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const HeaderETag = "x-bundle-etag"

type Handler struct {
	denglerv1.UnimplementedMapServiceServer
	cpSvc *checkpoint.Service
	szSvc *safetyzone.Service
}

func NewHandler(cpSvc *checkpoint.Service, szSvc *safetyzone.Service) *Handler {
	return &Handler{cpSvc: cpSvc, szSvc: szSvc}
}

func (h *Handler) GetMapBundle(ctx context.Context, req *denglerv1.GetMapBundleRequest) (*denglerv1.GetMapBundleResponse, error) {
	province := domain.ProvinceFromProto(req.GetProvince())

	checkpoints, err := h.cpSvc.ListAllPublished(ctx, province)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "load checkpoints: %v", err)
	}
	zones, err := h.szSvc.List(ctx, safetyzone.ListFilter{
		Province:        province,
		IncludeInactive: false,
	})
	if err != nil {
		return nil, status.Errorf(codes.Internal, "load safety zones: %v", err)
	}

	now := time.Now().UTC()
	cpProtos := make([]*denglerv1.Checkpoint, 0, len(checkpoints))
	for _, cp := range checkpoints {
		cpProtos = append(cpProtos, cp.ToProto(now))
	}
	szProtos := make([]*denglerv1.SafetyZone, 0, len(zones))
	for _, z := range zones {
		szProtos = append(szProtos, z.ToProto(now))
	}

	etag := computeETag(checkpoints, zones)
	_ = grpc.SetHeader(ctx, metadata.Pairs(HeaderETag, etag))

	return &denglerv1.GetMapBundleResponse{
		Checkpoints: cpProtos,
		SafetyZones: szProtos,
		SyncedAt:    timestamppb.New(now),
		Etag:        etag,
	}, nil
}

func computeETag(checkpoints []*checkpoint.Checkpoint, zones []*safetyzone.SafetyZone) string {
	h := sha256.New()
	cpKeys := make([]string, 0, len(checkpoints))
	for _, cp := range checkpoints {
		cpKeys = append(cpKeys, fmt.Sprintf("cp:%s:%d:%s", cp.ID, cp.UpdatedAt.UnixNano(), cp.Safety.Status))
	}
	sort.Strings(cpKeys)
	for _, k := range cpKeys {
		h.Write([]byte(k))
	}

	szKeys := make([]string, 0, len(zones))
	for _, z := range zones {
		szKeys = append(szKeys, fmt.Sprintf("sz:%s:%d:%s", z.ID, z.UpdatedAt.UnixNano(), z.Level))
	}
	sort.Strings(szKeys)
	for _, k := range szKeys {
		h.Write([]byte(k))
	}
	return `"` + hex.EncodeToString(h.Sum(nil))[:16] + `"`
}
