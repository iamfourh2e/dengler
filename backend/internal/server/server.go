package server

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/bookmark"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/comment"
	"github.com/dengler/backend/internal/config"
	"github.com/dengler/backend/internal/interceptor"
	"github.com/dengler/backend/internal/mapbundle"
	"github.com/dengler/backend/internal/media"
	"github.com/dengler/backend/internal/popularity"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/dengler/backend/internal/submission"
	"github.com/dengler/backend/internal/usercheckpoint"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

type Dependencies struct {
	Config             config.Config
	Logger             *slog.Logger
	AuthSvc            *auth.Service
	CheckpointSvc      *checkpoint.Service
	SafetyZoneSvc      *safetyzone.Service
	SubmissionSvc      *submission.Service
	BookmarkRepo       bookmark.Repository
	UserCheckpointRepo usercheckpoint.Repository
	CommentRepo        comment.Repository
	PopularityRepo     popularity.Repository
	MediaStorage       media.MediaStorage
	MediaHandler       http.Handler
	ReadyCheck         func(ctx context.Context) error
	// AuthVerifier reports how Firebase/Google ID tokens are verified
	// (e.g. "firebase-emulator", "firebase-admin", "google", "unconfigured").
	AuthVerifier string
}

// App bundles the gRPC server and loopback gRPC-Gateway HTTP server.
type App struct {
	GRPCServer *grpc.Server
	HTTPServer *http.Server
	GRPCAddr   string
	HTTPAddr   string
	grpcLis    net.Listener
	httpLis    net.Listener
	logger     *slog.Logger
}

