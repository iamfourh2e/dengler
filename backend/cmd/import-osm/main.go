package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/dengler/backend/internal/checkpoint"
	"github.com/dengler/backend/internal/config"
	"github.com/dengler/backend/internal/db"
	"github.com/dengler/backend/internal/domain"
)

const defaultOverpassURL = "https://overpass-api.de/api/interpreter"

type overpassResponse struct {
	Elements []overpassElement `json:"elements"`
}

type overpassElement struct {
	Type   string            `json:"type"`
	ID     int64             `json:"id"`
	Lat    float64           `json:"lat"`
	Lon    float64           `json:"lon"`
	Center *overpassCenter   `json:"center,omitempty"`
	Tags   map[string]string `json:"tags"`
}

type overpassCenter struct {
	Lat float64 `json:"lat"`
	Lon float64 `json:"lon"`
}

func (e overpassElement) coords() (lng, lat float64, ok bool) {
	if e.Lat != 0 && e.Lon != 0 {
		return e.Lon, e.Lat, true
	}
	if e.Center != nil && e.Center.Lat != 0 && e.Center.Lon != 0 {
		return e.Center.Lon, e.Center.Lat, true
	}
	return 0, 0, false
}

func main() {
	provinceFilter := flag.String("province", "ALL", "Filter by province (e.g. SIEM_REAP, KAMPOT, PHNOM_PENH, ALL)")
	limit := flag.Int("limit", 150, "Maximum number of POIs to import")
	dryRun := flag.Bool("dry-run", false, "Fetch and print POIs without writing to MongoDB")
	published := flag.Bool("published", true, "Publish imported POIs immediately")
	overpassURL := flag.String("overpass-url", defaultOverpassURL, "Overpass API interpreter endpoint")
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	targetProvince := strings.ToUpper(strings.TrimSpace(*provinceFilter))

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	query := buildOverpassQuery(targetProvince, *limit)
	logger.Info("querying OpenStreetMap Overpass API", "province", targetProvince, "limit", *limit)

	elements, err := fetchOverpass(ctx, *overpassURL, query)
	if err != nil {
		logger.Error("overpass query failed", "err", err)
		os.Exit(1)
	}
	logger.Info("fetched elements from Overpass API", "count", len(elements))

	inputs := make([]checkpoint.CreateInput, 0, len(elements))
	for _, el := range elements {
		in, ok := elementToCheckpointInput(el, *published)
		if !ok {
			continue
		}
		if targetProvince != "ALL" && targetProvince != "" && in.Province != targetProvince {
			continue
		}
		inputs = append(inputs, in)
		if *limit > 0 && len(inputs) >= *limit {
			break
		}
	}

	logger.Info("prepared Dengler checkpoint candidates", "count", len(inputs))

	if *dryRun {
		for i, in := range inputs {
			fmt.Printf("%d. [%s][%s] %s (%s) @ %.5f, %.5f\n",
				i+1, in.Province, in.Category, in.Name.EN, in.Name.KM, in.Location.Lat(), in.Location.Lng())
		}
		return
	}

	cfg := config.Load()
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

	cpRepo := checkpoint.NewMongoRepository(database)
	cpSvc := checkpoint.NewService(cpRepo)

	created, skipped := 0, 0
	for _, in := range inputs {
		slug := domain.Slugify(in.Name.EN, in.Province)
		if _, err := cpRepo.GetBySlug(ctx, slug); err == nil {
			skipped++
			continue
		} else if !errors.Is(err, checkpoint.ErrNotFound) {
			logger.Warn("lookup slug failed", "slug", slug, "err", err)
			continue
		}

		if _, err := cpSvc.Create(ctx, in); err != nil {
			logger.Warn("create checkpoint failed", "name", in.Name.EN, "err", err)
			continue
		}
		created++
	}

	logger.Info("OSM POI import complete", "created", created, "skipped_existing", skipped)
}

func buildOverpassQuery(province string, limit int) string {
	bbox := cambodiaBBox(province)
	maxResults := limit * 2
	if maxResults <= 0 || maxResults > 1000 {
		maxResults = 400
	}
	return fmt.Sprintf(`[out:json][timeout:45];
(
  node["tourism"~"^(attraction|viewpoint|camp_site|museum)$"]["name"](%s);
  way["tourism"~"^(attraction|viewpoint|camp_site|museum)$"]["name"](%s);
  node["waterway"="waterfall"]["name"](%s);
  node["natural"~"^(peak|cave_entrance|spring)$"]["name"](%s);
  node["amenity"~"^(hospital|clinic|police|fuel|drinking_water)$"]["name"](%s);
  node["highway"="trailhead"]["name"](%s);
);
out center %d;`, bbox, bbox, bbox, bbox, bbox, bbox, maxResults)
}

func cambodiaBBox(province string) string {
	// Format: south,west,north,east
	switch province {
	case "PHNOM_PENH":
		return "11.45,104.78,11.68,105.02"
	case "SIEM_REAP":
		return "13.05,103.65,13.85,104.35"
	case "KAMPOT":
		return "10.45,103.85,11.05,104.55"
	case "KEP":
		return "10.40,104.25,10.60,104.45"
	case "PREAH_SIHANOUK":
		return "10.45,103.20,10.95,103.95"
	case "KOH_KONG":
		return "10.80,102.75,12.10,103.90"
	case "MONDULKIRI":
		return "12.05,106.55,13.25,107.60"
	case "RATANAKIRI":
		return "13.20,106.55,14.55,107.60"
	case "KAMPONG_SPEU":
		return "11.05,103.85,12.05,104.65"
	case "BATTAMBANG":
		return "12.50,102.45,13.65,103.55"
	default:
		// Whole Cambodia
		return "9.90,102.30,14.70,107.65"
	}
}

