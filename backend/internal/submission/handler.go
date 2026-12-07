package submission

import (
	"context"
	"errors"
	"strings"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/domain"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/peer"
	"google.golang.org/grpc/status"
)

type Handler struct {
	denglerv1.UnimplementedSubmissionServiceServer
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) CreateSubmission(ctx context.Context, req *denglerv1.CreateSubmissionRequest) (*denglerv1.CreateSubmissionResponse, error) {
	submitter := SubmitterInfo{}
	if req.GetSubmitter() != nil {
		submitter.Name = req.GetSubmitter().GetName()
		submitter.Contact = req.GetSubmitter().GetContact()
		submitter.Note = req.GetSubmitter().GetNote()
	}
	if p, ok := auth.FromContext(ctx); ok {
		submitter.UserID = p.UserID
		if submitter.Contact == "" {
			submitter.Contact = p.Email
		}
	}

	sub, err := h.svc.Create(ctx, CreateInput{
		Type:      domain.SubmissionTypeFromProto(req.GetType()),
		TargetID:  req.GetTargetId(),
		Province:  domain.ProvinceFromProto(req.GetProvince()),
		Payload:   PayloadFromProto(req.GetPayload()),
		Submitter: submitter,
		ClientKey: clientKey(ctx),
	})
	if err != nil {
		if errors.Is(err, ErrRateLimited) {
			return nil, status.Error(codes.ResourceExhausted, err.Error())
		}
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}
	// Auto-verify & publish immediately when submitted by a registered/verified user (Account, Google/Facebook, or Staff).
	// Guest accounts go to the Approval Queue to prevent anonymous spam.
	if sub.Status == StatusPending {
		if p, ok := auth.FromContext(ctx); ok && !strings.HasSuffix(p.Email, "@guest.dengler.local") {
			approved, appErr := h.svc.Approve(ctx, sub.ID, p.UserID, nil, "Auto-verified on submit", "COMMUNITY_REPORTED")
			if appErr != nil {
				return nil, status.Errorf(codes.Internal, "auto-verify failed: %v", appErr)
			}
			sub = approved
		}
	}
	return &denglerv1.CreateSubmissionResponse{Submission: sub.ToProto()}, nil
}

func (h *Handler) ListSubmissions(ctx context.Context, req *denglerv1.ListSubmissionsRequest) (*denglerv1.ListSubmissionsResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
		return nil, err
	}
	items, nextToken, pendingCount, err := h.svc.List(ctx, ListFilter{
		Status:   domain.SubmissionStatusFromProto(req.GetStatus()),
		Type:     domain.SubmissionTypeFromProto(req.GetType()),
		Province: domain.ProvinceFromProto(req.GetProvince()),
		PageSize: int(req.GetPageSize()),
	}, req.GetPageToken())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "list submissions: %v", err)
	}
	out := make([]*denglerv1.Submission, 0, len(items))
	for _, s := range items {
		out = append(out, s.ToProto())
	}
	return &denglerv1.ListSubmissionsResponse{
		Submissions:   out,
		NextPageToken: nextToken,
		PendingCount:  pendingCount,
	}, nil
}

func (h *Handler) GetSubmission(ctx context.Context, req *denglerv1.GetSubmissionRequest) (*denglerv1.GetSubmissionResponse, error) {
	if _, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin); err != nil {
		return nil, err
	}
	sub, err := h.svc.GetByID(ctx, req.GetId())
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, status.Error(codes.NotFound, "submission not found")
		}
		return nil, status.Errorf(codes.Internal, "get submission: %v", err)
	}
	return &denglerv1.GetSubmissionResponse{Submission: sub.ToProto()}, nil
}

func (h *Handler) ApproveSubmission(ctx context.Context, req *denglerv1.ApproveSubmissionRequest) (*denglerv1.ApproveSubmissionResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	var override *Payload
	if req.GetOverridePayload() != nil {
		pl := PayloadFromProto(req.GetOverridePayload())
		override = &pl
	}
	sub, err := h.svc.Approve(
		ctx,
		req.GetId(),
		p.UserID,
		override,
		req.GetReviewNote(),
		domain.TrustLevelFromProto(req.GetTrustLevel()),
	)
	if err != nil {
		switch {
		case errors.Is(err, ErrNotFound):
			return nil, status.Error(codes.NotFound, "submission not found")
		case errors.Is(err, ErrAlreadyProcessed):
			return nil, status.Error(codes.FailedPrecondition, err.Error())
		default:
			return nil, status.Errorf(codes.InvalidArgument, "%v", err)
		}
	}
	return &denglerv1.ApproveSubmissionResponse{Submission: sub.ToProto()}, nil
}

func (h *Handler) RejectSubmission(ctx context.Context, req *denglerv1.RejectSubmissionRequest) (*denglerv1.RejectSubmissionResponse, error) {
	p, err := auth.RequireRoles(ctx, auth.RoleApprover, auth.RoleAdmin)
	if err != nil {
		return nil, err
	}
	sub, err := h.svc.Reject(ctx, req.GetId(), p.UserID, req.GetReviewNote())
	if err != nil {
		switch {
		case errors.Is(err, ErrNotFound):
			return nil, status.Error(codes.NotFound, "submission not found")
		case errors.Is(err, ErrAlreadyProcessed):
			return nil, status.Error(codes.FailedPrecondition, err.Error())
		default:
			return nil, status.Errorf(codes.InvalidArgument, "%v", err)
		}
	}
	return &denglerv1.RejectSubmissionResponse{Submission: sub.ToProto()}, nil
}

func clientKey(ctx context.Context) string {
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if vals := md.Get("x-forwarded-for"); len(vals) > 0 && vals[0] != "" {
			return vals[0]
		}
	}
	if p, ok := peer.FromContext(ctx); ok && p.Addr != nil {
		return p.Addr.String()
	}
	return "local"
}
