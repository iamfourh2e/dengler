package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/bookmark"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/comment"
	"github.com/dengler/backend/internal/config"
	"github.com/dengler/backend/internal/db"
	"github.com/dengler/backend/internal/media"
	"github.com/dengler/backend/internal/popularity"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/dengler/backend/internal/server"
	"github.com/dengler/backend/internal/submission"
	"github.com/dengler/backend/internal/usercheckpoint"
	"go.mongodb.org/mongo-driver/v2/mongo/readpref"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	cfg := config.Load()
	if err := cfg.Validate(logger); err != nil {
		logger.Error("invalid runtime configuration", "err", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	mongoClient, database, err := db.Connect(ctx, cfg.MongoURI, cfg.MongoDB)
	if err != nil {
		logger.Error("failed to connect to mongodb", "err", err)
		os.Exit(1)
	}
	defer func() {
		_ = mongoClient.Disconnect(context.Background())
	}()

	if err := db.EnsureIndexes(ctx, database); err != nil {
		logger.Error("failed to ensure mongodb indexes", "err", err)
		os.Exit(1)
	}

	localMedia, err := media.NewLocalStorage(cfg.MediaDir)
	if err != nil {
		logger.Error("failed to initialize local media storage", "err", err)
		os.Exit(1)
	}
	mediaStorage := media.NewFirebaseOrLocalStorage(ctx, cfg.FirebaseCredentialsFile, cfg.FirebaseStorageBucket, localMedia, logger)

	authRepo := auth.NewMongoRepository(database)
	verifier := auth.NewFirebaseOrGoogleVerifier(ctx, cfg.FirebaseCredentialsFile, cfg.FirebaseProjectID, cfg.GoogleClientID, logger)
	authVerifier := auth.VerifierKind(verifier)
	logger.Info("auth token verifier configured", "kind", authVerifier)
	authSvc := auth.NewService(authRepo, cfg.JWTSecret, cfg.JWTExpiry, verifier)

	cpSvc := checkpoint.NewService(checkpoint.NewMongoRepository(database))
	szSvc := safetyzone.NewService(safetyzone.NewMongoRepository(database))
	subSvc := submission.NewService(submission.NewMongoRepository(database), cpSvc, szSvc)
	subSvc.SetAutoApprove(true)
	bmRepo := bookmark.NewMongoRepository(database)
	cmRepo := comment.NewMongoRepository(database)
	popRepo := popularity.NewMongoRepository(database)
	ucRepo := usercheckpoint.NewMongoRepository(database)

	deps := server.Dependencies{
		Config:             cfg,
		Logger:             logger,
		AuthSvc:            authSvc,
		CheckpointSvc:      cpSvc,
		SafetyZoneSvc:      szSvc,
		SubmissionSvc:      subSvc,
		BookmarkRepo:       bmRepo,
		UserCheckpointRepo: ucRepo,
		CommentRepo:        cmRepo,
		PopularityRepo:     popRepo,
		MediaStorage:       mediaStorage,
		MediaHandler:       localMedia.FileServer(),
		ReadyCheck: func(c context.Context) error {
			return mongoClient.Ping(c, readpref.Primary())
		},
		AuthVerifier: authVerifier,
	}

	var app *server.App
	for attempt := 0; attempt < 8; attempt++ {
		app, err = server.NewApp(ctx, deps)
		if err == nil || !strings.Contains(err.Error(), "address already in use") {
			break
		}
		logger.Warn("port still in use during restart, retrying", "attempt", attempt+1, "err", err)
		select {
		case <-ctx.Done():
			os.Exit(1)
		case <-time.After(400 * time.Millisecond):
		}
	}
	if err != nil {
		logger.Error("failed to initialize server", "err", err)
		os.Exit(1)
	}

	go func() {
		<-ctx.Done()
		logger.Info("shutting down dengler server")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = app.Shutdown(shutdownCtx)
	}()

	if err := app.Start(); err != nil {
		logger.Error("server exited with error", "err", err)
		os.Exit(1)
	}
}
