package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"os"
	"time"

	"github.com/dengler/backend/internal/auth"
	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/config"
	"github.com/dengler/backend/internal/db"
	"github.com/dengler/backend/internal/domain"
	"github.com/dengler/backend/internal/safetyzone"
	"github.com/dengler/backend/internal/submission"
	"go.mongodb.org/mongo-driver/v2/bson"
)

func main() {
	reset := flag.Bool("reset", false, "Clear existing checkpoints, safety_zones, submissions, comments, and engagement before seeding (preserves users)")
	clearOnly := flag.Bool("clear-only", false, "Clear existing checkpoints, safety_zones, submissions, comments, and engagement and exit without re-seeding (preserves users)")
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	cfg := config.Load()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client, database, err := db.Connect(ctx, cfg.MongoURI, cfg.MongoDB)
	if err != nil {
		logger.Error("connect mongodb failed", "err", err)
		os.Exit(1)
	}
	defer func() { _ = client.Disconnect(context.Background()) }()

	if err := db.EnsureIndexes(ctx, database); err != nil {
		logger.Error("ensure indexes failed", "err", err)
		os.Exit(1)
	}

	if *reset || *clearOnly || os.Getenv("SEED_RESET") == "true" {
		collections := []string{"checkpoints", "safety_zones", "submissions", "comments", "checkpoint_comments", "checkpoint_engagement"}
		for _, col := range collections {
			res, err := database.Collection(col).DeleteMany(ctx, bson.M{})
			if err != nil {
				logger.Error("reset collection failed", "collection", col, "err", err)
				os.Exit(1)
			}
			logger.Info("cleared collection", "collection", col, "deleted", res.DeletedCount)
		}
		if *clearOnly {
			logger.Info("clear-only complete (users preserved, no sample checkpoints or safety zones re-seeded)")
			return
		}
	}

	// 1. Seed ADMIN and APPROVER accounts.
	authRepo := auth.NewMongoRepository(database)
	adminEmail := envOr("SEED_ADMIN_EMAIL", "admin@dengler.app")
	adminPass := envOr("SEED_ADMIN_PASSWORD", "Admin123!ChangeMe")
	approverEmail := envOr("SEED_APPROVER_EMAIL", "ranger@dengler.app")
	approverPass := envOr("SEED_APPROVER_PASSWORD", "Ranger123!ChangeMe")

	adminUser := ensureUser(ctx, authRepo, adminEmail, adminPass, "Dengler Admin", auth.RoleAdmin, logger)
	approverUser := ensureUser(ctx, authRepo, approverEmail, approverPass, "Cardamom Park Ranger", auth.RoleApprover, logger)

	// 2. Seed curated real Cambodia checkpoints (idempotent by slug).
	cpRepo := checkpoint.NewMongoRepository(database)
	cpSvc := checkpoint.NewService(cpRepo)

	seedCheckpoints := realCambodiaCheckpoints(adminUser.ID, approverUser.ID)

	createdCP := 0
	for _, in := range seedCheckpoints {
		slug := domain.Slugify(in.Name.EN, in.Province)
		if _, err := cpRepo.GetBySlug(ctx, slug); errors.Is(err, checkpoint.ErrNotFound) {
			if _, err := cpSvc.Create(ctx, in); err != nil {
				logger.Error("seed checkpoint failed", "name", in.Name.EN, "err", err)
			} else {
				createdCP++
			}
		}
	}

	// 3. Seed Safety Zones (including 1 expired-pending-review fail-closed zone!).
	szRepo := safetyzone.NewMongoRepository(database)
	szSvc := safetyzone.NewService(szRepo)
	existingZones, _ := szRepo.List(ctx, safetyzone.ListFilter{IncludeInactive: true})
	if len(existingZones) == 0 {
		nextMonth := time.Now().UTC().Add(30 * 24 * time.Hour)
		expiredTwoDaysAgo := time.Now().UTC().Add(-48 * time.Hour)

		zones := []safetyzone.CreateInput{
			{
				Name:       domain.LocalizedText{EN: "Cardamom Lower River — Flash Flood Risk", KM: "តំបន់ទឹកជំនន់រហ័ស ជួរភ្នំក្រវាញ"},
				Province:   "KOH_KONG",
				Level:      "RESTRICTED",
				Reason:     domain.LocalizedText{EN: "Rapid river rise during monsoon storms. Lower crossing closed without ranger escort.", KM: "ទឹកហូរឡើងខ្លាំងពេលមានភ្លៀងធ្លាក់។ បិទការឆ្លងកាត់ដោយគ្មានឧទ្យានុរក្ស។"},
				Center:     domain.NewGeoJSONPoint(103.445, 11.335),
				RadiusM:    4500,
				ValidUntil: &expiredTwoDaysAgo, // Demonstrates fail-closed EXPIRED_PENDING_REVIEW!
				IsActive:   true,
				VerifiedBy: approverUser.ID,
			},
			{
				Name:       domain.LocalizedText{EN: "Bokor Cliff Fog & Wind Advisory", KM: "តំបន់អ័ព្ទក្រាស់លើភ្នំបូកគោ"},
				Province:   "KAMPOT",
				Level:      "CAUTION",
				Reason:     domain.LocalizedText{EN: "Visibility drops below 20m after 3 PM. Ride slowly with headlights on.", KM: "អ័ព្ទក្រាស់មើលឃើញតិចជាង ២០ ម៉ែត្រក្រោយម៉ោង ៣ រសៀល។"},
				Center:     domain.NewGeoJSONPoint(104.045, 10.642),
				RadiusM:    3500,
				ValidUntil: &nextMonth,
				IsActive:   true,
				VerifiedBy: adminUser.ID,
			},
			{
				Name:       domain.LocalizedText{EN: "Khnong Phsar Steep Ridge — Lightning Exposure", KM: "តំបន់រន្ទះលើកំពូលភ្នំខ្នងផ្សារ"},
				Province:   "KAMPONG_SPEU",
				Level:      "CAUTION",
				Reason:     domain.LocalizedText{EN: "Open grassland ridge exposed to afternoon storms. Descend to tree line before thunder.", KM: "វាលស្មៅលើភ្នំងាយរងគ្រោះដោយរន្ទះពេលមានភ្លៀងផ្គរ។"},
				Center:     domain.NewGeoJSONPoint(103.882, 11.732),
				RadiusM:    3000,
				ValidUntil: &nextMonth,
				IsActive:   true,
				VerifiedBy: approverUser.ID,
			},
			{
				Name:       domain.LocalizedText{EN: "Angkor Core Temple Safe Tourism Zone", KM: "តំបន់ទេសចរណ៍សុវត្ថិភាពអង្គរ"},
				Province:   "SIEM_REAP",
				Level:      "SAFE",
				Reason:     domain.LocalizedText{EN: "Active Tourist Police patrols, paved roads, and full 4G coverage.", KM: "មានប៉ូលិសទេសចរណ៍ប្រចាំការ និងសេវាទូរស័ព្ទពេញលេញ។"},
				Center:     domain.NewGeoJSONPoint(103.867, 13.4125),
				RadiusM:    5000,
				ValidUntil: &nextMonth,
				IsActive:   true,
				VerifiedBy: adminUser.ID,
			},
		}
		for _, z := range zones {
			if _, err := szSvc.Create(ctx, z); err != nil {
				logger.Error("seed safety zone failed", "name", z.Name.EN, "err", err)
			}
		}
	}

	// 4. Optional demo pending submissions (only when SEED_DEMO_SUBMISSIONS=true).
	if os.Getenv("SEED_DEMO_SUBMISSIONS") == "true" {
		subRepo := submission.NewMongoRepository(database)
		subSvc := submission.NewService(subRepo, cpSvc, szSvc)
		existingSubs, _, _, _ := subRepo.List(ctx, submission.ListFilter{})
		if len(existingSubs) == 0 {
			pt1 := domain.NewGeoJSONPoint(104.265, 10.631)
			_, _ = subSvc.Create(ctx, submission.CreateInput{
				Type:      submission.TypeNewCheckpoint,
				Province:  "KAMPOT",
				ClientKey: "seed-1",
				Payload: submission.Payload{
					Name:          domain.LocalizedText{EN: "Secret Lake (Brak Teuk Chhou) Viewpoint", KM: "ទំនប់ប្រឡាយទឹកឈូ"},
					Notes:         domain.LocalizedText{EN: "Quiet lakeside stop en route to Kep pepper farms. Great sunset view.", KM: ""},
					Category:      "ATTRACTION",
					Location:      &pt1,
					SafetyLevel:   "CAUTION",
					SafetySummary: domain.LocalizedText{EN: "Red dirt road gets muddy after heavy afternoon rain.", KM: ""},
					AccessTypes:   []string{"MOTORBIKE", "CAR"},
					Facilities:    []string{"PARKING", "FOOD_STALL"},
				},
				Submitter: submission.SubmitterInfo{
					Name:    "Sokha (Local Guide)",
					Contact: "community@dengler.app",
					Note:    "Visited yesterday, road is passable by motorbike.",
				},
			})

			pt2 := domain.NewGeoJSONPoint(107.291, 12.512)
			_, _ = subSvc.Create(ctx, submission.CreateInput{
				Type:      submission.TypeNewSafetyZone,
				Province:  "MONDULKIRI",
				ClientKey: "seed-2",
				Payload: submission.Payload{
					Name:          domain.LocalizedText{EN: "Dak Dam Clay Washout Stretch", KM: "ផ្លូវដីរអិលដាក់ដាំ"},
					Location:      &pt2,
					RadiusM:       1800,
					SafetyLevel:   "CAUTION",
					SafetySummary: domain.LocalizedText{EN: "Deep mud ruts after overnight rain; 4x4 or knobby tires recommended.", KM: ""},
				},
				Submitter: submission.SubmitterInfo{
					Name:    "Dara Moto Club",
					Contact: "community@dengler.app",
					Note:    "Two motorbikes slipped here this morning.",
				},
			})
		}
	}

	logger.Info("seed complete",
		"checkpoints_created", createdCP,
		"admin_email", adminEmail,
		"approver_email", approverEmail,
	)
}

func ensureUser(ctx context.Context, repo *auth.MongoRepository, email, password, name, role string, logger *slog.Logger) *auth.User {
	if existing, err := repo.GetUserByEmail(ctx, email); err == nil {
		return existing
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		logger.Error("hash password failed", "err", err)
		os.Exit(1)
	}
	u, err := repo.UpsertUser(ctx, &auth.User{
		Email:        email,
		PasswordHash: hash,
		DisplayName:  name,
		Role:         role,
		IsActive:     true,
	})
	if err != nil {
		logger.Error("seed user failed", "email", email, "err", err)
		os.Exit(1)
	}
	return u
}

func envOr(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}