func NewApp(ctx context.Context, deps Dependencies) (*App, error) {
	if deps.Logger == nil {
		deps.Logger = slog.Default()
	}

	grpcServer := grpc.NewServer(
		grpc.ChainUnaryInterceptor(
			interceptor.RecoveryUnaryInterceptor(deps.Logger),
			interceptor.LoggingUnaryInterceptor(deps.Logger),
			interceptor.AuthUnaryInterceptor(deps.AuthSvc),
		),
	)

	denglerv1.RegisterAuthServiceServer(grpcServer, auth.NewHandler(deps.AuthSvc))
	denglerv1.RegisterCheckpointServiceServer(grpcServer, checkpoint.NewHandler(deps.CheckpointSvc))
	denglerv1.RegisterSafetyZoneServiceServer(grpcServer, safetyzone.NewHandler(deps.SafetyZoneSvc))
	denglerv1.RegisterSubmissionServiceServer(grpcServer, submission.NewHandler(deps.SubmissionSvc))
	denglerv1.RegisterMapServiceServer(grpcServer, mapbundle.NewHandler(deps.CheckpointSvc, deps.SafetyZoneSvc))
	denglerv1.RegisterBookmarkServiceServer(grpcServer, bookmark.NewHandler(deps.BookmarkRepo))
	ucRepo := deps.UserCheckpointRepo
	if ucRepo == nil {
		ucRepo = usercheckpoint.NewMemoryRepository()
	}
	denglerv1.RegisterUserCheckpointServiceServer(grpcServer, usercheckpoint.NewHandler(usercheckpoint.NewService(ucRepo)))

	grpcLis, err := net.Listen("tcp", deps.Config.GRPCAddr)
	if err != nil {
		return nil, fmt.Errorf("listen grpc %s: %w", deps.Config.GRPCAddr, err)
	}

	// CRITICAL: Dial loopback gRPC endpoint so all HTTP/JSON requests execute gRPC interceptors.
	loopbackTarget := grpcLis.Addr().String()
	dialOpts := []grpc.DialOption{grpc.WithTransportCredentials(insecure.NewCredentials())}

	gwMux := runtime.NewServeMux(
		runtime.WithMarshalerOption(runtime.MIMEWildcard, &runtime.JSONPb{
			MarshalOptions: protojson.MarshalOptions{
				UseProtoNames:   true,
				EmitUnpopulated: false,
			},
			UnmarshalOptions: protojson.UnmarshalOptions{
				DiscardUnknown: true,
			},
		}),
		runtime.WithMetadata(func(_ context.Context, r *http.Request) metadata.MD {
			pairs := []string{}
			if c, err := r.Cookie(auth.SessionCookieName); err == nil && strings.TrimSpace(c.Value) != "" {
				pairs = append(pairs, auth.MetadataSessionToken, strings.TrimSpace(c.Value))
			}
			if ip := clientHost(r); ip != "" {
				pairs = append(pairs, "x-forwarded-for", ip)
			}
			return metadata.Pairs(pairs...)
		}),
		runtime.WithForwardResponseOption(func(ctx context.Context, w http.ResponseWriter, _ proto.Message) error {
			md, ok := runtime.ServerMetadataFromContext(ctx)
			if !ok {
				return nil
			}
			if vals := md.HeaderMD.Get(auth.HeaderSetSession); len(vals) > 0 && vals[0] != "" {
				http.SetCookie(w, &http.Cookie{
					Name:     auth.SessionCookieName,
					Value:    vals[0],
					Path:     "/",
					HttpOnly: true,
					Secure:   deps.Config.SecureCookie,
					SameSite: effectiveSameSite(deps.Config),
					MaxAge:   int(deps.Config.JWTExpiry.Seconds()),
				})
			}
			if vals := md.HeaderMD.Get(auth.HeaderClearSession); len(vals) > 0 {
				http.SetCookie(w, &http.Cookie{
					Name:     auth.SessionCookieName,
					Value:    "",
					Path:     "/",
					HttpOnly: true,
					Secure:   deps.Config.SecureCookie,
					SameSite: effectiveSameSite(deps.Config),
					MaxAge:   -1,
				})
			}
			if vals := md.HeaderMD.Get(mapbundle.HeaderETag); len(vals) > 0 && vals[0] != "" {
				w.Header().Set("ETag", vals[0])
				w.Header().Set("Cache-Control", "public, max-age=30")
			}
			return nil
		}),
	)

	if err := denglerv1.RegisterAuthServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register auth gateway: %w", err)
	}
	if err := denglerv1.RegisterCheckpointServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register checkpoint gateway: %w", err)
	}
	if err := denglerv1.RegisterSafetyZoneServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register safetyzone gateway: %w", err)
	}
	if err := denglerv1.RegisterSubmissionServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register submission gateway: %w", err)
	}
	if err := denglerv1.RegisterMapServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register map gateway: %w", err)
	}
	if err := denglerv1.RegisterBookmarkServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register bookmark gateway: %w", err)
	}
	if err := denglerv1.RegisterUserCheckpointServiceHandlerFromEndpoint(ctx, gwMux, loopbackTarget, dialOpts); err != nil {
		return nil, fmt.Errorf("register user checkpoint gateway: %w", err)
	}

	rootMux := http.NewServeMux()
	rootMux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		payload := struct {
			Status       string `json:"status"`
			AuthVerifier string `json:"auth_verifier,omitempty"`
		}{Status: "ok", AuthVerifier: deps.AuthVerifier}
		_ = json.NewEncoder(w).Encode(payload)
	})
	rootMux.HandleFunc("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if deps.ReadyCheck != nil {
			if err := deps.ReadyCheck(r.Context()); err != nil {
				http.Error(w, `{"status":"not_ready"}`, http.StatusServiceUnavailable)
				return
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ready"}`))
	})
	if deps.MediaStorage != nil {
		rootMux.HandleFunc("/v1/media", media.UploadHandler(deps.AuthSvc, deps.MediaStorage))
		rootMux.HandleFunc("/v1/media/public", media.PublicUploadHandler(deps.MediaStorage))
	}
	rootMux.HandleFunc("/v1/media/audio", handleListAudioHTTP(deps.MediaStorage, deps.CheckpointSvc, deps.SubmissionSvc))
	if deps.MediaHandler != nil {
		rootMux.Handle("/media/", deps.MediaHandler)
	}
	if deps.AuthSvc != nil {
		rootMux.HandleFunc("/v1/auth/session", handleSessionHTTP(deps.AuthSvc))
		rootMux.HandleFunc("/v1/auth/register", handleRegisterHTTP(deps.AuthSvc, deps.Config))
		rootMux.HandleFunc("/v1/auth/guest", handleGuestSignInHTTP(deps.AuthSvc, deps.Config))
		rootMux.HandleFunc("/v1/auth/link", handleLinkSocialHTTP(deps.AuthSvc, deps.Config))
		rootMux.HandleFunc("/v1/auth/combo", handleComboRealAccountHTTP(deps.AuthSvc, deps.BookmarkRepo, deps.Config))
		rootMux.HandleFunc("/v1/users", handleListUsersHTTP(deps.AuthSvc))
		rootMux.HandleFunc("/v1/users/", handleUpdateUserHTTP(deps.AuthSvc))
	}
	commentRepo := deps.CommentRepo
	if commentRepo == nil {
		commentRepo = comment.NewMemoryRepository()
	}
	rootMux.HandleFunc("/v1/checkpoint-comments/", handleCheckpointCommentsHTTP(commentRepo, deps.AuthSvc))
	popRepo := deps.PopularityRepo
	if popRepo == nil {
		popRepo = popularity.NewMemoryRepository()
	}
	rootMux.HandleFunc("/v1/popular-feed", handlePopularFeedHTTP(deps.CheckpointSvc, popRepo, deps.AuthSvc))
	rootMux.HandleFunc("/v1/popular-feed/", handlePopularFeedHTTP(deps.CheckpointSvc, popRepo, deps.AuthSvc))
	rootMux.HandleFunc("/v1/social/resolve", handleSocialResolveHTTP())
	rootMux.HandleFunc("/v1/maps/resolve", handleMapsResolveHTTP())
	rootMux.HandleFunc("/v1/admin/auto-approve", handleAutoApproveSettingHTTP(deps.SubmissionSvc, deps.AuthSvc))
	// Wrap gRPC-Gateway with ETag 304 support on GET /v1/map-bundle.
	rootMux.Handle("/", etagMiddleware(gwMux))

	httpLis, err := net.Listen("tcp", deps.Config.HTTPAddr)
	if err != nil {
		_ = grpcLis.Close()
		return nil, fmt.Errorf("listen http %s: %w", deps.Config.HTTPAddr, err)
	}

	httpServer := &http.Server{
		Handler:           corsMiddleware(deps.Config.AdminOrigins, !deps.Config.SecureCookie, gzipMiddleware(rootMux)),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	return &App{
		GRPCServer: grpcServer,
		HTTPServer: httpServer,
		GRPCAddr:   grpcLis.Addr().String(),
		HTTPAddr:   httpLis.Addr().String(),
		grpcLis:    grpcLis,
		httpLis:    httpLis,
		logger:     deps.Logger,
	}, nil
}