func fetchOverpass(ctx context.Context, endpoint, query string) ([]overpassElement, error) {
	form := url.Values{}
	form.Set("data", query)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "DenglerMapImporter/1.0 (+https://dengler.app)")

	resp, err := (&http.Client{Timeout: 60 * time.Second}).Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return nil, fmt.Errorf("overpass HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed overpassResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("decode overpass json: %w", err)
	}
	return parsed.Elements, nil
}

func elementToCheckpointInput(el overpassElement, published bool) (checkpoint.CreateInput, bool) {
	lng, lat, ok := el.coords()
	if !ok || domain.ValidateCoords(lng, lat) != nil {
		return checkpoint.CreateInput{}, false
	}

	nameEN, nameKM := extractLocalizedNames(el.Tags)
	if nameEN == "" {
		return checkpoint.CreateInput{}, false
	}

	category, safetyLevel := mapOSMCategoryAndSafety(el.Tags)
	province := inferProvince(lng, lat)

	var noteParts []string
	if desc := strings.TrimSpace(el.Tags["description"]); desc != "" {
		noteParts = append(noteParts, desc)
	}
	if hours := strings.TrimSpace(el.Tags["opening_hours"]); hours != "" {
		noteParts = append(noteParts, "Hours: "+hours)
	}
	if phone := strings.TrimSpace(el.Tags["phone"]); phone != "" {
		noteParts = append(noteParts, "Phone: "+phone)
	}
	noteParts = append(noteParts, fmt.Sprintf("Imported from OpenStreetMap (%s/%d).", el.Type, el.ID))

	return checkpoint.CreateInput{
		Name:     domain.LocalizedText{EN: nameEN, KM: nameKM},
		Notes:    domain.LocalizedText{EN: strings.Join(noteParts, " ")},
		Province: province,
		Category: category,
		Location: domain.NewGeoJSONPoint(lng, lat),
		SafetyLevel: safetyLevel,
		SafetySummary: domain.LocalizedText{
			EN: "Community/OSM mapped point. Verify local conditions before travel.",
			KM: "ទីតាំងទាញពី OpenStreetMap។ សូមពិនិត្យស្ថានភាពជាក់ស្តែងមុនធ្វើដំណើរ។",
		},
		SignalCoverage: domain.SignalCoverage{Smart: "WEAK", Cellcard: "WEAK", Metfone: "WEAK"},
		IsPublished:    published,
		VerifiedBy:     "osm-overpass",
		TrustLevel:     "COMMUNITY_REPORTED",
	}, true
}

func extractLocalizedNames(tags map[string]string) (en, km string) {
	rawName := strings.TrimSpace(tags["name"])
	en = strings.TrimSpace(tags["name:en"])
	if en == "" {
		en = strings.TrimSpace(tags["int_name"])
	}
	km = strings.TrimSpace(tags["name:km"])

	if km == "" && containsKhmer(rawName) {
		km = rawName
	}
	if en == "" {
		en = rawName
	}
	return en, km
}

func containsKhmer(s string) bool {
	for _, r := range s {
		if r >= 0x1780 && r <= 0x17FF {
			return true
		}
	}
	return false
}

func mapOSMCategoryAndSafety(tags map[string]string) (category, safety string) {
	switch {
	case tags["tourism"] == "camp_site":
		return "CAMPING", "CAUTION"
	case tags["highway"] == "trailhead":
		return "TRAILHEAD", "CAUTION"
	case tags["waterway"] == "waterfall" || tags["natural"] == "peak" || tags["natural"] == "cave_entrance":
		return "ATTRACTION", "CAUTION"
	case tags["amenity"] == "hospital" || tags["amenity"] == "clinic":
		return "EMERGENCY_MEDICAL", "SAFE"
	case tags["amenity"] == "police":
		return "POLICE_TOURIST", "SAFE"
	case tags["amenity"] == "fuel":
		return "FUEL_CHARGING", "SAFE"
	case tags["amenity"] == "drinking_water" || tags["natural"] == "spring":
		return "WATER_SOURCE", "SAFE"
	case tags["tourism"] == "information":
		return "REST_STOP", "SAFE"
	default:
		return "ATTRACTION", "SAFE"
	}
}

type provinceCenter struct {
	code string
	lat  float64
	lng  float64
}

var provinceCenters = []provinceCenter{
	{code: "PHNOM_PENH", lat: 11.5564, lng: 104.9282},
	{code: "SIEM_REAP", lat: 13.3633, lng: 103.8564},
	{code: "KAMPOT", lat: 10.6104, lng: 104.1814},
	{code: "KEP", lat: 10.4829, lng: 104.3167},
	{code: "PREAH_SIHANOUK", lat: 10.6275, lng: 103.5221},
	{code: "KOH_KONG", lat: 11.6153, lng: 102.9838},
	{code: "MONDULKIRI", lat: 12.4558, lng: 107.1881},
	{code: "RATANAKIRI", lat: 13.7394, lng: 106.9873},
	{code: "KAMPONG_SPEU", lat: 11.4533, lng: 104.5209},
	{code: "BATTAMBANG", lat: 13.0957, lng: 103.2022},
}

func inferProvince(lng, lat float64) string {
	best := "OTHER"
	bestDist := 1.1 // ~120 km max radius for named province centers
	for _, p := range provinceCenters {
		d := math.Hypot(lat-p.lat, lng-p.lng)
		if d < bestDist {
			bestDist = d
			best = p.code
		}
	}
	return best
}
