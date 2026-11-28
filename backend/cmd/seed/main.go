package main

import (
	"context"
	"errors"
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
)

func main() {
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

	// 1. Seed ADMIN and APPROVER accounts.
	authRepo := auth.NewMongoRepository(database)
	adminEmail := envOr("SEED_ADMIN_EMAIL", "admin@dengler.app")
	adminPass := envOr("SEED_ADMIN_PASSWORD", "Admin123!ChangeMe")
	approverEmail := envOr("SEED_APPROVER_EMAIL", "ranger@dengler.app")
	approverPass := envOr("SEED_APPROVER_PASSWORD", "Ranger123!ChangeMe")

	adminUser := ensureUser(ctx, authRepo, adminEmail, adminPass, "Dengler Admin", auth.RoleAdmin, logger)
	approverUser := ensureUser(ctx, authRepo, approverEmail, approverPass, "Cardamom Park Ranger", auth.RoleApprover, logger)

	// 2. Seed Cambodia Checkpoints (idempotent by slug).
	cpRepo := checkpoint.NewMongoRepository(database)
	cpSvc := checkpoint.NewService(cpRepo)

	seedCheckpoints := []checkpoint.CreateInput{
		{
			Name:     domain.LocalizedText{EN: "Popokvil Waterfall", KM: "ទឹកជ្រោះពពកវិល"},
			Notes:    domain.LocalizedText{EN: "Two-tier waterfall on Bokor Mountain plateau. Cooler mountain climate and mist.", KM: "ទឹកជ្រោះពីរជាន់លើភ្នំបូកគោ មានអាកាសធាតុត្រជាក់ និងអ័ព្ទ។"},
			Province: "KAMPOT", Category: "ATTRACTION",
			Location:      domain.NewGeoJSONPoint(104.0512, 10.6598),
			SafetyLevel:   "CAUTION",
			SafetySummary: domain.LocalizedText{EN: "Slippery basalt rocks and dense fog after 3 PM during wet season.", KM: "ថ្មរអិល និងអ័ព្ទក្រាស់ក្រោយម៉ោង ៣ រសៀលក្នុងរដូវវស្សា។"},
			AccessTypes:   []string{"CAR", "MOTORBIKE"},
			Facilities:    []string{"PARKING", "RESTROOM", "FOOD_STALL"},
			EntryFee:      &domain.EntryFee{LocalKHR: 2000, ForeignerUSD: 2, Note: domain.LocalizedText{EN: "Bokor National Park entry", KM: "សំបុត្រចូលឧទ្យានជាតិបូកគោ"}},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "WEAK", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Bokor Park Ranger", KM: "ឧទ្យានុរក្សបូកគោ"}, Phone: "+855-12-811-117", Type: "RANGER"},
				{Label: domain.LocalizedText{EN: "Kampot Tourist Police", KM: "ប៉ូលិសទេសចរណ៍កំពត"}, Phone: "+855-12-942-484", Type: "POLICE_TOURIST"},
			},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Veal Pouch Waterfall Trailhead", KM: "ច្រកចូលទឹកជ្រោះវាលពួច"},
			Notes:    domain.LocalizedText{EN: "Popular jungle trek outside Kampot town with shaded rest area.", KM: "ផ្លូវដើរព្រៃពេញនិយមជិតក្រុងកំពត។"},
			Province: "KAMPOT", Category: "TRAILHEAD",
			Location:      domain.NewGeoJSONPoint(104.1465, 10.6472),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Well-marked trail with local community guides at entrance.", KM: "ផ្លូវមានសញ្ញាច្បាស់លាស់ និងមានមគ្គុទ្ទេសក៍សហគមន៍។"},
			AccessTypes:   []string{"MOTORBIKE", "HIKE_ONLY"},
			Facilities:    []string{"PARKING", "DRINKING_WATER"},
			SignalCoverage: domain.SignalCoverage{Smart: "WEAK", Cellcard: "WEAK", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Kampot Referral Hospital", KM: "មន្ទីរពេទ្យបង្អែកកំពត"}, Phone: "+855-33-932-808", Type: "MEDICAL"},
			},
			IsPublished: true, VerifiedBy: approverUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Bousra Waterfall Eco-Park", KM: "ទឹកជ្រោះប៊ូស្រា"},
			Notes:    domain.LocalizedText{EN: "Iconic three-tier waterfall in Mondulkiri with zipline and Bunong craft stalls.", KM: "ទឹកជ្រោះបីជាន់ដ៏ល្បីនៅខេត្តមណ្ឌលគិរី។"},
			Province: "MONDULKIRI", Category: "ATTRACTION",
			Location:      domain.NewGeoJSONPoint(107.4178, 12.5674),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Reinforced wooden staircases and active park staff on duty.", KM: "មានជណ្តើរឈើរឹងមាំ និងបុគ្គលិកឧទ្យានប្រចាំការ។"},
			AccessTypes:   []string{"CAR", "MOTORBIKE"},
			Facilities:    []string{"PARKING", "RESTROOM", "FOOD_STALL", "DRINKING_WATER"},
			EntryFee:      &domain.EntryFee{LocalKHR: 5000, ForeignerUSD: 3},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "WEAK", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Mondulkiri Ranger Post", KM: "ប៉ុស្តិ៍ឧទ្យានុរក្សមណ្ឌលគិរី"}, Phone: "+855-97-777-8119", Type: "RANGER"},
			},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Sen Monorom Pine Ridge Camp", KM: "ជំរំភ្នំស្រល់ សែនមនោរម្យ"},
			Notes:    domain.LocalizedText{EN: "Highland ridge camping overlook with panoramic sunrise views.", KM: "កន្លែងបោះតង់លើកំពូលភ្នំស្រល់មើលថ្ងៃរះ។"},
			Province: "MONDULKIRI", Category: "CAMPING",
			Location:      domain.NewGeoJSONPoint(107.1862, 12.4561),
			SafetyLevel:   "CAUTION",
			SafetySummary: domain.LocalizedText{EN: "Cold night winds (14°C) and red clay road becomes slippery after rain.", KM: "ខ្យល់ត្រជាក់ពេលយប់ និងផ្លូវដីក្រហមរអិលពេលភ្លៀង។"},
			AccessTypes:   []string{"FOUR_BY_FOUR", "MOTORBIKE"},
			Facilities:    []string{"CAMPING_ALLOWED", "PARKING"},
			SignalCoverage: domain.SignalCoverage{Smart: "WEAK", Cellcard: "NONE", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Mondulkiri Provincial Hospital", KM: "មន្ទីរពេទ្យខេត្តមណ្ឌលគិរី"}, Phone: "+855-73-965-119", Type: "MEDICAL"},
			},
			IsPublished: true, VerifiedBy: approverUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Phnom Kulen Waterfall & 1000 Lingas", KM: "ឧទ្យានជាតិភ្នំគូលែន"},
			Notes:    domain.LocalizedText{EN: "Sacred mountain plateau with one-way timed road ascent/descent.", KM: "ភ្នំសក្ការៈ និងទឹកជ្រោះដ៏ស្រស់ស្អាតនៅសៀមរាប។"},
			Province: "SIEM_REAP", Category: "ATTRACTION",
			Location:      domain.NewGeoJSONPoint(104.1066, 13.5653),
			SafetyLevel:   "CAUTION",
			SafetySummary: domain.LocalizedText{EN: "Strict one-way road schedule: UP before 11:30 AM, DOWN after 12:00 PM.", KM: "ផ្លូវឡើងចុះតែមួយទិស៖ ឡើងមុនម៉ោង ១១:៣០ ព្រឹក ចុះក្រោយម៉ោង ១២:០០ ថ្ងៃត្រង់។"},
			AccessTypes:   []string{"CAR", "MOTORBIKE"},
			Facilities:    []string{"PARKING", "RESTROOM", "FOOD_STALL", "DRINKING_WATER"},
			EntryFee:      &domain.EntryFee{LocalKHR: 5000, ForeignerUSD: 20},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "GOOD", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Siem Reap Tourist Police", KM: "ប៉ូលិសទេសចរណ៍សៀមរាប"}, Phone: "+855-12-969-991", Type: "POLICE_TOURIST"},
			},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Angkor Tourist Police HQ", KM: "ទីស្នាក់ការប៉ូលិសទេសចរណ៍អង្គរ"},
			Notes:    domain.LocalizedText{EN: "24/7 multilingual tourist assistance near Angkor Wat south gate.", KM: "សេវាជំនួយទេសចរណ៍ ២៤ ម៉ោងជិតអង្គរវត្ត។"},
			Province: "SIEM_REAP", Category: "POLICE_TOURIST",
			Location:      domain.NewGeoJSONPoint(103.8615, 13.4090),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "24/7 emergency response and lost-document support.", KM: "ប្រចាំការ ២៤ ម៉ោង។"},
			AccessTypes:   []string{"CAR", "MOTORBIKE"},
			Facilities:    []string{"PARKING", "RESTROOM"},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "GOOD", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Angkor Tourist Police", KM: "ប៉ូលិសទេសចរណ៍អង្គរ"}, Phone: "+855-12-402-424", Type: "POLICE_TOURIST"},
			},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Chi Phat CBET Ranger Station", KM: "ស្ថានីយអេកូទេសចរណ៍ជីផាត"},
			Notes:    domain.LocalizedText{EN: "Main Cardamom Mountains eco-tourism hub. Mandatory trek registration.", KM: "មជ្ឈមណ្ឌលអេកូទេសចរណ៍សហគមន៍ជីផាត ជួរភ្នំក្រវាញ។"},
			Province: "KOH_KONG", Category: "RANGER_STATION",
			Location:      domain.NewGeoJSONPoint(103.4886, 11.2981),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Register all multi-day Cardamom treks here and hire certified local guides.", KM: "ចុះឈ្មោះមុនដើរព្រៃ និងប្រើមគ្គុទ្ទេសក៍សហគមន៍។"},
			AccessTypes:   []string{"BOAT", "FOUR_BY_FOUR", "MOTORBIKE"},
			Facilities:    []string{"DRINKING_WATER", "FOOD_STALL", "GUIDE_REQUIRED", "RESTROOM"},
			SignalCoverage: domain.SignalCoverage{Smart: "WEAK", Cellcard: "NONE", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Chi Phat CBET Desk", KM: "ការិយាល័យសហគមន៍ជីផាត"}, Phone: "+855-97-888-2311", Type: "RANGER"},
			},
			IsPublished: true, VerifiedBy: approverUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Tatai Waterfall & River Rest Stop", KM: "ទឹកជ្រោះតាតៃ"},
			Notes:    domain.LocalizedText{EN: "Scenic river cascade accessible by boat from Tatai bridge.", KM: "ទឹកជ្រោះដ៏ស្រស់ស្អាតតាមដងព្រែកតាតៃ។"},
			Province: "KOH_KONG", Category: "REST_STOP",
			Location:      domain.NewGeoJSONPoint(103.1097, 11.5767),
			SafetyLevel:   "CAUTION",
			SafetySummary: domain.LocalizedText{EN: "Strong river currents June–October; wear life jackets when swimming.", KM: "ទឹកហូរខ្លាំងខែមិថុនា–តុលា សូមពាក់អាវពោង។"},
			AccessTypes:   []string{"BOAT", "CAR"},
			Facilities:    []string{"FOOD_STALL", "RESTROOM"},
			SignalCoverage: domain.SignalCoverage{Smart: "WEAK", Cellcard: "NONE", Metfone: "WEAK"},
			IsPublished: true, VerifiedBy: approverUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Koh Rong Long Set (4K) Beach Pier", KM: "កំពង់ផែឆ្នេរឡុងសិត កោះរ៉ុង"},
			Notes:    domain.LocalizedText{EN: "Calm turquoise beach pier with ferry transfers from Sihanoukville.", KM: "កំពង់ផែឆ្នេរខ្សាច់ស កោះរ៉ុង។"},
			Province: "PREAH_SIHANOUK", Category: "ATTRACTION",
			Location:      domain.NewGeoJSONPoint(103.2856, 10.6788),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Safe swimming in dry season; check ferry weather advisories in monsoon.", KM: "សុវត្ថិភាពសម្រាប់ហែលទឹករដូវប្រាំង។"},
			AccessTypes:   []string{"BOAT"},
			Facilities:    []string{"FOOD_STALL", "RESTROOM", "DRINKING_WATER"},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "GOOD", Metfone: "GOOD"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Koh Rong Clinic", KM: "មណ្ឌលសុខភាពកោះរ៉ុង"}, Phone: "+855-16-555-911", Type: "MEDICAL"},
			},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Kep National Park Loop Trailhead", KM: "ច្រកចូលផ្លូវដើរឧទ្យានជាតិកែប"},
			Notes:    domain.LocalizedText{EN: "8 km shaded jungle loop overlooking Phu Quoc and Kep coastline.", KM: "ផ្លូវដើរជុំវិញភ្នំកែបប្រវែង ៨ គ.ម។"},
			Province: "KEP", Category: "TRAILHEAD",
			Location:      domain.NewGeoJSONPoint(104.2981, 10.4892),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Well-maintained dirt track; watch out for macaques near Sunset Rock.", KM: "ផ្លូវល្អ សូមប្រយ័ត្នសត្វស្វា។"},
			AccessTypes:   []string{"MOTORBIKE", "HIKE_ONLY"},
			Facilities:    []string{"PARKING", "DRINKING_WATER"},
			EntryFee:      &domain.EntryFee{LocalKHR: 2000, ForeignerUSD: 1},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "GOOD", Metfone: "GOOD"},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Yeak Laom Volcanic Lake", KM: "បឹងយក្សឡោម"},
			Notes:    domain.LocalizedText{EN: "4,000-year-old crater lake managed by indigenous Tampuan community.", KM: "បឹងភ្នំភ្លើងធម្មជាតិដ៏ល្បីនៅរតនគិរី។"},
			Province: "RATANAKIRI", Category: "ATTRACTION",
			Location:      domain.NewGeoJSONPoint(107.0169, 13.7308),
			SafetyLevel:   "SAFE",
			SafetySummary: domain.LocalizedText{EN: "Deep water (48 m) — life jackets available for rent at wooden piers.", KM: "ទឹកជ្រៅ ៤៨ ម៉ែត្រ មានអាវពោងជួលនៅកំពង់ទឹក។"},
			AccessTypes:   []string{"CAR", "MOTORBIKE"},
			Facilities:    []string{"PARKING", "RESTROOM", "FOOD_STALL"},
			EntryFee:      &domain.EntryFee{LocalKHR: 2000, ForeignerUSD: 2},
			SignalCoverage: domain.SignalCoverage{Smart: "GOOD", Cellcard: "WEAK", Metfone: "GOOD"},
			IsPublished: true, VerifiedBy: adminUser.ID,
		},
		{
			Name:     domain.LocalizedText{EN: "Khnong Phsar Base Camp Trailhead", KM: "ច្រកចូលឡើងភ្នំខ្នងផ្សារ"},
			Notes:    domain.LocalizedText{EN: "Gateway to Cambodia's highest savannah ridge hike (1,017 m).", KM: "ច្រកចូលឡើងភ្នំខ្នងផ្សារ ខេត្តកំពង់ស្ពឺ។"},
			Province: "KAMPONG_SPEU", Category: "TRAILHEAD",
			Location:      domain.NewGeoJSONPoint(103.9044, 11.7131),
			SafetyLevel:   "CAUTION",
			SafetySummary: domain.LocalizedText{EN: "Local community guide mandatory; carry >= 3L water and rain shell.", KM: "ត្រូវមានមគ្គុទ្ទេសក៍សហគមន៍ និងត្រៀមទឹកយ៉ាងតិច ៣ លីត្រ។"},
			AccessTypes:   []string{"FOUR_BY_FOUR", "HIKE_ONLY"},
			Facilities:    []string{"GUIDE_REQUIRED", "CAMPING_ALLOWED", "PARKING"},
			SignalCoverage: domain.SignalCoverage{Smart: "NONE", Cellcard: "NONE", Metfone: "WEAK"},
			EmergencyContacts: []domain.EmergencyContact{
				{Label: domain.LocalizedText{EN: "Taing Bampong Community Ranger", KM: "សហគមន៍តាំងបំពង់"}, Phone: "+855-97-612-0044", Type: "RANGER"},
			},
			IsPublished: true, VerifiedBy: approverUser.ID,
		},
	}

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

	// 4. Seed 2 Pending Community Submissions for immediate Approval Queue testing.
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
				Contact: "+855-12-345-678",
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
				Contact: "dara@example.com",
				Note:    "Two motorbikes slipped here this morning.",
			},
		})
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