func (a *App) Start() error {
	errCh := make(chan error, 2)
	go func() {
		a.logger.Info("starting gRPC server", "addr", a.GRPCAddr)
		if err := a.GRPCServer.Serve(a.grpcLis); err != nil {
			errCh <- fmt.Errorf("grpc serve: %w", err)
		}
	}()
	go func() {
		a.logger.Info("starting HTTP gRPC-Gateway server", "addr", a.HTTPAddr)
		if err := a.HTTPServer.Serve(a.httpLis); err != nil && err != http.ErrServerClosed {
			errCh <- fmt.Errorf("http serve: %w", err)
		}
	}()
	return <-errCh
}

func (a *App) StartAsync() {
	go func() {
		_ = a.GRPCServer.Serve(a.grpcLis)
	}()
	go func() {
		_ = a.HTTPServer.Serve(a.httpLis)
	}()
}

func (a *App) Shutdown(ctx context.Context) error {
	a.GRPCServer.GracefulStop()
	return a.HTTPServer.Shutdown(ctx)
}

func corsMiddleware(allowedOrigins []string, allowLocalhostDev bool, next http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		allowed[o] = struct{}{}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			_, ok := allowed[origin]
			if !ok && allowLocalhostDev && isLocalDevOrigin(origin) {
				ok = true
			}
			if ok {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, If-None-Match")
				w.Header().Set("Access-Control-Expose-Headers", "ETag, Cache-Control")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// isLocalDevOrigin permits HTTP origins from localhost, loopback, private RFC1918 LAN IPs,
// or mDNS .local hostnames during local development (when SECURE_COOKIE=false).
func isLocalDevOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "http" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if host == "localhost" || strings.HasSuffix(host, ".local") {
		return true
	}
	if addr, err := netip.ParseAddr(host); err == nil {
		return addr.IsLoopback() || addr.IsPrivate()
	}
	return false
}

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

type gzipResponseWriter struct {
	http.ResponseWriter
	gz          *gzip.Writer
	wroteHeader bool
	skip        bool
}

func (w *gzipResponseWriter) WriteHeader(code int) {
	if w.wroteHeader {
		return
	}
	w.wroteHeader = true
	if code == http.StatusNoContent || code == http.StatusNotModified || w.Header().Get("Content-Encoding") != "" {
		w.skip = true
		w.ResponseWriter.WriteHeader(code)
		return
	}
	w.Header().Del("Content-Length")
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Add("Vary", "Accept-Encoding")
	w.ResponseWriter.WriteHeader(code)
}

func (w *gzipResponseWriter) Write(p []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if w.skip {
		return w.ResponseWriter.Write(p)
	}
	return w.gz.Write(p)
}

func gzipMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Skip media downloads (already compressed + Range streaming) and non-gzip clients.
		if strings.HasPrefix(r.URL.Path, "/media/") ||
			!strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") ||
			r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}
		gz := gzipWriterPool.Get().(*gzip.Writer)
		gz.Reset(w)
		grw := &gzipResponseWriter{ResponseWriter: w, gz: gz}
		defer func() {
			if !grw.skip && grw.wroteHeader {
				_ = gz.Close()
			}
			gz.Reset(io.Discard)
			gzipWriterPool.Put(gz)
		}()
		next.ServeHTTP(grw, r)
	})
}

