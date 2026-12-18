# Dengler — Tourism & Outdoor Safety Checkpoint Map

> **Status:** EGM-Reviewed Design & Architecture Plan (v1.1 — Ready for Implementation)  
> **Target Region:** Cambodia (initial rollout: Kampot, Mondulkiri, Siem Reap, Koh Kong / Cardamom Mountains, Preah Sihanouk / Koh Rong)  
> **Stack:** Go gRPC (`iamfourh2e/backend-go-skill`) + MongoDB | Flutter (Mobile) | React + TanStack (Web Admin)

---

## 1. Problem Statement & Product Vision

Tourists and outdoor travelers exploring Cambodia—especially rural mountains, waterfalls, islands, and eco-tourism trails—lack a single reliable source of truth for **where checkpoints are located**, **which zones are currently safe vs. hazardous**, and **what practical conditions to expect on the ground** (cell signal, seasonal flood/mud risk, road access type, nearest ranger or medical help).

**Dengler** solves this by combining:
1. **Interactive Checkpoint & Safety Zone Map:** Geospatial pins for attractions, trailheads, rest stops, ranger stations, medical clinics, and hazards, overlaid with color-coded safety zones (`SAFE`, `CAUTION`, `RESTRICTED`).
2. **Actionable Field Intelligence:** Bilingual (`en` / `km`) checkpoint details including safety status & verification freshness, Cambodian carrier signal coverage (Smart, Cellcard, Metfone), access requirements (car, motorbike, 4x4, hike-only, boat), facilities, and one-tap emergency contacts.
3. **Offline-Resilient Traveler Experience:** Full province/country map bundles (checkpoints + safety zones + emergency contacts) cached locally on device with an offline-first List & Emergency Directory fallback when map tiles cannot load.
4. **Curated Verification Workflow:** A React + TanStack web admin portal where administrators manage checkpoints, place safety zones, and record verification timestamps with fail-closed hazard expiry.

---

## 2. Scope Definition

### 2.1 In Scope (v1.0 MVP)
- **Public Map, Discovery, Bookmarks & Community Requests (Flutter Mobile App):**
  - Interactive `flutter_map` displaying clustered checkpoints and color-coded safety zones (`SAFE` green, `CAUTION` amber, `RESTRICTED` red, `EXPIRED_PENDING_REVIEW` dashed amber/red).
  - Single cacheable bundle fetch (`GET /v1/map-bundle`) returning all published checkpoints and active/pending-review safety zones with `ETag` caching.
  - Client-side instant filtering (province, category, safety status, **Saved/Bookmarked**), Haversine proximity sorting ("Nearest to me"), and safety-zone containment checks (zero latency, works offline).
  - **Optional Google Sign-In (`USER` role) + Cloud Bookmarks:** Tourists can browse without login (with local bookmarks), or sign in with 1-tap **Google Sign-In** (`POST /v1/auth/google`) to sync bookmarks across devices (`GET/POST/DELETE /v1/bookmarks`) and track their submitted checkpoint requests.
  - Rich checkpoint detail sheet (bilingual EN/KM with fallback to EN, safety badge & verification age, carrier signal bars, access types, facilities, notes, emergency one-tap call, photos, bookmark toggle).
  - **Suggest / Report Flow (Public Request):** Tourists and local guides can submit a request for a new checkpoint, a safety update on an existing checkpoint, or a new hazard zone (`POST /v1/submissions`). Requests are rate-limited and **never go live until authorized**.
  - Offline-first JSON bundle cache (`path_provider`) + searchable **List & Emergency Directory** view so travelers retain checkpoints, saved places, safety warnings, and emergency phone numbers even when mobile signal and map tiles are unavailable.
- **Admin & Approval Portal (React + Vite + TypeScript + shadcn/ui + TanStack):**
  - UI built with **shadcn/ui** (`preset=b2D0wqNxT`, `template=vite`) + Tailwind CSS for a clean, modern dashboard aesthetic (sidebar navigation, data tables, slide-over sheets, status badges).
  - Cookie-authenticated console with a simple 3-tier user model: `GUEST` (no login, Flutter app read + submit requests), `APPROVER` (review/approve/reject requests & verify safety), and `ADMIN` (full control + delete + manage approver accounts).
  - **Approval Queue (`/approvals`):** TanStack Table of `PENDING` submissions with map preview, optional edit-before-approve, **Approve & Publish** (atomically creates/updates live data with `verified_by = approver_id`), and **Reject** (with required reason).
  - Checkpoints CRUD: TanStack Table with search/filter + MapLibre pin picker + bilingual EN/KM form + multipart photo upload + "Mark Verified Today" action.
  - Safety Zones CRUD: 1-click center pin + radius slider on MapLibre (`CIRCLE` geometry in v1) + severity level + review date (`valid_until`) + explicit deactivate/re-verify actions.
- **Backend API (Go gRPC + gRPC-Gateway + MongoDB):**
  - Protocol Buffers (`proto` / `Buf`) as the single contract source of truth, following `iamfourh2e/backend-go-skill` (Repository-Service pattern + gRPC interceptors).
  - `gRPC-Gateway` dialed over **loopback gRPC** (`127.0.0.1:50051`) so all HTTP/JSON traffic executes the exact same Recovery, Logging, and Auth interceptors.
  - MongoDB 7 with compound `2dsphere` geospatial indexes and soft-delete support.
  - Pluggable `MediaStorage` interface (local volume in dev; S3/Cloudflare R2 in prod).

