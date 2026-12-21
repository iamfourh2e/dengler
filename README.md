# Dengler — Cambodia Tourism & Outdoor Safety Checkpoint Map

Interactive tourism checkpoint & outdoor safety map for Cambodia, built with:
- **Backend (`backend/`):** Go gRPC + Loopback `gRPC-Gateway` + Buf/Protobuf + MongoDB 7 (`2dsphere` geospatial indexes), Firebase Admin SDK (Google Sign-In), fail-closed safety zones (`EXPIRED_PENDING_REVIEW`), Maker-Checker Submission Approval Queue, and `ETag`/`304` offline map bundle delivery.
- **Web Explorer & Admin (`web-admin/`):** React + Vite + TypeScript + shadcn/ui + TanStack (Router, Query, Table) + MapLibre GL (GPU WebGL clustering + Street/Satellite toggle), bilingual `EN / ខ្មែរ` UI, cloud-synced bookmarks, 1-tap crowd verification, offline-first **My Checkpoints** (personal checkpoints with optional account sync), explicit **offline map area downloads**, and A2UI/AG-UI catalog-ready components.
- **Workspace Skills (`.agents/skills/`):** `go-grpc-mongodb`, `react-tanstack-admin`, `flutter-offline-map`, and `a2ui-agui-ready`.

---

## First-Time Setup

### 1. Prerequisites
Install these tools on your machine:
- **Docker Desktop** (for MongoDB 7)
- **Go 1.24+** (`brew install go`)
- **Node.js 20+** & **npm** (`brew install node` or `nvm`)
- **Air** for Go live-reload:
  ```bash
  go install github.com/air-verse/air@latest
  ```
- *(Optional — only needed when editing `.proto` files)* **Buf CLI**: `brew install bufbuild/buf/buf`

---

### 2. Configure Environment Files
```bash
cp .env.example .env
```

#### Optional: Enable Firebase Google Sign-In
*(Required for 1-tap Google Sign-In, cloud-synced bookmarks, and "Confirm Accurate" voting. Admin email/password login works without this.)*

1. In **Firebase Console → Authentication → Sign-in method**, click **Get Started**, enable **Google**, and ensure `localhost` is listed under **Settings → Authorized domains**.
2. In **Firebase Console → Project Settings → Service Accounts**, click **Generate new private key** and save the JSON file to:
   ```text
   backend/secrets/firebase-admin.json
   ```
3. Create `web-admin/.env.local` with your Firebase Web App config:
   ```env
   VITE_API_BASE_URL=http://localhost:8080
   VITE_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png

   VITE_FIREBASE_API_KEY=<your-api-key>
   VITE_FIREBASE_AUTH_DOMAIN=<your-project>.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=<your-project-id>
   VITE_FIREBASE_STORAGE_BUCKET=<your-project>.firebasestorage.app
   VITE_FIREBASE_MESSAGING_SENDER_ID=<your-sender-id>
   VITE_FIREBASE_APP_ID=<your-app-id>
   ```
   *(Both `backend/secrets/firebase-admin.json` and `web-admin/.env.local` are gitignored.)*

---

### 3. Install Dependencies
```bash
# Install Go modules
cd backend && go mod download && cd ..

# Install Web Admin dependencies
cd web-admin && npm install && cd ..
```

---

### 4. Start MongoDB & Seed Sample Cambodia Data
Make sure Docker Desktop is running, then run:
```bash
make mongo
make seed
```
This creates MongoDB `2dsphere` indexes and seeds:
- **12 Cambodia checkpoints** (Kampot, Mondulkiri, Siem Reap, Koh Kong / Cardamom, Koh Rong, Kep, Ratanakiri, Kampong Speu)
- **4 safety zones** (including an expired fail-closed monsoon flood zone)
- **2 pending community submissions** ready to test in the Approval Queue
- **Default Admin & Approver accounts** (override via `.env`):
  - **Admin (`ADMIN`):** `admin@dengler.app` / `Admin123!ChangeMe`
  - **Approver (`APPROVER`):** `ranger@dengler.app` / `Ranger123!ChangeMe`

---

### 5. Run Server & Web UI (One Command)
```bash
make
```
This starts **both** the Go backend (`air` live-reload on `:8080` HTTP / `:50051` gRPC) and the React Web UI (`Vite` on `:5173`) with color-prefixed `[server]` and `[web]` logs. Press `Ctrl+C` to stop both.

