package domain

import (
	"fmt"
	"regexp"
	"strings"

	denglerv1 "github.com/dengler/backend/gen/go/dengler/v1"
)

// LocalizedText stores bilingual EN (required) and KM (optional) strings.
type LocalizedText struct {
	EN string `bson:"en" json:"en"`
	KM string `bson:"km,omitempty" json:"km,omitempty"`
}

func (l LocalizedText) ToProto() *denglerv1.LocalizedText {
	return &denglerv1.LocalizedText{En: l.EN, Km: l.KM}
}

func LocalizedFromProto(p *denglerv1.LocalizedText) LocalizedText {
	if p == nil {
		return LocalizedText{}
	}
	return LocalizedText{
		EN: strings.TrimSpace(p.GetEn()),
		KM: strings.TrimSpace(p.GetKm()),
	}
}

// GeoJSONPoint stores coordinates in GeoJSON [lng, lat] order for MongoDB 2dsphere indexes.
type GeoJSONPoint struct {
	Type        string     `bson:"type" json:"type"`
	Coordinates [2]float64 `bson:"coordinates" json:"coordinates"`
}

func NewGeoJSONPoint(lng, lat float64) GeoJSONPoint {
	return GeoJSONPoint{
		Type:        "Point",
		Coordinates: [2]float64{lng, lat},
	}
}

func (g GeoJSONPoint) Lng() float64 { return g.Coordinates[0] }
func (g GeoJSONPoint) Lat() float64 { return g.Coordinates[1] }

func (g GeoJSONPoint) ToProto() *denglerv1.GeoPoint {
	return &denglerv1.GeoPoint{Lng: g.Coordinates[0], Lat: g.Coordinates[1]}
}

func GeoPointFromProto(p *denglerv1.GeoPoint) (GeoJSONPoint, error) {
	if p == nil {
		return GeoJSONPoint{}, fmt.Errorf("location is required")
	}
	if err := ValidateCoords(p.GetLng(), p.GetLat()); err != nil {
		return GeoJSONPoint{}, err
	}
	return NewGeoJSONPoint(p.GetLng(), p.GetLat()), nil
}

func ValidateCoords(lng, lat float64) error {
	if lng < -180 || lng > 180 || lat < -90 || lat > 90 {
		return fmt.Errorf("coordinates out of WGS 84 bounds: lng=%v lat=%v", lng, lat)
	}
	if lng == 0 && lat == 0 {
		return fmt.Errorf("coordinates (0, 0) are invalid")
	}
	return nil
}

type EntryFee struct {
	LocalKHR     int64         `bson:"local_khr" json:"local_khr"`
	ForeignerUSD float64       `bson:"foreigner_usd" json:"foreigner_usd"`
	Note         LocalizedText `bson:"note" json:"note"`
}

func (e *EntryFee) ToProto() *denglerv1.EntryFee {
	if e == nil {
		return nil
	}
	return &denglerv1.EntryFee{
		LocalKhr:     e.LocalKHR,
		ForeignerUsd: e.ForeignerUSD,
		Note:         e.Note.ToProto(),
	}
}

func EntryFeeFromProto(p *denglerv1.EntryFee) *EntryFee {
	if p == nil {
		return nil
	}
	return &EntryFee{
		LocalKHR:     p.GetLocalKhr(),
		ForeignerUSD: p.GetForeignerUsd(),
		Note:         LocalizedFromProto(p.GetNote()),
	}
}

type SignalCoverage struct {
	Smart    string `bson:"smart" json:"smart"`
	Cellcard string `bson:"cellcard" json:"cellcard"`
	Metfone  string `bson:"metfone" json:"metfone"`
}

func (s SignalCoverage) ToProto() *denglerv1.SignalCoverage {
	return &denglerv1.SignalCoverage{
		Smart:    SignalStrengthToProto(s.Smart),
		Cellcard: SignalStrengthToProto(s.Cellcard),
		Metfone:  SignalStrengthToProto(s.Metfone),
	}
}

func SignalCoverageFromProto(p *denglerv1.SignalCoverage) SignalCoverage {
	if p == nil {
		return SignalCoverage{Smart: "NONE", Cellcard: "NONE", Metfone: "NONE"}
	}
	return SignalCoverage{
		Smart:    SignalStrengthFromProto(p.GetSmart()),
		Cellcard: SignalStrengthFromProto(p.GetCellcard()),
		Metfone:  SignalStrengthFromProto(p.GetMetfone()),
	}
}