### 2.2 Explicitly Out of Scope (Deferred to v2+)
- Public user accounts, social reviews, and unmoderated direct publishing (all public requests go through the v1 Approval Queue).
- Arbitrary GeoJSON `Polygon`/`MultiPolygon` drawing (`terra-draw` + S2 validation) — v1 uses circles (`center + radius_m`), schema is forward-compatible with polygons.
- Real-time GPS tracking, live SOS emergency dispatch, or SMS fallback beacons.
- Full offline vector map tile pack downloads (PMTiles / MBTiles per province).
- Separate immutable `audit_logs` collection (v1 tracks `last_verified_at`, `verified_by`, `updated_at`, and `submissions.reviewed_by` / `reviewed_at` / `review_note`).
- Multi-checkpoint route planning, turn-by-turn navigation, and GPX recording.

---

## 3. System Architecture

```mermaid
flowchart LR
    subgraph Clients
        FL["Flutter Mobile App<br/>(flutter_map + Riverpod + JSON Bundle Cache)"]
        WEB["React Admin Web<br/>(TanStack Router + Query + Table + MapLibre)"]
    end

    subgraph Edge["Reverse Proxy / CDN (Prod: Cloudflare / Caddy)"]
        PROXY["HTTPS TLS + Cache-Control/ETag + Rate Limit"]
    end

    subgraph Backend["Go Backend (backend-go-skill, Go 1.23+)"]
        GW["gRPC-Gateway (HTTP/JSON :8080)<br/>CORS + Cookie-to-Metadata + Multipart Upload"]
        GRPC["gRPC Server (:50051)<br/>Interceptors: Recovery, slog Logging, JWT Auth"]
        SVC["Service Layer<br/>(Checkpoint, SafetyZone, Auth, Media)"]
        REPO["Repository Layer<br/>(mongo-driver/v2)"]
    end

    subgraph Storage
        MONGO[("MongoDB 7<br/>Compound 2dsphere Indexes")]
        MEDIA[("MediaStorage Interface<br/>(Local Volume dev / R2 prod)")]
    end

    FL -->|"HTTPS/JSON (GET /v1/map-bundle)"| PROXY
    WEB -->|"HTTPS/JSON (OpenAPI TS Client + Cookie)"| PROXY
    PROXY --> GW
    GW -->|"Loopback gRPC (127.0.0.1:50051)"| GRPC
    GRPC --> SVC
    SVC --> REPO
    REPO --> MONGO
    SVC --> MEDIA
```

### 3.1 Key Architectural Decisions

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **Client Transport** | **HTTPS/JSON via `gRPC-Gateway`** for both Flutter and React; gRPC stays internal on `:50051` | Preserves `backend-go-skill` Go gRPC + Buf architecture while avoiding Dart protobuf/gRPC tooling overhead, improving rural 3G/4G reliability, and enabling free CDN/ETag caching on public `GET` routes. |
| **Gateway Wiring** | **Loopback dialing** (`Register*HandlerFromEndpoint` to `127.0.0.1:50051`) | In-process `gRPC-Gateway` registration bypasses gRPC server interceptors. Loopback dialing guarantees Recovery, Logging, and JWT Auth interceptors run on every HTTP request. |
| **Map Data Delivery & Offline** | **Single cacheable bundle** (`GET /v1/map-bundle`) + local JSON file cache | Even 300 checkpoints + 50 safety zones is ~150 KB gzipped. Eliminates viewport truncation bugs (which could silently drop hazards), removes SQLite sync complexity, and guarantees offline access to both checkpoints **and** safety zones. |
| **Safety Zone Geometry (v1)** | **Circle (`center` GeoJSON Point + `radius_m`)**, forward-compatible with `POLYGON` in v2 | 1-click admin placement, trivial rendering in MapLibre & `flutter_map`, 1-line Haversine containment check, and zero spherical polygon self-intersection failures (`MongoDB 16755`). |
| **Hazard Expiry Semantics** | **Fail-closed (`EXPIRED_PENDING_REVIEW`)** | Expired `RESTRICTED`/`CAUTION` zones NEVER auto-hide. They stay visible on the map with a warning banner until an admin explicitly re-verifies or deactivates them. |
| **Auth & Authorization** | **Google Sign-In** (`idtoken` verification) for `USER` (mobile bookmarks/requests) + email/password (`argon2id`) for `ADMIN`/`APPROVER`; Bearer JWT (mobile) & `HttpOnly; Secure; SameSite=Strict` cookie (web) backed by MongoDB `sessions` revocation | Zero password/signup friction for tourists via Google Sign-In, clean 3-role DB model (`USER`, `APPROVER`, `ADMIN`) + `GUEST` browsing, and instant session revocation on logout or deactivation. |
| **Media Upload** | Authenticated `POST /v1/media` (`multipart/form-data`, max 5 MB, JPEG/PNG/WebP allowlist) behind a Go `MediaStorage` interface | Removes MinIO + presigned URL + CORS plumbing in dev while keeping a clean swap path to Cloudflare R2/S3 in prod. |
| **Map Tiles** | MapTiler (configured via env `MAP_TILE_URL` / API key) with OSM fallback for local dev only | OSM public tile servers prohibit heavy production app traffic; env-driven tile URL lets both Flutter and MapLibre switch cleanly. |