type etagCaptureWriter struct {
	http.ResponseWriter
	reqIfNoneMatch string
	statusCode     int
	notModified    bool
	wroteHeader    bool
}

func (w *etagCaptureWriter) WriteHeader(code int) {
	if w.wroteHeader {
		return
	}
	w.wroteHeader = true
	w.statusCode = code
	if code == http.StatusOK && w.reqIfNoneMatch != "" && w.Header().Get("ETag") == w.reqIfNoneMatch {
		w.notModified = true
		w.ResponseWriter.WriteHeader(http.StatusNotModified)
		return
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *etagCaptureWriter) Write(b []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if w.notModified {
		return len(b), nil
	}
	return w.ResponseWriter.Write(b)
}

func etagMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && r.URL.Path == "/v1/map-bundle" {
			if inm := strings.TrimSpace(r.Header.Get("If-None-Match")); inm != "" {
				cw := &etagCaptureWriter{ResponseWriter: w, reqIfNoneMatch: inm}
				next.ServeHTTP(cw, r)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

const maxJSONBodyBytes = 1 << 20 // 1 MB

func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxJSONBodyBytes)
	return json.NewDecoder(r.Body).Decode(dst)
}

func isSafeCommentURL(raw string, allowRelativeMedia bool) bool {
	s := strings.TrimSpace(raw)
	if s == "" {
		return true
	}
	if allowRelativeMedia && strings.HasPrefix(s, "/media/") && !strings.Contains(s, "..") {
		return true
	}
	u, err := url.Parse(s)
	if err != nil {
		return false
	}
	scheme := strings.ToLower(u.Scheme)
	return (scheme == "http" || scheme == "https") && u.Host != ""
}

func clientHost(r *http.Request) string {
	return auth.ExtractClientIP(r.RemoteAddr, r.Header.Get("X-Forwarded-For"))
}

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"message": msg})
}