#### Windows (PowerShell / CMD)
```powershell
.\dev.cmd        # or: .\dev.ps1
```
Starts MongoDB (native `mongod` on `127.0.0.1:27017` if not already running), starts the Firebase Auth Emulator (`:9099`, UI at http://127.0.0.1:4000), runs the idempotent seed, and starts the Go backend (`air`, loading root `.env`) + React Web UI (`Vite`) with color-prefixed `[mongo]`, `[firebase]`, `[seed]`, `[server]`, and `[web]` logs. Backend and web are wired to the emulator automatically via `FIREBASE_AUTH_EMULATOR_HOST` / `VITE_FIREBASE_AUTH_EMULATOR_HOST`. Press `Ctrl+C` to stop everything it started, or `Ctrl+D` to stop all Dengler dev services including reused backend/web/emulator listeners; already-running services are reused. When Firebase is enabled, reused Dengler backend/web processes that are not wired to the emulator are detected (via `/healthz` `auth_verifier` and the Vite env) and restarted automatically. Optional flags: `-NoSeed`, `-NoMongo`, `-NoFirebase`, `-NoServer`, `-NoWeb`; use `-Restart` to force-stop the whole dev stack (including MongoDB-independent backend/web/emulator processes) and start fresh.

- **Public Explorer Map:** http://localhost:5173
- **Admin / Reviewer Portal:** http://localhost:5173/admin/approvals
- **API Health Check:** http://localhost:8080/healthz

---

## Common Commands

| Command | Description |
| :--- | :--- |
| `make` or `make dev` | Run Go backend (`air`) + Web UI (`Vite`) together with prefixed logs (macOS/Linux) |
| `.\dev.cmd` or `.\dev.ps1` | One-command Windows dev runner: MongoDB + Firebase Auth Emulator + seed + Go backend (`air`) + Web UI (`Vite`) with prefixed logs |
| `make server` | Run Go backend only with `air` live-reload |
| `make web` | Run React + Vite web app only |
| `make mongo` | Start MongoDB 7 container via Docker Compose |
| `make seed` | Seed Admin/Approver accounts and Cambodia sample data |
| `make proto` | Lint & regenerate Protobuf, gRPC, gRPC-Gateway, and OpenAPI specs |
| `make test` | Run `go vet`, `go test -race ./...`, `tsc --noEmit`, and `vite build` |

---

## Offline Maps, Personal Checkpoints & Tile Provider Terms

- **My Checkpoints (offline-first):** Guests and signed-in users can create, edit, and delete private personal checkpoints on the device from the Explorer map. They are stored in IndexedDB (`user_checkpoints`, with a capped `localStorage` metadata fallback), work fully offline, render as distinct violet pins with a halo, and participate in list/map search, filters (`My checkpoints only`), nearest sorting, detail sheet, and offline compass navigation. Personal checkpoints are always treated as `TRUST_LEVEL_COMMUNITY_REPORTED`, never override official safety zones, and are capped at 500 per owner with up to 3 compressed photos per checkpoint (1.5 MB each, 4 MB total).
- **Account sync & public submission:** When signed in (including guest accounts), device-local checkpoints are claimed to the user and synced via `GET/POST/PUT/DELETE /v1/me/checkpoints*` to the private per-account `user_checkpoints` collection (soft-delete tombstones retained for 30 days). Personal checkpoints never appear in `/v1/map-bundle`, `/v1/checkpoints`, or public search. **Submit for public review** opens the existing Suggest dialog prefilled and creates a normal `PENDING` submission in the Approval Queue; nothing becomes public until approved.
- **Offline map areas:** Use **Save offline map** in the Explorer map toolbar (or **Save map around this checkpoint** in a personal checkpoint's detail sheet to pre-cache a 250 m radius) to store the active style's tiles for the current viewport/zoom range in the Service Worker tile cache (`dengler-map-tiles-v2`). The **Area name** is auto-filled from the current map view (local province fallback, refined online with a debounced locality-level reverse geocode), stays editable, and can be refreshed from an embedded flat map picker where panning/zooming selects the area and tapping moves the center. Limits: up to **25,000 tiles per area across all selected zoom levels**, zoom 6–17, up to 12 zoom levels (full range; the tile cap is the hard guard), 6 concurrent fetches, ~18 KB/tile estimate (25,000 tiles ≈ 439 MB estimated; satellite/imagery packs can exceed 1 GB). Large downloads use a batched, resumable Service Worker pipeline (400-tile batches, throttled progress, persisted cursor/state in IndexedDB `offline_areas`), storage quota precheck + explicit confirmation above 10,000 tiles / 200 MB, early pause on `QuotaExceededError`, and batched cache deletion. Saved areas show paused/partial progress and can be resumed, re-centered, updated, or deleted (freeing tile cache entries not shared by other saved areas).
- **Tile providers:** Default styles in `web-admin/src/lib/map-styles.ts` include OpenStreetMap (`osm` — default), Google (`google_hybrid`, `google_satellite`, `google_terrain`, `google_dark`), and OpenTopoMap (`opentopo`). Offline downloads pre-cache one primary URL template per tile (`tiles[0]`, e.g. `https://mt0.google.com/vt/...`); the Service Worker matches the `mt1`–`mt3` / `a`–`c` subdomain variants on read and overzooms cached parent tiles beyond the saved max zoom.
- **`VITE_MAP_TILE_URL` override:** Setting `VITE_MAP_TILE_URL` (for example in `web-admin/.env.local`) replaces the template used by the default `osm` / "Street Map" style for both live rendering and offline area downloads. To switch the Google styles to a different provider (e.g. MapTiler), update their `tiles` templates in `web-admin/src/lib/map-styles.ts` (keeping `{z}`, `{x}`, `{y}` placeholders) and select that style before downloading an area.
- **Google Maps Platform & OSM terms:** Public OpenStreetMap tile servers forbid bulk downloading, and bulk downloading or pre-caching Google map tiles for offline use may conflict with the Google Maps Platform Terms of Service — a 25,000-tile pack greatly amplifies these rate-limit/licensing concerns. OpenStreetMap (`osm`) is the app's default runtime provider; the Google styles remain available for live rendering. Before enabling production offline map downloads, configure a tile provider whose license permits offline packs (such as MapTiler or self-hosted tiles) via `VITE_MAP_TILE_URL` / `map-styles.ts`.

---

## Documentation
- Architecture & EGM-Reviewed Design Plan: [docs/DESIGN.md](./docs/DESIGN.md)
- A2UI & AG-UI Component Catalog Blueprint: [.agents/skills/a2ui-agui-ready/references/catalog-contracts.md](./.agents/skills/a2ui-agui-ready/references/catalog-contracts.md)