---

## 4. Data Model (MongoDB 7)

All coordinates follow **GeoJSON standard order: `[longitude, latitude]`** (WGS 84).  
All bilingual fields use `{ "en": string (required), "km": string (optional — client falls back to en) }`.

### 4.1 `checkpoints` Collection

```json
{
  "_id": "ObjectId",
  "slug": "popokvil-waterfall-kampot",
  "name": {
    "en": "Popokvil Waterfall",
    "km": "ទឹកជ្រោះពពកវិល"
  },
  "notes": {
    "en": "Two-tier waterfall on Bokor Mountain plateau. Slippery basalt rocks during monsoon.",
    "km": "ទឹកជ្រោះពីរជាន់នៅលើភ្នំបូកគោ..."
  },
  "province": "KAMPOT",
  "category": "ATTRACTION",
  "location": {
    "type": "Point",
    "coordinates": [104.0512, 10.6598]
  },
  "safety": {
    "status": "CAUTION",
    "summary": {
      "en": "Slippery rocks and dense fog after 3 PM in wet season.",
      "km": "ថ្មរអិល និងអ័ព្ទក្រាស់ក្រោយម៉ោង ៣ រសៀលក្នុងរដូវវស្សា។"
    },
    "last_verified_at": "2026-11-20T08:00:00Z",
    "verified_by": "admin_user_id"
  },
  "access_types": ["CAR", "MOTORBIKE"],
  "facilities": ["PARKING", "RESTROOM", "FOOD_STALL"],
  "entry_fee": {
    "local_khr": 2000,
    "foreigner_usd": 2,
    "note": { "en": "Paid at park gate", "km": "បង់នៅច្រកចូលឧទ្យាន" }
  },
  "signal_coverage": {
    "smart": "GOOD",
    "cellcard": "WEAK",
    "metfone": "GOOD"
  },
  "emergency_contacts": [
    {
      "label": { "en": "Bokor Park Ranger", "km": "ឧទ្យានុរក្សបូកគោ" },
      "phone": "+855-12-000-000",
      "type": "RANGER"
    }
  ],
  "photos": [
    {
      "url": "/media/checkpoints/a1b2c3d4.webp",
      "caption": { "en": "Upper tier in October", "km": "ជាន់លើខែតុលា" }
    }
  ],
  "is_published": true,
  "deleted_at": null,
  "created_at": "2026-11-01T00:00:00Z",
  "updated_at": "2026-11-20T08:00:00Z"
}
```

**Indexes on `checkpoints`:**
- `{ "deleted_at": 1, "is_published": 1, "location": "2dsphere" }` — compound geo index (excludes unpublished/deleted docs).
- `{ "deleted_at": 1, "is_published": 1, "province": 1, "category": 1, "safety.status": 1 }` — filtered list & bundle queries.
- `{ "slug": 1 }` — **partial unique index** (`partialFilterExpression: { "deleted_at": null }`) so soft-deleted slugs can be reused.

### 4.2 `safety_zones` Collection

```json
{
  "_id": "ObjectId",
  "name": {
    "en": "Cardamom Lower Trail — Flash Flood Zone",
    "km": "តំបន់ទឹកជំនន់រហ័ស ជួរភ្នំក្រវាញ"
  },
  "province": "KOH_KONG",
  "level": "RESTRICTED",
  "reason": {
    "en": "Active river swelling during heavy rainfall. Trail closed until water recedes.",
    "km": "ទឹកទន្លេឡើងខ្លាំងពេលមានភ្លៀងធ្លាក់..."
  },
  "geometry_type": "CIRCLE",
  "center": {
    "type": "Point",
    "coordinates": [103.413, 11.511]
  },
  "radius_m": 1500,
  "valid_from": "2026-10-01T00:00:00Z",
  "valid_until": "2026-12-01T00:00:00Z",
  "last_verified_at": "2026-11-25T09:30:00Z",
  "verified_by": "admin_user_id",
  "is_active": true,
  "deleted_at": null,
  "created_at": "2026-10-01T00:00:00Z",
  "updated_at": "2026-11-25T09:30:00Z"
}
```

**Fail-Closed Status Derivation (Computed Server-Side on Read):**
- If `is_active == false` or `deleted_at != null` → not returned in public map bundle.
- If `is_active == true` and `valid_until != null` and `now > valid_until`:
  - Zone **remains included** in public map bundle with `review_state = EXPIRED_PENDING_REVIEW` and `is_stale = true`.
  - Mobile app displays a warning banner: *"Advisory expired — do not assume safe until re-verified"*.
- Otherwise → `review_state = ACTIVE`.

**Indexes on `safety_zones`:**
- `{ "deleted_at": 1, "is_active": 1, "center": "2dsphere" }`
- `{ "deleted_at": 1, "is_active": 1, "province": 1, "level": 1, "valid_until": 1 }`

### 4.3 `submissions` Collection (Maker-Checker Approval Queue)