func effectiveSameSite(cfg config.Config) http.SameSite {
	if cfg.CookieSameSite != 0 {
		return cfg.CookieSameSite
	}
	if cfg.SecureCookie {
		return http.SameSiteNoneMode
	}
	return http.SameSiteLaxMode
}

func writeAuthHTTP(w http.ResponseWriter, cfg config.Config, res *auth.AuthResult) {
	http.SetCookie(w, &http.Cookie{
		Name:     auth.SessionCookieName,
		Value:    res.AccessToken,
		Path:     "/",
		HttpOnly: true,
		Secure:   cfg.SecureCookie,
		SameSite: effectiveSameSite(cfg),
		MaxAge:   int(cfg.JWTExpiry.Seconds()),
	})
	payload, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(&denglerv1.LoginResponse{
		User:        res.User.ToProto(),
		AccessToken: res.AccessToken,
	})
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "failed to encode auth response")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func handleSessionHTTP(svc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		p, status, _ := requireAuthHTTP(r, svc)
		if status != http.StatusOK || p == nil {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"user":null}`))
			return
		}
		u, err := svc.GetUserByID(r.Context(), p.UserID)
		if err != nil {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"user":null}`))
			return
		}
		payload, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(&denglerv1.GetMeResponse{
			User: u.ToProto(),
		})
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, "failed to encode session response")
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(payload)
	}
}

func handleRegisterHTTP(svc *auth.Service, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		var body struct {
			Email       string `json:"email"`
			Password    string `json:"password"`
			DisplayName string `json:"display_name"`
		}
		if err := decodeJSONBody(w, r, &body); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		var res *auth.AuthResult
		var err error
		if p, status, _ := requireAuthHTTP(r, svc); status == http.StatusOK && p != nil && strings.HasSuffix(p.Email, "@guest.dengler.local") {
			res, err = svc.UpgradeGuest(r.Context(), p.UserID, body.Email, body.Password, body.DisplayName)
		} else {
			res, err = svc.Register(r.Context(), body.Email, body.Password, body.DisplayName, clientHost(r))
		}
		if err != nil {
			switch {
			case errors.Is(err, auth.ErrRateLimited):
				writeJSONError(w, http.StatusTooManyRequests, err.Error())
			case errors.Is(err, auth.ErrEmailExists):
				writeJSONError(w, http.StatusConflict, err.Error())
			case errors.Is(err, auth.ErrInvalidInput):
				writeJSONError(w, http.StatusBadRequest, err.Error())
			default:
				writeJSONError(w, http.StatusInternalServerError, "registration failed")
			}
			return
		}
		writeAuthHTTP(w, cfg, res)
	}
}

func handleGuestSignInHTTP(svc *auth.Service, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		var body struct {
			DisplayName string `json:"display_name"`
			DeviceID    string `json:"device_id"`
		}
		_ = decodeJSONBody(w, r, &body)
		res, err := svc.GuestSignIn(r.Context(), body.DisplayName, body.DeviceID, clientHost(r))
		if err != nil {
			if errors.Is(err, auth.ErrRateLimited) {
				writeJSONError(w, http.StatusTooManyRequests, err.Error())
				return
			}
			writeJSONError(w, http.StatusInternalServerError, "guest sign-in failed")
			return
		}
		writeAuthHTTP(w, cfg, res)
	}
}

func requireAuthHTTP(r *http.Request, svc *auth.Service) (*auth.Principal, int, string) {
	var rawToken string
	if authz := strings.TrimSpace(r.Header.Get("Authorization")); strings.HasPrefix(strings.ToLower(authz), "bearer ") {
		rawToken = strings.TrimSpace(authz[7:])
	} else if c, err := r.Cookie(auth.SessionCookieName); err == nil {
		rawToken = strings.TrimSpace(c.Value)
	}
	if rawToken == "" {
		return nil, http.StatusUnauthorized, "authentication required"
	}
	p, err := svc.AuthenticateToken(r.Context(), rawToken)
	if err != nil {
		return nil, http.StatusUnauthorized, "session expired or invalid"
	}
	return p, http.StatusOK, ""
}