type EmergencyContact struct {
	Label LocalizedText `bson:"label" json:"label"`
	Phone string        `bson:"phone" json:"phone"`
	Type  string        `bson:"type" json:"type"`
}

func (e EmergencyContact) ToProto() *denglerv1.EmergencyContact {
	return &denglerv1.EmergencyContact{
		Label: e.Label.ToProto(),
		Phone: e.Phone,
		Type:  EmergencyContactTypeToProto(e.Type),
	}
}

func EmergencyContactsFromProto(in []*denglerv1.EmergencyContact) []EmergencyContact {
	out := make([]EmergencyContact, 0, len(in))
	for _, c := range in {
		if c == nil || strings.TrimSpace(c.GetPhone()) == "" {
			continue
		}
		out = append(out, EmergencyContact{
			Label: LocalizedFromProto(c.GetLabel()),
			Phone: strings.TrimSpace(c.GetPhone()),
			Type:  EmergencyContactTypeFromProto(c.GetType()),
		})
	}
	return out
}

type Photo struct {
	URL     string        `bson:"url" json:"url"`
	Caption LocalizedText `bson:"caption" json:"caption"`
}

func (p Photo) ToProto() *denglerv1.Photo {
	return &denglerv1.Photo{
		Url:     p.URL,
		Caption: p.Caption.ToProto(),
	}
}

func PhotosFromProto(in []*denglerv1.Photo) []Photo {
	out := make([]Photo, 0, len(in))
	for _, p := range in {
		if p == nil || strings.TrimSpace(p.GetUrl()) == "" {
			continue
		}
		out = append(out, Photo{
			URL:     strings.TrimSpace(p.GetUrl()),
			Caption: LocalizedFromProto(p.GetCaption()),
		})
	}
	return out
}

// Enum string <-> proto conversions (strip enum prefix for clean MongoDB storage).

func ProvinceFromProto(p denglerv1.Province) string {
	return strings.TrimPrefix(p.String(), "PROVINCE_")
}

func ProvinceToProto(s string) denglerv1.Province {
	if v, ok := denglerv1.Province_value["PROVINCE_"+strings.ToUpper(s)]; ok {
		return denglerv1.Province(v)
	}
	return denglerv1.Province_PROVINCE_UNSPECIFIED
}

func CategoryFromProto(c denglerv1.CheckpointCategory) string {
	return strings.TrimPrefix(c.String(), "CHECKPOINT_CATEGORY_")
}

func CategoryToProto(s string) denglerv1.CheckpointCategory {
	if v, ok := denglerv1.CheckpointCategory_value["CHECKPOINT_CATEGORY_"+strings.ToUpper(s)]; ok {
		return denglerv1.CheckpointCategory(v)
	}
	return denglerv1.CheckpointCategory_CHECKPOINT_CATEGORY_UNSPECIFIED
}

func SafetyLevelFromProto(l denglerv1.SafetyLevel) string {
	return strings.TrimPrefix(l.String(), "SAFETY_LEVEL_")
}

func SafetyLevelToProto(s string) denglerv1.SafetyLevel {
	if v, ok := denglerv1.SafetyLevel_value["SAFETY_LEVEL_"+strings.ToUpper(s)]; ok {
		return denglerv1.SafetyLevel(v)
	}
	return denglerv1.SafetyLevel_SAFETY_LEVEL_UNSPECIFIED
}

func ReviewStateToProto(s string) denglerv1.ReviewState {
	if v, ok := denglerv1.ReviewState_value["REVIEW_STATE_"+strings.ToUpper(s)]; ok {
		return denglerv1.ReviewState(v)
	}
	return denglerv1.ReviewState_REVIEW_STATE_UNSPECIFIED
}

func AccessTypesFromProto(in []denglerv1.AccessType) []string {
	out := make([]string, 0, len(in))
	for _, a := range in {
		if a == denglerv1.AccessType_ACCESS_TYPE_UNSPECIFIED {
			continue
		}
		out = append(out, strings.TrimPrefix(a.String(), "ACCESS_TYPE_"))
	}
	return out
}

func AccessTypesToProto(in []string) []denglerv1.AccessType {
	out := make([]denglerv1.AccessType, 0, len(in))
	for _, s := range in {
		if v, ok := denglerv1.AccessType_value["ACCESS_TYPE_"+strings.ToUpper(s)]; ok {
			out = append(out, denglerv1.AccessType(v))
		}
	}
	return out
}