```json
{
  "_id": "ObjectId",
  "type": "NEW_CHECKPOINT",
  "status": "PENDING",
  "target_id": null,
  "province": "KAMPOT",
  "payload": {
    "name": { "en": "Secret Lake Viewpoint", "km": "" },
    "category": "ATTRACTION",
    "location": { "type": "Point", "coordinates": [104.265, 10.631] },
    "safety_level": "CAUTION",
    "safety_summary": { "en": "Muddy access road after rain", "km": "" },
    "notes": { "en": "Great sunset spot, motorbike only in wet season", "km": "" }
  },
  "submitter": {
    "name": "Sokha (Local Guide)",
    "contact": "+855-12-345-678",
    "note": "Visited today after heavy rain"
  },
  "reviewed_by": null,
  "reviewed_at": null,
  "review_note": "",
  "resulting_entity_id": null,
  "created_at": "2026-11-28T10:00:00Z",
  "updated_at": "2026-11-28T10:00:00Z"
}
```

**Indexes on `submissions`:**
- `{ "status": 1, "created_at": -1 }` — Approval Queue ordering (`PENDING` first).
- `{ "target_id": 1, "status": 1 }` — surfaces duplicate pending updates for the same checkpoint/zone.

**Concurrency & Safety Guarantees:**
- `PENDING` and `REJECTED` submissions are **never** returned in `GET /v1/map-bundle` or public read endpoints.
- `ApproveSubmission` uses a conditional update (`filter: { _id, status: "PENDING" }`) so concurrent approvals cannot create duplicate live checkpoints or zones.

### 4.4 `users`, `sessions` & `bookmarks` Collections
- `users`: `{ _id, email (unique), google_sub (sparse unique), password_hash (argon2id, optional for Google-only users), display_name, avatar_url, role ("USER" | "APPROVER" | "ADMIN"), is_active, created_at, updated_at }`
- `sessions`: `{ _id, user_id, token_hash (SHA-256 of JWT jti), expires_at (TTL index), revoked_at }` — checked on every authenticated request so deactivation or logout takes effect immediately.
- `bookmarks`: `{ _id, user_id, checkpoint_id, created_at }` with unique compound index `{ user_id: 1, checkpoint_id: 1 }`.

### 4.5 `user_checkpoints` Collection (Personal Checkpoints)
Private, user-owned map checkpoints created offline-first on the device and optionally synced to the user's account. Guests work entirely client-side; signing in claims device records to the account.
- Fields: `{ _id (uuid), user_id, client_id ("uc_<uuid>" client idempotency key), name/notes/safety_summary (LocalizedText), province, category, location (GeoJSON Point), safety_level (default CAUTION), access_types, facilities, signal_coverage, emergency_contacts, photos (<=3, server /media/ or http(s) URLs), created_at, updated_at, deleted_at (soft-delete tombstone) }`.
- Indexes: unique `{ user_id: 1, client_id: 1 }` (idempotent upsert), `{ user_id: 1, deleted_at: 1, location: "2dsphere" }`, `{ user_id: 1, updated_at: 1, _id: 1 }` (incremental sync / pagination).
- Limits: max 500 active records per account, 3 photos, name EN <=120 / KM <=160, notes/summary length caps, location validated against WGS 84 + Cambodia bounds; owner always derived from the authenticated principal.
- Sync semantics: client pushes `changed` records + `deleted_client_ids`; server validates the whole batch, rejects duplicate `client_id`s, enforces quota (after simulating deletes), applies deletes first as tombstones, then upserts with a last-write-wins guard on incoming `updated_at`, and returns canonical records (including tombstones) + acknowledged `deleted_client_ids` + `synced_at`. Tombstones are purged after 30 days.
- Privacy: **never** returned by `/v1/map-bundle`, `/v1/checkpoints`, or public search. Public sharing only occurs through `POST /v1/submissions` and approval in the Maker-Checker queue; personal records are always treated as `TRUST_LEVEL_COMMUNITY_REPORTED` and never override official safety zones.

