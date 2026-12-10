package auth

import (
	"context"
	"errors"
	"log/slog"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/peer"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type Handler struct {
	denglerv1.UnimplementedAuthServiceServer
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) Login(ctx context.Context, req *denglerv1.LoginRequest) (*denglerv1.LoginResponse, error) {
	clientKey := clientAddrFromContext(ctx)
	res, err := h.svc.Login(ctx, req.GetEmail(), req.GetPassword(), clientKey)
	if err != nil {
		if errors.Is(err, ErrRateLimited) {
			return nil, status.Error(codes.ResourceExhausted, err.Error())
		}
		if errors.Is(err, ErrInvalidCredentials) {
			return nil, status.Error(codes.Unauthenticated, "invalid email or password")
		}
		return nil, status.Errorf(codes.Internal, "login failed: %v", err)
	}

	_ = grpc.SetHeader(ctx, metadata.Pairs(HeaderSetSession, res.AccessToken))
	return &denglerv1.LoginResponse{
		User:        res.User.ToProto(),
		AccessToken: res.AccessToken,
		ExpiresAt:   timestamppb.New(res.ExpiresAt),
	}, nil
}

func (h *Handler) GoogleSignIn(ctx context.Context, req *denglerv1.GoogleSignInRequest) (*denglerv1.GoogleSignInResponse, error) {
	res, err := h.svc.GoogleSignIn(ctx, req.GetIdToken())
	if err != nil {
		slog.Error("google sign-in failed", "err", err)
		if errors.Is(err, ErrInvalidCredentials) {
			return nil, status.Errorf(codes.Unauthenticated, "%v", err)
		}
		return nil, status.Errorf(codes.InvalidArgument, "%v", err)
	}

	_ = grpc.SetHeader(ctx, metadata.Pairs(HeaderSetSession, res.AccessToken))
	return &denglerv1.GoogleSignInResponse{
		User:        res.User.ToProto(),
		AccessToken: res.AccessToken,
		ExpiresAt:   timestamppb.New(res.ExpiresAt),
	}, nil
}

func (h *Handler) Logout(ctx context.Context, _ *denglerv1.LogoutRequest) (*denglerv1.LogoutResponse, error) {
	p, err := RequireRoles(ctx)
	if err != nil {
		return nil, err
	}
	if err := h.svc.Logout(ctx, p.TokenHash); err != nil {
		return nil, status.Errorf(codes.Internal, "logout failed: %v", err)
	}
	_ = grpc.SetHeader(ctx, metadata.Pairs(HeaderClearSession, "1"))
	return &denglerv1.LogoutResponse{Revoked: true}, nil
}

func (h *Handler) GetMe(ctx context.Context, _ *denglerv1.GetMeRequest) (*denglerv1.GetMeResponse, error) {
	p, err := RequireRoles(ctx)
	if err != nil {
		return nil, err
	}
	u, err := h.svc.GetUserByID(ctx, p.UserID)
	if err != nil {
		return nil, status.Error(codes.NotFound, "user not found")
	}
	return &denglerv1.GetMeResponse{User: u.ToProto()}, nil
}

func clientAddrFromContext(ctx context.Context) string {
	var peerAddr, xff string
	if p, ok := peer.FromContext(ctx); ok && p.Addr != nil {
		peerAddr = p.Addr.String()
	}
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if vals := md.Get("x-forwarded-for"); len(vals) > 0 {
			xff = vals[0]
		}
	}
	return ExtractClientIP(peerAddr, xff)
}