func FacilitiesFromProto(in []denglerv1.Facility) []string {
	out := make([]string, 0, len(in))
	for _, f := range in {
		if f == denglerv1.Facility_FACILITY_UNSPECIFIED {
			continue
		}
		out = append(out, strings.TrimPrefix(f.String(), "FACILITY_"))
	}
	return out
}

func FacilitiesToProto(in []string) []denglerv1.Facility {
	out := make([]denglerv1.Facility, 0, len(in))
	for _, s := range in {
		if v, ok := denglerv1.Facility_value["FACILITY_"+strings.ToUpper(s)]; ok {
			out = append(out, denglerv1.Facility(v))
		}
	}
	return out
}

func SignalStrengthFromProto(s denglerv1.SignalStrength) string {
	if s == denglerv1.SignalStrength_SIGNAL_STRENGTH_UNSPECIFIED {
		return "NONE"
	}
	return strings.TrimPrefix(s.String(), "SIGNAL_STRENGTH_")
}

func SignalStrengthToProto(s string) denglerv1.SignalStrength {
	if v, ok := denglerv1.SignalStrength_value["SIGNAL_STRENGTH_"+strings.ToUpper(s)]; ok {
		return denglerv1.SignalStrength(v)
	}
	return denglerv1.SignalStrength_SIGNAL_STRENGTH_NONE
}

func EmergencyContactTypeFromProto(t denglerv1.EmergencyContactType) string {
	if t == denglerv1.EmergencyContactType_EMERGENCY_CONTACT_TYPE_UNSPECIFIED {
		return "LOCAL_AUTHORITY"
	}
	return strings.TrimPrefix(t.String(), "EMERGENCY_CONTACT_TYPE_")
}

func EmergencyContactTypeToProto(s string) denglerv1.EmergencyContactType {
	if v, ok := denglerv1.EmergencyContactType_value["EMERGENCY_CONTACT_TYPE_"+strings.ToUpper(s)]; ok {
		return denglerv1.EmergencyContactType(v)
	}
	return denglerv1.EmergencyContactType_EMERGENCY_CONTACT_TYPE_LOCAL_AUTHORITY
}

func SubmissionTypeFromProto(t denglerv1.SubmissionType) string {
	return strings.TrimPrefix(t.String(), "SUBMISSION_TYPE_")
}

func SubmissionTypeToProto(s string) denglerv1.SubmissionType {
	if v, ok := denglerv1.SubmissionType_value["SUBMISSION_TYPE_"+strings.ToUpper(s)]; ok {
		return denglerv1.SubmissionType(v)
	}
	return denglerv1.SubmissionType_SUBMISSION_TYPE_UNSPECIFIED
}

func SubmissionStatusFromProto(st denglerv1.SubmissionStatus) string {
	return strings.TrimPrefix(st.String(), "SUBMISSION_STATUS_")
}

func SubmissionStatusToProto(s string) denglerv1.SubmissionStatus {
	if v, ok := denglerv1.SubmissionStatus_value["SUBMISSION_STATUS_"+strings.ToUpper(s)]; ok {
		return denglerv1.SubmissionStatus(v)
	}
	return denglerv1.SubmissionStatus_SUBMISSION_STATUS_UNSPECIFIED
}

func UserRoleFromProto(r denglerv1.UserRole) string {
	return strings.TrimPrefix(r.String(), "USER_ROLE_")
}

func UserRoleToProto(s string) denglerv1.UserRole {
	if v, ok := denglerv1.UserRole_value["USER_ROLE_"+strings.ToUpper(s)]; ok {
		return denglerv1.UserRole(v)
	}
	return denglerv1.UserRole_USER_ROLE_UNSPECIFIED
}

func TrustLevelFromProto(t denglerv1.TrustLevel) string {
	return strings.TrimPrefix(t.String(), "TRUST_LEVEL_")
}

func TrustLevelToProto(s string) denglerv1.TrustLevel {
	if v, ok := denglerv1.TrustLevel_value["TRUST_LEVEL_"+strings.ToUpper(s)]; ok {
		return denglerv1.TrustLevel(v)
	}
	return denglerv1.TrustLevel_TRUST_LEVEL_COMMUNITY_REPORTED
}

var nonAlnumRegex = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify builds a URL-safe slug from name + province.
func Slugify(nameEN, province string) string {
	base := strings.ToLower(strings.TrimSpace(nameEN) + "-" + strings.TrimSpace(province))
	base = nonAlnumRegex.ReplaceAllString(base, "-")
	base = strings.Trim(base, "-")
	if base == "" {
		return "checkpoint"
	}
	return base
}