### 4.6 Offline Map Areas (Client-side PWA)
Saved in IndexedDB (`dengler_offline_v1`, version 2) alongside `map_bundles`:
- `user_checkpoints` store (`keyPath: "id"`, index `owner_key`, index `updated_at`): full personal checkpoint records including local compressed photo data URLs; metadata also mirrored to `localStorage` (`dengler_user_checkpoints_v1`, capped 200 records) for synchronous first render. Owner scoping: `device:<deviceId>` for guests, `user:<userId>` when signed in; other owners' cached records stay in IndexedDB but are hidden.
- `offline_areas` store (`keyPath: "id"`): `{ id, label, styleId, bounds, minZoom, maxZoom, tileCount, urlTemplate, created_at, updated_at?, downloaded_tiles?, download_cursor?, download_state? }` (`download_state`: `idle | downloading | paused | complete`; older records remain valid).
- Area naming (`lib/offline-area-naming.ts` + `lookupNearbyPlace` options): instant offline fallback from `inferProvinceFromCoords` + `PROVINCES` (`label`/`km`), refined online by a debounced locality-level (`zoom=12`) Nominatim reverse geocode with `Accept-Language`/`namedetails`, request abort/stale-response guard, cache, and 80-char cap. Manual input is tracked separately so auto-suggestions never overwrite user text.
- Map picker: `OfflineMapDialog` embeds a compact flat `CambodiaMap` (`disablePitch`, `showControls={false}`, `highlightBounds`, `fitBoundsTarget`, `recenterTarget`, `onUserInteraction`, `onPickLocation`) matching the personal-checkpoint picker pattern; panning/zooming updates bounds and tapping recenters while keeping span. `CambodiaMap` additions are optional and backwards-compatible.
- Service Worker (`public/sw.js`, `tile cache dengler-map-tiles-v2`) handles batched tile pre-caching messages: `BEGIN_TILE_PRECACHE` (`areaId`), `PRECACHE_TILE_BATCH` (`areaId`, `batchId`, 400 URLs, concurrency 6, base progress → `TILE_PRECACHE_BATCH_RESULT` + throttled `TILE_PRECACHE_PROGRESS` every ~25 tiles/400 ms), `CANCEL_TILE_PRECACHE`, `DELETE_TILE_CACHE_URLS` (chunked client messages, parallel SW deletes), and `GET_TILE_CACHE_STATS`. The page orchestrator (`lib/offline-area-jobs.ts`) awaits each batch, persists `downloaded_tiles`/`download_cursor`/`download_state` per batch, detects `QuotaExceededError` to pause early, and resumes from the cursor after stop/reload. Tiles are fetched from one primary template per tile (`tiles[0]`, e.g. `mt0.google.com`); reads match `mt1`–`mt3` / `a`–`c` variants and overzoom cached parent tiles beyond the saved max zoom.
- Limits: up to **25,000 tiles per area across all selected zoom levels**, zoom 6–17, max 12 zoom levels (full span), ~18 KB/tile size estimate (≈ 439 MB at 25,000; real imagery can exceed 1 GB); styles include OpenStreetMap (`osm` — default, env-configurable via `VITE_MAP_TILE_URL`), OpenTopoMap (`opentopo`), and Google (`google_hybrid`, `google_satellite`, `google_terrain`, `google_dark`). Safeguards: `navigator.storage.estimate()` quota precheck, storage warning + explicit confirmation for large selections (> 10,000 tiles or > 200 MB), best-effort `navigator.storage.persist()`, pause/resume UI, batched tile deletion. Public OSM tile servers forbid bulk downloads and bulk pre-caching Google tiles may conflict with Google Maps Platform terms; production deployments must configure a provider licensed for offline packs (`map-styles.ts` / `VITE_MAP_TILE_URL`).

---

## 5. API Contract (Protocol Buffers / gRPC + HTTP Gateway)

Managed with `Buf` under `backend/proto/dengler/v1/`.  
`buf.gen.yaml` generates: Go protobuf + gRPC stubs, `gRPC-Gateway` HTTP handlers, and `OpenAPI v2` spec (`protoc-gen-openapiv2`) consumed by `openapi-typescript` in `web-admin`.

### 5.1 Canonical Proto Enums (All start with `*_UNSPECIFIED = 0`)
- `Province`: `KAMPOT`, `MONDULKIRI`, `SIEM_REAP`, `KOH_KONG`, `PREAH_SIHANOUK`, `KEP`, `RATANAKIRI`, `KAMPONG_SPEU`, `PHNOM_PENH`, `BATTAMBANG`, `OTHER`
- `CheckpointCategory`: `ATTRACTION`, `TRAILHEAD`, `REST_STOP`, `CAMPING`, `RANGER_STATION`, `EMERGENCY_MEDICAL`, `POLICE_TOURIST`, `WATER_SOURCE`, `FUEL_CHARGING`, `HAZARD`
- `SafetyLevel`: `SAFE`, `CAUTION`, `RESTRICTED` (shared by both `Checkpoint.safety.status` and `SafetyZone.level`)
- `ReviewState`: `ACTIVE`, `EXPIRED_PENDING_REVIEW`
- `AccessType`: `CAR`, `MOTORBIKE`, `FOUR_BY_FOUR`, `HIKE_ONLY`, `BOAT`
- `Facility`: `PARKING`, `RESTROOM`, `DRINKING_WATER`, `FOOD_STALL`, `CAMPING_ALLOWED`, `GUIDE_REQUIRED`
- `SignalStrength`: `NONE`, `WEAK`, `GOOD`
- `EmergencyContactType`: `RANGER`, `POLICE_TOURIST`, `MEDICAL`, `LOCAL_AUTHORITY`
- `SubmissionType`: `NEW_CHECKPOINT`, `UPDATE_CHECKPOINT`, `NEW_SAFETY_ZONE`
- `SubmissionStatus`: `PENDING`, `APPROVED`, `REJECTED`

### 5.2 RPC & HTTP Mapping