func requireAdminHTTP(r *http.Request, svc *auth.Service) (*auth.Principal, int, string) {
	p, status, msg := requireAuthHTTP(r, svc)
	if status != http.StatusOK {
		return nil, status, msg
	}
	if p.Role != auth.RoleAdmin {
		return nil, http.StatusForbidden, "admin role required"
	}
	return p, http.StatusOK, ""
}

func handleLinkSocialHTTP(svc *auth.Service, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		p, status, msg := requireAuthHTTP(r, svc)
		if status != http.StatusOK {
			writeJSONError(w, status, msg)
			return
		}
		var body struct {
			IDToken string `json:"id_token"`
		}
		if err := decodeJSONBody(w, r, &body); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		res, err := svc.LinkSocialAccount(r.Context(), p.UserID, body.IDToken)
		if err != nil {
			if errors.Is(err, auth.ErrInvalidCredentials) {
				writeJSONError(w, http.StatusUnauthorized, err.Error())
				return
			}
			writeJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeAuthHTTP(w, cfg, res)
	}
}

func handleComboRealAccountHTTP(svc *auth.Service, bmRepo bookmark.Repository, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		var body struct {
			Email    string `json:"email"`
			Password string `json:"password"`
			IDToken  string `json:"id_token"`
		}
		if err := decodeJSONBody(w, r, &body); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid request body")
			return
		}

		guestUserID := ""
		if p, status, _ := requireAuthHTTP(r, svc); status == http.StatusOK && p != nil && strings.HasSuffix(p.Email, "@guest.dengler.local") {
			guestUserID = p.UserID
		}

		var res *auth.AuthResult
		var err error
		if strings.TrimSpace(body.IDToken) != "" {
			res, err = svc.GoogleSignIn(r.Context(), body.IDToken)
		} else {
			res, err = svc.Login(r.Context(), body.Email, body.Password, clientHost(r))
		}
		if err != nil {
			switch {
			case errors.Is(err, auth.ErrRateLimited):
				writeJSONError(w, http.StatusTooManyRequests, err.Error())
			default:
				writeJSONError(w, http.StatusUnauthorized, "invalid email or password")
			}
			return
		}

		if guestUserID != "" && guestUserID != res.User.ID && bmRepo != nil {
			if guestBookmarks, bmErr := bmRepo.ListByUser(r.Context(), guestUserID); bmErr == nil && len(guestBookmarks) > 0 {
				_, _ = bmRepo.AddMany(r.Context(), res.User.ID, guestBookmarks)
			}
		}

		writeAuthHTTP(w, cfg, res)
	}
}