| Service | RPC Method | HTTP Mapping | Auth | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `MapService` | `GetMapBundle` | `GET /v1/map-bundle` | Public | Optional `?province=`. Returns published checkpoints + active/pending-review safety zones + `synced_at` + server-computed `is_stale` (>30d unverified). Supports `ETag` / `304 Not Modified`. |
| `CheckpointService` | `ListCheckpoints` | `GET /v1/checkpoints` | Public / Admin | Cursor pagination (`page_size` default 50, max 200; `page_token`). Filters: `province`, `category`, `safety_level`, `include_unpublished` (Admin only). |
| `CheckpointService` | `GetCheckpoint` | `GET /v1/checkpoints/{id}` | Public | Lookup by MongoDB ObjectId. |
| `CheckpointService` | `GetCheckpointBySlug` | `GET /v1/checkpoints:by-slug/{slug}` | Public | Unambiguous deep-link lookup. |
| `CheckpointService` | `CreateCheckpoint` | `POST /v1/checkpoints` | Admin | Defaults `is_published: false`. Server generates unique `slug` from `name.en` + `province`. |
| `CheckpointService` | `UpdateCheckpoint` | `PATCH /v1/checkpoints/{id}` | Admin | Uses `google.protobuf.FieldMask` (`update_mask`) so proto3 zero-values never overwrite fields. |
| `CheckpointService` | `VerifyCheckpoint` | `POST /v1/checkpoints/{id}:verify` | Approver / Admin | Optional `safety_level` + `summary` update; sets `last_verified_at = now` and `verified_by`. |
| `CheckpointService` | `DeleteCheckpoint` | `DELETE /v1/checkpoints/{id}` | Admin | Soft-delete (`deleted_at = now`). |
| `SafetyZoneService` | `ListSafetyZones` | `GET /v1/safety-zones` | Public / Admin | Filters: `province`, `level`, `include_inactive` (Admin only). |
| `SafetyZoneService` | `CreateSafetyZone` | `POST /v1/safety-zones` | Admin | Validates `10 <= radius_m <= 50000` and WGS 84 bounds. |
| `SafetyZoneService` | `UpdateSafetyZone` | `PATCH /v1/safety-zones/{id}` | Admin | Uses `google.protobuf.FieldMask` (`update_mask`). |
| `SafetyZoneService` | `VerifySafetyZone` | `POST /v1/safety-zones/{id}:verify` | Approver / Admin | Updates `last_verified_at`, optional `valid_until`, `level`, `reason`. |
| `SafetyZoneService` | `DeleteSafetyZone` | `DELETE /v1/safety-zones/{id}` | Admin | Soft-delete (`deleted_at = now`). |
| `SubmissionService` | `CreateSubmission` | `POST /v1/submissions` | Public | Rate-limited (5 / hour per IP). Creates `PENDING` request; never auto-published. |
| `SubmissionService` | `ListSubmissions` | `GET /v1/submissions` | Approver / Admin | Filter by `status`, `type`, `province`; cursor paginated. |
| `SubmissionService` | `GetSubmission` | `GET /v1/submissions/{id}` | Approver / Admin | Full submission detail for review. |
| `SubmissionService` | `ApproveSubmission` | `POST /v1/submissions/{id}:approve` | Approver / Admin | Optional field overrides + `review_note`. Atomically publishes checkpoint/zone (`verified_by = approver_id`) and marks `APPROVED`. |
| `SubmissionService` | `RejectSubmission` | `POST /v1/submissions/{id}:reject` | Approver / Admin | Requires `review_note`; marks `REJECTED` with no change to live map. |
| `AuthService` | `Login` | `POST /v1/auth/login` | Public | Email/password login for Admin/Approver. Rate-limited (5 attempts / 15 min per IP+email). Sets `HttpOnly; Secure; SameSite=Strict` cookie. |
| `AuthService` | `GoogleSignIn` | `POST /v1/auth/google` | Public | Verifies Google `id_token` via `google.golang.org/api/idtoken`, upserts `USER`, returns Bearer JWT (mobile) or sets cookie (web). |
| `AuthService` | `Logout` | `POST /v1/auth/logout` | Any Authenticated | Revokes session in MongoDB and clears cookie. |
| `AuthService` | `GetMe` | `GET /v1/auth/me` | Any Authenticated | Returns current user profile & role. |
| `BookmarkService` | `ListBookmarks` | `GET /v1/bookmarks` | User / Approver / Admin | Returns the signed-in user's bookmarked checkpoint IDs (cached locally on mobile for offline use). |
| `BookmarkService` | `AddBookmark` | `POST /v1/bookmarks/{checkpoint_id}` | User / Approver / Admin | Idempotently bookmarks a checkpoint. |
| `BookmarkService` | `RemoveBookmark` | `DELETE /v1/bookmarks/{checkpoint_id}` | User / Approver / Admin | Removes a bookmark. |
| `BookmarkService` | `SyncBookmarks` | `POST /v1/bookmarks:sync` | User / Approver / Admin | Merges local guest `checkpoint_ids` into the user's cloud account on first Google Sign-In. |
| `UserCheckpointService` | `ListMyCheckpoints` | `GET /v1/me/checkpoints` | User / Approver / Admin | Caller's active personal checkpoints; optional `updated_since`, cursor pagination (`page_size` default 100, max 500). |
| `UserCheckpointService` | `UpsertMyCheckpoint` | `PUT /v1/me/checkpoints/{client_id}` | User / Approver / Admin | Idempotent upsert keyed by `(user_id, client_id)`; last-write-wins on `updated_at`; returns canonical record. |
| `UserCheckpointService` | `DeleteMyCheckpoint` | `DELETE /v1/me/checkpoints/{client_id}` | User / Approver / Admin | Ownership-scoped soft delete (tombstone `deleted_at = now`); returns `deleted: bool`. |
| `UserCheckpointService` | `SyncMyCheckpoints` | `POST /v1/me/checkpoints:sync` | User / Approver / Admin | Applies `changed` + `deleted_client_ids`, returns canonical records (incl. tombstones), acknowledged deleted ids, and `synced_at`. Never exposes records to other accounts. |
| HTTP Handler | Multipart Upload | `POST /v1/media` | Admin | Max 5 MB; allowlist `image/jpeg`, `image/png`, `image/webp`; UUID filename; returns `{ url }`. |
| HTTP Handler | Public Media Upload | `POST /v1/media/public` | Public / User | Used by the Suggest/My Checkpoint submission flow to upload compressed photos before submitting for review. |
| HTTP Handler | Health / Ready | `GET /healthz`, `GET /readyz` | Public | `/healthz` returns `status` + `auth_verifier` (`firebase-emulator`, `firebase-admin`, `google`, `unconfigured`); `/readyz` pings MongoDB. |