func handleAutoApproveSettingHTTP(subSvc *submission.Service, authSvc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if subSvc == nil {
			writeJSONError(w, http.StatusServiceUnavailable, "submission service unavailable")
			return
		}
		if _, status, msg := requireAdminHTTP(r, authSvc); status != http.StatusOK {
			writeJSONError(w, status, msg)
			return
		}
		switch r.Method {
		case http.MethodGet:
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]bool{"auto_approve": subSvc.IsAutoApprove()})
		case http.MethodPost:
			var body struct {
				AutoApprove bool `json:"auto_approve"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				writeJSONError(w, http.StatusBadRequest, "invalid request body")
				return
			}
			subSvc.SetAutoApprove(body.AutoApprove)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]bool{"auto_approve": subSvc.IsAutoApprove()})
		default:
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
	}
}

func handleListUsersHTTP(svc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		if _, status, msg := requireAdminHTTP(r, svc); status != http.StatusOK {
			writeJSONError(w, status, msg)
			return
		}
		users, err := svc.ListUsers(r.Context())
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, "failed to list users")
			return
		}
		marshaler := protojson.MarshalOptions{UseProtoNames: true}
		items := make([]json.RawMessage, 0, len(users))
		for _, u := range users {
			raw, err := marshaler.Marshal(u.ToProto())
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to encode user")
				return
			}
			items = append(items, raw)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"users": items})
	}
}

func handleUpdateUserHTTP(svc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPatch {
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
			return
		}
		actor, status, msg := requireAdminHTTP(r, svc)
		if status != http.StatusOK {
			writeJSONError(w, status, msg)
			return
		}
		targetID := strings.TrimSpace(strings.TrimPrefix(r.URL.Path, "/v1/users/"))
		if targetID == "" || strings.Contains(targetID, "/") {
			writeJSONError(w, http.StatusBadRequest, "invalid user id")
			return
		}
		var body struct {
			Role     string `json:"role"`
			IsActive *bool  `json:"is_active"`
		}
		if err := decodeJSONBody(w, r, &body); err != nil {
			writeJSONError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		updated, err := svc.UpdateUserAccess(r.Context(), actor.UserID, targetID, body.Role, body.IsActive)
		if err != nil {
			switch {
			case errors.Is(err, auth.ErrUserNotFound):
				writeJSONError(w, http.StatusNotFound, err.Error())
			case errors.Is(err, auth.ErrInvalidInput):
				writeJSONError(w, http.StatusBadRequest, err.Error())
			default:
				writeJSONError(w, http.StatusInternalServerError, "failed to update user")
			}
			return
		}
		raw, err := protojson.MarshalOptions{UseProtoNames: true}.Marshal(updated.ToProto())
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, "failed to encode user")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]json.RawMessage{"user": raw})
	}
}

func handleCheckpointCommentsHTTP(repo comment.Repository, authSvc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/v1/checkpoint-comments/"), "/")
		parts := strings.Split(rest, "/")
		if len(parts) == 0 || parts[0] == "" || len(parts) > 2 {
			writeJSONError(w, http.StatusBadRequest, "invalid checkpoint comment path")
			return
		}
		checkpointID := parts[0]
		commentID := ""
		if len(parts) == 2 {
			commentID = parts[1]
			if commentID == "" {
				writeJSONError(w, http.StatusBadRequest, "invalid comment id")
				return
			}
		}

		switch r.Method {
		case http.MethodGet:
			if commentID != "" {
				writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
				return
			}
			items, err := repo.ListByCheckpoint(r.Context(), checkpointID)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to load comments")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			_ = json.NewEncoder(w).Encode(map[string]any{"comments": items})
		case http.MethodPost:
			if commentID != "" {
				writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
				return
			}
			if authSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "auth unavailable")
				return
			}
			p, status, msg := requireAuthHTTP(r, authSvc)
			if status != http.StatusOK {
				writeJSONError(w, status, msg)
				return
			}
			var body struct {
				Content   string   `json:"content"`
				ParentID  string   `json:"parent_id"`
				LinkURL   string   `json:"link_url"`
				MediaURLs []string `json:"media_urls"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				writeJSONError(w, http.StatusBadRequest, "invalid request body")
				return
			}
			content := strings.TrimSpace(body.Content)
			linkURL := strings.TrimSpace(body.LinkURL)
			if linkURL != "" && !isSafeCommentURL(linkURL, false) {
				writeJSONError(w, http.StatusBadRequest, "link_url must be a valid http or https URL")
				return
			}
			var mediaURLs []string
			for _, u := range body.MediaURLs {
				if trimmed := strings.TrimSpace(u); trimmed != "" && len(mediaURLs) < 4 {
					if !isSafeCommentURL(trimmed, true) {
						writeJSONError(w, http.StatusBadRequest, "media_urls must be valid http(s) or /media/ URLs")
						return
					}
					mediaURLs = append(mediaURLs, trimmed)
				}
			}
			if (content == "" && linkURL == "" && len(mediaURLs) == 0) || len(content) > 500 {
				writeJSONError(w, http.StatusBadRequest, "comment must include text, a link, or media (max 500 chars)")
				return
			}
			userName := p.Email
			userAvatar := ""
			if u, err := authSvc.GetUserByID(r.Context(), p.UserID); err == nil && u != nil {
				if strings.TrimSpace(u.DisplayName) != "" {
					userName = u.DisplayName
				}
				userAvatar = u.AvatarURL
			}
			created, err := repo.Create(r.Context(), &comment.Comment{
				CheckpointID: checkpointID,
				ParentID:     strings.TrimSpace(body.ParentID),
				UserID:       p.UserID,
				UserName:     userName,
				UserAvatar:   userAvatar,
				Content:      content,
				LinkURL:      linkURL,
				MediaURLs:    mediaURLs,
			})
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to save comment")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"comment": created})
		case http.MethodPatch:
			if commentID == "" {
				writeJSONError(w, http.StatusBadRequest, "comment id required")
				return
			}
			if authSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "auth unavailable")
				return
			}
			p, status, msg := requireAuthHTTP(r, authSvc)
			if status != http.StatusOK {
				writeJSONError(w, status, msg)
				return
			}
			existing, err := repo.GetByID(r.Context(), commentID)
			if err != nil || existing.CheckpointID != checkpointID {
				writeJSONError(w, http.StatusNotFound, "comment not found")
				return
			}
			if existing.UserID != p.UserID && p.Role != auth.RoleAdmin {
				writeJSONError(w, http.StatusForbidden, "you can only edit your own feedback")
				return
			}
			var body struct {
				Content   string   `json:"content"`
				LinkURL   *string  `json:"link_url"`
				MediaURLs []string `json:"media_urls"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				writeJSONError(w, http.StatusBadRequest, "invalid request body")
				return
			}
			existing.Content = strings.TrimSpace(body.Content)
			if body.LinkURL != nil {
				trimmedLink := strings.TrimSpace(*body.LinkURL)
				if trimmedLink != "" && !isSafeCommentURL(trimmedLink, false) {
					writeJSONError(w, http.StatusBadRequest, "link_url must be a valid http or https URL")
					return
				}
				existing.LinkURL = trimmedLink
			}
			if body.MediaURLs != nil {
				var cleaned []string
				for _, u := range body.MediaURLs {
					if trimmed := strings.TrimSpace(u); trimmed != "" && len(cleaned) < 4 {
						if !isSafeCommentURL(trimmed, true) {
							writeJSONError(w, http.StatusBadRequest, "media_urls must be valid http(s) or /media/ URLs")
							return
						}
						cleaned = append(cleaned, trimmed)
					}
				}
				existing.MediaURLs = cleaned
			}
			if (existing.Content == "" && existing.LinkURL == "" && len(existing.MediaURLs) == 0) || len(existing.Content) > 500 {
				writeJSONError(w, http.StatusBadRequest, "comment must include text, a link, or media (max 500 chars)")
				return
			}
			updated, err := repo.Update(r.Context(), existing)
			if err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to update comment")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"comment": updated})
		case http.MethodDelete:
			if commentID == "" {
				writeJSONError(w, http.StatusBadRequest, "comment id required")
				return
			}
			if authSvc == nil {
				writeJSONError(w, http.StatusServiceUnavailable, "auth unavailable")
				return
			}
			p, status, msg := requireAuthHTTP(r, authSvc)
			if status != http.StatusOK {
				writeJSONError(w, status, msg)
				return
			}
			existing, err := repo.GetByID(r.Context(), commentID)
			if err != nil || existing.CheckpointID != checkpointID {
				writeJSONError(w, http.StatusNotFound, "comment not found")
				return
			}
			if existing.UserID != p.UserID && p.Role != auth.RoleAdmin {
				writeJSONError(w, http.StatusForbidden, "you can only delete your own feedback")
				return
			}
			if err := repo.Delete(r.Context(), commentID); err != nil {
				writeJSONError(w, http.StatusInternalServerError, "failed to delete comment")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]bool{"deleted": true})
		default:
			writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
	}
}