### 5.3 Error Mapping & CORS
- Standard gRPC status codes mapped via `gRPC-Gateway`: `InvalidArgument → 400`, `Unauthenticated → 401`, `PermissionDenied → 403`, `NotFound → 404`, `AlreadyExists → 409`, `ResourceExhausted → 429`, `Internal → 500`. Validation errors include structured `google.rpc.BadRequest` field violations.
- CORS on `:8080`: allow configured `ADMIN_ORIGIN` (`http://localhost:5173` in dev) with `AllowCredentials: true`, methods `GET, POST, PUT, PATCH, DELETE, OPTIONS`, headers `Content-Type, Authorization`.

---

## 6. Monorepo & Module Layout

```text
dengler/
├── .agents/
│   └── skills/
│       ├── go-grpc-mongodb/        # Go gRPC + Buf + MongoDB + backend-go-skill conventions
│       ├── react-tanstack-admin/   # React + TanStack + MapLibre + A2UI catalog rules
│       ├── flutter-offline-map/    # Flutter + Riverpod + flutter_map + offline cache
│       └── a2ui-agui-ready/        # A2UI component catalog + AG-UI SSE contracts
├── docs/
│   └── DESIGN.md
├── docker-compose.yml              # MongoDB 7 + backend (dev)
├── backend/                        # Go 1.23+ (iamfourh2e/backend-go-skill)
│   ├── buf.yaml
│   ├── buf.gen.yaml                # Go proto, gRPC, gRPC-Gateway, OpenAPI v2
│   ├── proto/dengler/v1/
│   │   ├── common.proto            # LocalizedText, GeoPoint, enums
│   │   ├── checkpoint.proto
│   │   ├── safety_zone.proto
│   │   ├── map.proto               # GetMapBundle
│   │   └── auth.proto
│   ├── gen/                        # Generated Go + OpenAPI artifacts
│   ├── cmd/
│   │   ├── server/main.go          # Starts gRPC (:50051) + loopback HTTP Gateway (:8080)
│   │   └── seed/main.go            # Bootstraps initial ADMIN user + Cambodia sample data
│   └── internal/
│       ├── config/                 # Env config (MONGO_URI, JWT_SECRET, ADMIN_ORIGIN, MEDIA_DIR)
│       ├── db/                     # mongo-driver/v2 client + index bootstrap
│       ├── interceptor/            # Recovery, slog logging, JWT + session check
│       ├── checkpoint/             # handler.go, service.go, repository.go, model.go
│       ├── safetyzone/             # handler.go, service.go, repository.go, model.go
│       ├── submission/             # handler.go, service.go, repository.go, model.go (Approval Queue)
│       ├── mapbundle/              # handler.go, service.go (ETag + bundle assembly)
│       ├── media/                  # Multipart handler + MediaStorage interface (Local / R2)
│       └── auth/                   # argon2id, JWT, session repository, login rate limiter
├── web-admin/                      # React + Vite + TypeScript + TanStack
│   ├── src/
│   │   ├── routes/                 # TanStack Router (login, checkpoints, safety-zones, map)
│   │   ├── api/                    # openapi-typescript types + TanStack Query hooks
│   │   ├── components/             # MapPicker (MapLibre), DataTable (TanStack Table)
│   │   └── features/               # checkpoints/, safety-zones/, auth/
└── mobile/                         # Flutter app (iOS & Android)
    ├── lib/
    │   ├── core/                   # HTTP client (dio), JSON bundle cache, Haversine utils, i18n (en/km)
    │   ├── features/
    │   │   ├── map/                # flutter_map, circle safety zones, clustered markers
    │   │   ├── checkpoint_detail/  # Bottom sheet, safety banner, signal bars, one-tap call
    │   │   └── directory/          # Offline-first searchable List + Emergency Directory
    └── test/
```

---

## 7. Security, Safety & Operational Controls

| Risk | Mitigation |
| :--- | :--- |
| **Stale safety status / silent hazard expiry** | Every checkpoint shows server-computed `is_stale` (>30 days since `last_verified_at`) with an "Unverified — exercise caution" banner. Expired safety zones fail closed as `EXPIRED_PENDING_REVIEW` and stay visible on the map until an admin acts. |
| **gRPC-Gateway bypassing auth interceptors** | Gateway strictly uses loopback dialing (`127.0.0.1:50051`). Integration test asserts `401 Unauthorized` on every mutating HTTP route without a valid session cookie. |
| **Zero cell signal / failed map tiles in rural Cambodia** | Flutter caches the entire `GetMapBundle` JSON (checkpoints + safety zones + emergency numbers) locally with `synced_at` banner, and provides a dedicated **List & Emergency Directory** tab that works 100% offline even when map tiles cannot load. |
| **Unverified / malicious public submissions** | Public `POST /v1/submissions` is rate-limited (5/hr per IP), validated against Cambodia/WGS 84 bounds, and isolated in `submissions` (`status: PENDING`). Nothing reaches the live map until an `APPROVER` or `ADMIN` explicitly approves it (with atomic `PENDING` guard). |
| **Compromised admin/approver account** | Sessions stored in MongoDB (`sessions` collection) and checked on auth; `Logout` or setting `users.is_active = false` revokes access immediately. Login rate-limited to 5 attempts / 15 min. |
| **Malicious media uploads** | Strict MIME magic-byte sniffing (`http.DetectContentType`) for JPEG/PNG/WebP, 5 MB hard cap, UUID filenames, served with `X-Content-Type-Options: nosniff`. |

---

## 8. Phased MVP Implementation Roadmap (4 Weeks)

### Phase 1: Go Backend & Seed Data (Weeks 1–1.5)
- **Deliverables:** `docker-compose.yml` (MongoDB 7), `Buf` proto contracts + OpenAPI generation, Go gRPC server + loopback `gRPC-Gateway`, MongoDB compound `2dsphere` indexes, `auth` (`ADMIN` + `APPROVER`), `checkpoint`, `safetyzone`, `submission` (Approval Queue), `mapbundle`, `media` modules, and `cmd/seed` with initial admin/approver + 15–20 real Cambodia checkpoints (Kampot, Mondulkiri, Siem Reap, Koh Rong, Cardamom) and 4–5 safety zones.
- **Exit Criteria:** `go test ./...` passes including integration tests verifying `401` on all mutating HTTP endpoints, `FieldMask` partial updates, fail-closed `EXPIRED_PENDING_REVIEW` derivation, and `ETag` `304` on `GET /v1/map-bundle`.

### Phase 2: React + TanStack Web Admin (Weeks 1.5–2.5)
- **Deliverables:** Vite + React + TS + TanStack Router/Query/Table app consuming generated OpenAPI types; Cookie login/logout; Checkpoints CRUD (table + MapLibre pin picker + bilingual EN/KM form + photo upload + Verify button); Safety Zones CRUD (MapLibre center+radius picker + validity/verify controls).
- **Exit Criteria:** Admin can log in, create/publish/verify a checkpoint with photo, create/verify a safety zone, and immediately see it reflected in `GET /v1/map-bundle`.

### Phase 3: Flutter Mobile App (Weeks 2.5–3.5)
- **Deliverables:** Flutter app with Riverpod, `flutter_map`, bilingual `en`/`km` toggle, `GetMapBundle` fetch + local JSON cache, interactive map (clustered pins + color-coded safety circles), filter bar (province/category/safety), Checkpoint Detail sheet (safety freshness, signal bars, facilities, one-tap emergency dial), and offline-first List & Emergency Directory view.
- **Exit Criteria:** App loads map & safety zones from local backend, switches EN/KM, dials emergency contacts, and retains full checkpoint/safety/emergency data in airplane mode.

### Phase 4: Polish & Deployment Prep (Week 4)
- **Deliverables:** Reverse proxy config (Caddy/Cloudflare TLS + caching headers), production `MediaStorage` (Cloudflare R2) adapter, end-to-end smoke tests, and deployment runbook.

---

## 9. Future Readiness: A2UI & AG-UI (v2 AI Safety Assistant)

Without adding LLM complexity to v1, all three layers are structured to adopt **AG-UI** (Agent-User Interaction SSE event protocol) and **A2UI** (Google's declarative generative UI protocol) cleanly in v2:
- **Go Backend:** Domain services (`checkpoint`, `safetyzone`, `mapbundle`) remain transport-agnostic so a future `internal/agent/` SSE handler (`POST /v1/agent/run`) can wrap them directly as deterministic agent tools and stream AG-UI events + A2UI surface payloads (`createSurface`, `updateComponents`, `updateDataModel`).
- **React (`web-admin/src/components/catalog/`) & Flutter (`mobile/lib/core/catalog/`):** Core domain cards (`CheckpointCard`, `SafetyZoneAlert`, `SignalCoverageBadge`, `EmergencyContactsCard`, `VerificationPromptCard`) are built as pure, JSON-props-driven components with typed `onAction` callbacks—ready to register directly into `@a2ui/react` and `a2ui_flutter` component catalogs.
- **Safety Guardrail:** Future agent responses must bind all safety cards strictly to verified MongoDB tool results—never hallucinating or overriding `RESTRICTED` or `EXPIRED_PENDING_REVIEW` zones. See [.agents/skills/a2ui-agui-ready/SKILL.md](../.agents/skills/a2ui-agui-ready/SKILL.md) and [catalog-contracts.md](../.agents/skills/a2ui-agui-ready/references/catalog-contracts.md).
