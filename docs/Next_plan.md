# Dengler — Next Plan: Offline-First User Checkpoints + Offline Map

> **Status:** Implemented (Phases 1–4 complete: offline-first My Checkpoints, offline map area downloads, account sync + public submission flow, backend `user_checkpoint` service, docs & verification). Written from a full read of the codebase.
> **Source of requirement:** "User checkpoint can be used offline for checkpoints and can be used with the offline map."
> **Assumption:** "User checkpoint" = a personal checkpoint created by the user (guest or signed-in), saved on the device first, visible on the map/list offline, and optionally synced to their account and/or submitted to the public map for approval.

---

## 1. Current Codebase Findings

### What exists today
- **The app is `web-admin/`** — a React 19 + Vite + TypeScript PWA (TanStack Router/Query/Table, shadcn/ui, MapLibre GL, bilingual `EN / ខ្មែរ`). There is **no `mobile/` Flutter app** in this repo, so all work happens in `web-admin/` + `backend/`.
- **Official map data:** `GET /v1/map-bundle` (Go gRPC service `internal/mapbundle`, `proto/dengler/v1/map.proto`) returns published checkpoints + active/pending-review safety zones, with `ETag` / `304` support.
- **Offline bundle cache (already works):**
  - `web-admin/src/lib/offline-map-store.ts` stores `MapBundle` in IndexedDB `dengler_offline_v1` (version 1), object store `map_bundles`, keyed by `ALL` or province, with a `localStorage` fallback and in-memory synchronous read (`getCachedMapBundleSync`). It also stores bookmark dirty flags.
  - `web-admin/src/api/client.ts` → `api.getMapBundle()` uses `If-None-Match`, handles `304`, falls back to cached bundle when `navigator.onLine === false` or fetch fails, and only falls back to `DEMO_MAP_BUNDLE` if nothing is cached.
  - `web-admin/src/api/queries.ts` → `useMapBundle()` seeds React Query with the cached bundle and polls while offline/demo.
- **PWA Service Worker:** `web-admin/public/sw.js`
  - Caches app shell (`dengler-shell-v3`), glyphs (`dengler-glyphs-v1`), media (`dengler-media-v1`), and **opportunistically** caches map tiles (`dengler-map-tiles-v2`) on first view, with subdomain-variant matching and parent-tile overzoom (`overzoomCachedTile`).
  - Supports `PRECACHE_URLS` message (shell assets only). There is **no explicit "Download this map area for offline"** feature.
  - `web-admin/src/main.tsx` registers the SW and sends `PRECACHE_URLS`.
- **Map rendering:** `web-admin/src/components/CambodiaMap.tsx`
  - Props: `checkpoints: Checkpoint[]`, `safetyZones: SafetyZone[]`, plus pick/preview/navigation/route props.
  - Builds a `checkpoints` GeoJSON source from `checkpoints` and renders WebGL symbol layers `checkpoints-far` / `checkpoints-near` (category pin icons registered by `registerCategoryMapIcons` in `lib/category-icons.ts`). Clicking a feature resolves the checkpoint by `id` and calls `onSelectCheckpoint`.
  - Has an `offline-base-bg` background layer that shows while tiles are missing, and bases tiles on `lib/map-styles.ts` (`MAP_STYLES`: OSM, Google satellite/hybrid/terrain/dark, OpenTopo).
- **Explorer UI:** `web-admin/src/features/explorer/ExplorerPage.tsx` (~5.6k lines)
  - `filteredCheckpoints` / `visibleCheckpoints` are computed **only** from `bundle.checkpoints`; map search (`mapSearchResults`), nearest sort, detail sheet, offline compass navigation and "Save" filter all consume that list.
  - Existing "Suggest Spot / Hazard" dialog creates a `PENDING` submission via `POST /v1/submissions` (requires account + network + approver review; never appears live immediately).
  - Bookmarks: local (`localStorage` key `dengler_guest_bookmarks_v1`) + cloud sync via `/v1/bookmarks`.
- **Backend:** Go gRPC + loopback gRPC-Gateway + MongoDB, Buf protos under `backend/proto/dengler/v1/`.
  - Auth (`internal/auth`): cookie session, roles `USER`, `APPROVER`, `ADMIN`; guest sign-in via `/v1/auth/guest` using a device id; Google/email login.
  - Checkpoints are admin-managed; public suggestions go through `submissions` (Maker-Checker).
  - Index bootstrap in `internal/db/indexes.go`; gateway + services wired in `internal/server/server.go`.
- **`docs/Next_plan.md` is currently empty (0 bytes)** — this document is the proposed content for it.

### Gaps (what the requirement needs)
1. No user-owned checkpoint model, storage, UI or API — users cannot create their own checkpoints.
2. Nothing user-created is cached offline or merged into the map/list/detail sheet when offline.
3. The offline map only has tiles the user happened to view; there is no deliberate area download. User checkpoints should still render with whatever offline map tiles exist, and with an explicit offline area pack.
4. Offline creation cannot call backend endpoints (`/v1/submissions`, photo upload); we need a local-first layer with later sync.

---

## 2. Product Behavior (Target UX)

### 2.1 "My Checkpoints" — local-first user checkpoints
- New action **"Add My Checkpoint"** (map toolbar button + sidebar action + "Add here" from the map's current center / long-press).
- Simple bilingual form (reuses the same look as the existing Suggest dialog):
  - Name (EN required, KM optional), Category, Province (auto-inferred from point, editable), Safety level (`SAFE`/`CAUTION`/`RESTRICTED`, default `CAUTION`), Safety summary, Notes, Access types, Facilities, Signal coverage, optional Emergency contact, optional photo(s).
  - Location: click/drag pin on a picker map, "Use my GPS", or lat/lng inputs (validated inside Cambodia, reusing `isPointInCambodia`).
- **Saves immediately without network** to IndexedDB. Works for guests and signed-in users; no login required to create local checkpoints.
- Saved checkpoint appears **immediately** on:
  - Map (distinct "My checkpoint" pin style + halo/ring so it is distinguishable from official pins),
  - List + map search results + nearest sort,
  - Filters via a new **"My checkpoints"** chip/count,
  - Detail sheet with **Edit**, **Delete**, optional **Submit for public review** (wired to the existing submission dialog).
- Works fully when offline / in airplane mode / when backend is down / when the app is in offline-cache or demo fallback.
- User checkpoints are treated as **community-reported, unverified personal notes**:
  - Never shown to other users unless submitted and approved through the existing Approval Queue.
  - Never override/alter official safety zones. Official hazard banners still take precedence.
  - Detail shows a clear "Personal checkpoint — not officially verified" badge.

### 2.2 Offline map integration
- The map already renders from cached tiles + cached bundle. With this plan:
  - Personal checkpoints are merged into the map/list regardless of whether the bundle came from network, IndexedDB cache, or demo fallback.
  - Offline banner adds a count: e.g. "Offline mode · 2 my checkpoints saved on this device".
- **Explicit offline map download ("Save offline map area")** (new):
  - Button in the map toolbar / offline sheet: chooses the **current map viewport** (or current province), the active map style, and a zoom range (default e.g. z 7–15, optional "high detail" up to 16–17).
  - Shows estimated tile count and approximate size (e.g. ≈ 18 KB/tile), asks for confirmation above 10,000 tiles / 200 MB, enforces a cap of 25,000 tiles per area across all selected zoom levels, lets the user start/stop/resume, shows live progress, and auto-fills the editable area name from the current view or embedded map picker.
  - Tiles are stored in the existing SW tile cache and the area metadata in IndexedDB; saved areas are listed with label/size/date and can be re-downloaded or deleted.
  - Works offline: map tiles come from the SW cache; user checkpoints (and official bundle data) render on top. Outside saved areas the existing `offline-base-bg` shows (no crash, no error spam).
  - **Tile provider decision (confirmed):** the offline downloader supports the **Google tile styles** (`google_terrain`, `google_hybrid`, `google_satellite`, `google_dark`) plus OpenStreetMap (`osm` — current default) and OpenTopoMap (`opentopo`) using the existing templates in `lib/map-styles.ts` (`mt0.google.com/vt?...`). Keep the download URL template env-configurable (`VITE_MAP_TILE_URL` / style override) so it can be swapped to MapTiler in production. Pre-cache one primary host (`mt0`); the SW already matches `mt1–mt3` variants via `matchTileWithSubdomains`. (Note: bulk tile caching may conflict with Google Maps Platform terms — document this in README and make the provider swappable.)

### 2.3 Sync & public sharing (account, optional in first local MVP)
- **Device-local by default** (owner key `device:<deviceId>`).
- When signed in (including guest account or Google/email user), local device checkpoints are claimed to `user:<userId>` and synced to the account so they follow the user across devices. Profile shows "Sync my checkpoints".
- Offline edits/deletes create a local pending queue; on reconnect they sync automatically (and via manual "Sync now").
- "Submit for public review" opens the existing Suggest dialog prefilled; creates a `PENDING` submission via `POST /v1/submissions`; nothing goes public without approval. After approval, user can remove their personal copy or keep it.

---

## 3. Data Model

### 3.1 Client-side `UserCheckpoint` (new)
Add to `web-admin/src/api/types.ts` (client-only types; no change to public API proto for this):

```ts
export type UserCheckpointSyncState =
  | "local"            // never synced / guest local
  | "pending_upsert"   // create or edit waiting to push
  | "pending_delete"   // tombstone waiting to push
  | "synced"

export interface UserCheckpointPhoto {
  id: string
  data_url?: string    // local compressed data URL (authoritative offline)
  url?: string         // server URL after upload/sync
}

export interface UserCheckpoint {
  id: string                    // client UUID, e.g. "uc_<uuid>"
  server_id?: string            // Mongo _id / synced server id
  client_id: string             // stable idempotency key for sync (= id)
  owner_key: string             // "device:<deviceId>" | "user:<userId>"
  name: LocalizedText
  notes?: LocalizedText
  province: Province
  category: CheckpointCategory
  location: GeoPoint
  safety_level: SafetyLevel     // default CAUTION
  safety_summary?: LocalizedText
  access_types?: AccessType[]
  facilities?: Facility[]
  signal_coverage?: SignalCoverage
  emergency_contacts?: EmergencyContact[]
  photos?: UserCheckpointPhoto[]
  created_at: string
  updated_at: string
  sync_state: UserCheckpointSyncState
  deleted_at?: string | null
  submitted_submission_id?: string
}
```

Extend `Checkpoint` with optional client-side flags (do not emit them to backend):

```ts
is_user_checkpoint?: boolean
user_sync_state?: UserCheckpointSyncState
```

### 3.2 Client storage (IndexedDB upgrade)
`web-admin/src/lib/offline-map-store.ts` → bump DB version to **2** and add stores (keep existing `map_bundles` intact, create missing stores on upgrade):

- `user_checkpoints` (keyPath `id`, index `owner_key`, index `updated_at`) — full records incl. photos.
- `offline_areas` (keyPath `id`) — saved offline map areas (Phase 2).
- `localStorage` fallback keys:
  - `dengler_user_checkpoints_v1` — JSON array of metadata (no photo blobs; capped ~ 200 records) so initial render is synchronous (`getCachedUserCheckpointsSync`).
  - Full data (incl. photos) stays in IndexedDB.
- Add `getCachedUserCheckpointsSync(ownerKey)`, `loadUserCheckpoints()`, `saveUserCheckpoint(uc)`, `deleteUserCheckpointLocal(id)`, `markUserCheckpointPending(...)`.

### 3.3 Adapter to existing `Checkpoint` UI model
Add `toMapCheckpoint(uc: UserCheckpoint): Checkpoint` in a new `web-admin/src/lib/user-checkpoints.ts`:

```ts
{
  id: `user:${uc.id}`,
  slug: uc.client_id,
  name: uc.name, notes: uc.notes, province: uc.province,
  category: uc.category, location: uc.location,
  safety: {
    status: uc.safety_level,
    summary: uc.safety_summary,
    last_verified_at: uc.created_at,
    trust_level: "TRUST_LEVEL_COMMUNITY_REPORTED",
    confirm_count: 0,
    is_stale: false,
  },
  access_types: uc.access_types, facilities: uc.facilities,
  signal_coverage: uc.signal_coverage,
  emergency_contacts: uc.emergency_contacts,
  photos: uc.photos?.map(p => ({ url: p.url ?? p.data_url ?? "" })) ?? [],
  is_published: false,
  is_user_checkpoint: true,
  user_sync_state: uc.sync_state,
  created_at: uc.created_at, updated_at: uc.updated_at,
}
```

Using the `user:` id prefix guarantees no collision with MongoDB ObjectIds and lets every existing consumer (list, map, search, detail sheet, offline compass route) work unchanged.

### 3.4 Backend (Phase 3)
New `backend/proto/dengler/v1/user_checkpoint.proto` + `backend/internal/usercheckpoint/`; MongoDB collection `user_checkpoints`:

```json
{
  "_id": "uuid",
  "user_id": "users._id",
  "client_id": "uc_<uuid>",
  "name": { "en": "...", "km": "..." },
  "notes": { "en": "...", "km": "..." },
  "province": "PROVINCE_KAMPOT",
  "category": "CHECKPOINT_CATEGORY_ATTRACTION",
  "location": { "type": "Point", "coordinates": [104.05, 10.65] },
  "safety_level": "CAUTION",
  "safety_summary": { "en": "...", "km": "..." },
  "access_types": [],
  "facilities": [],
  "signal_coverage": { "smart": "GOOD", "cellcard": "WEAK", "metfone": "GOOD" },
  "emergency_contacts": [],
  "photos": [{ "url": "/media/public/....jpg" }],
  "created_at": "...",
  "updated_at": "...",
  "deleted_at": null
}
```

Indexes (add to `internal/db/indexes.go`):
- unique `{ user_id: 1, client_id: 1 }` — idempotent upsert.
- `{ user_id: 1, deleted_at: 1, location: "2dsphere" }` — map/list queries.
- `{ user_id: 1, updated_at: 1, _id: 1 }` — incremental sync.

RPCs (all require authenticated role `USER` / `APPROVER` / `ADMIN`; owner is always taken from session, never request body):
- `ListMyCheckpoints({ updated_since?, page_size?, page_token? })` → `GET /v1/me/checkpoints`
- `UpsertMyCheckpoint({ client_id, ...fields })` → `PUT /v1/me/checkpoints/{client_id}`
- `DeleteMyCheckpoint({ client_id })` → `DELETE /v1/me/checkpoints/{client_id}` (soft delete `deleted_at = now`)
- `SyncMyCheckpoints({ changed: [UserCheckpoint], deleted_client_ids: [string] })` → `POST /v1/me/checkpoints:sync` returns canonical records + deleted client ids + `synced_at`

Privacy rule: `user_checkpoints` are **never** returned by `/v1/map-bundle`, `/v1/checkpoints`, or public search. Public sharing only happens through the existing `submissions` approval flow.

---

## 4. Frontend Implementation Plan

### 4.1 New modules
- `web-admin/src/lib/user-checkpoints.ts`
  - Pure helpers: `newUserCheckpoint(...)`, `toMapCheckpoint`, `mergeUserCheckpoints(official, user, opts)` (filter by owner + hide `deleted_at` + apply `myOnly`/saved filters), `validateUserCheckpointInput` (name required, Cambodia bounds, lengths).
  - Storage helpers wrapping IDB/localStorage (could live in `offline-map-store.ts` or separate `user-checkpoint-store.ts`).
- `web-admin/src/lib/user-checkpoint-sync.ts` (Phase 3)
  - `syncUserCheckpoints({ me, isOnline })`: push `pending_upsert`/`pending_delete`, pull changes, last-write-wins by `updated_at`, update `sync_state`, claim device records on sign-in, trigger on app load / `online` event / after mutation.
- `web-admin/src/hooks/useUserCheckpoints.ts` (or in `api/queries.ts`)
  - Loads cached records synchronously for first render, then hydrates from IDB; exposes `{ userCheckpoints, mapCheckpoints, upsert, remove, syncNow, syncing, pendingCount }` with React Query or a small context provider so Explorer and Admin share state.
- `web-admin/src/features/explorer/MyCheckpointDialog.tsx`
  - Add/Edit form + `CambodiaMap` picker (reuse `selectedPoint`, `previewRadiusM`, `onPickLocation` pattern from the Suggest dialog) + GPS button + delete confirm. Works with zero network.
- `web-admin/src/features/explorer/OfflineMapDialog.tsx` (Phase 2)
  - Save-area UI + progress + saved areas list (see §5).
- Optional A2UI-ready card: `web-admin/src/components/catalog/UserCheckpointCard.tsx` — pure props-driven, matches `catalog-contracts.md` rules.

### 4.2 Explorer integration (`ExplorerPage.tsx`)
1. `const { userCheckpoints, mapCheckpoints } = useUserCheckpoints()` near `useMapBundle()`.
2. Replace `bundle?.checkpoints` source in:
   - `filteredCheckpoints` → base `[...(bundle?.checkpoints ?? []), ...mapCheckpoints]`; apply `myOnly` filter if active.
   - `mapSearchResults` → same merged list.
   - `activeCheckpoint` lookup → merged list.
   - `filteredZones` unchanged.
3. New state: `myOnly` filter chip (similar to `savedOnly`) and count badge; add "My checkpoints (N)" entry in sidebar; persist "myOnly" if desired.
4. Bookmarks: allow toggling bookmark for `user:` ids **locally only** (skip cloud `api.addBookmark` / `removeBookmark` when `id.startsWith("user:")`) or hide the bookmark button for personal checkpoints. (Recommend: hide bookmark button on personal checkpoints; they are already personal.)
5. Detail sheet action bar for `cp.is_user_checkpoint`:
   - Edit → open `MyCheckpointDialog` prefilled
   - Delete → remove locally (tombstone if synced)
   - Submit for public review → open existing `Suggest` dialog prefilled with this checkpoint's values (requires account + online; button disabled/explained offline)
   - Show "Personal checkpoint · not officially verified" badge and sync state pill (`Saved on device`, `Waiting to sync`, `Synced`).
6. Offline banner: include count of local personal checkpoints; "offline mode" pill unchanged otherwise.
7. After create/edit/delete: also invalidate any derived query keys if using React Query.

### 4.3 Map integration (`CambodiaMap.tsx`)
- Extend `buildCheckpointsGeoJSON` properties with `user: Boolean(cp.is_user_checkpoint)`, and `color` for user pins (consider a fixed accent color or keep category color).
- Add distinct layers:
  - `user-checkpoints-halo` — circle layer filtered `["==", ["get", "user"], true]` (semi-transparent ring/glow so personal pins are obvious) below symbols.
  - `user-checkpoints-far` / `user-checkpoints-near` — symbol layers using the same category icon with a visual marker; OR register a dedicated `user-checkpoint-pin` image via `category-icons.ts` and use it as `icon-image` when `user` is true (`["case", ["get","user"], "user-checkpoint-pin", ["get","pinId"]]`). Recommended: dedicated pin image (star/flag badge) + halo.
  - Click + hover handlers added to new layers; they use the same `checkpointByIdRef` map built from the merged `checkpoints` prop, so selection works without extra changes.
  - Ensure `setSelectedCheckpointLayerFilter` also filters the new symbol layers when a checkpoint is selected (so the big selected marker doesn't duplicate the base pin).
- No prop API break: just pass merged `checkpoints` (already passed as `filteredCheckpoints`).
- Map existing pick behavior (`onPickLocation`) can be reused for the My Checkpoint dialog; for "Add at map center" just use `mainMapViewRef.current`.

### 4.4 i18n (`web-admin/src/lib/i18n.ts`)
Add EN + KM keys (follow existing flat-key style) for: My Checkpoints, Add My Checkpoint, Edit, Delete, Save on device, Saved offline, Waiting to sync, Synced, Personal checkpoint — not officially verified, My checkpoints only, Save offline map area, Download area, Downloading tiles, Stop, Saved areas, Delete area, tile count/size estimate, offline map terms hint, etc.

### 4.5 Safety & edge rules
- Personal checkpoints are always unverified (`TRUST_LEVEL_COMMUNITY_REPORTED`); never change `safety_zones` or official checkpoint status.
- `findContainingSafetyZones` and hazard banners use official zones only — a personal checkpoint inside a restricted zone still shows the official hazard warning.
- All coordinates validated with `isPointInCambodia` before saving (same as Suggest dialog).
- Quota: cap personal checkpoints per owner (e.g. 500), photo count (e.g. 3) and compressed photo size (e.g. ≤ 1.5 MB each / ~4 MB total) so IndexedDB/localStorage fallback never breaks. Catch `QuotaExceededError` and show a friendly message.
- If IndexedDB is unavailable (private mode edge), still work in memory + localStorage metadata.
- Owner scoping: show `device:<deviceId>` + current `user:<me.id>` checkpoints; hide other users' cached records after logout (but keep them in IndexedDB for when that user logs back in).
- Demo mode / offline fallback: user checkpoints still merge with `DEMO_MAP_BUNDLE` or cached bundle; no backend dependency.

---

## 5. Offline Map Area Download (Phase 2 detail)

### 5.1 Client-side tile math (`web-admin/src/lib/offline-areas.ts`)
- Pure utilities: `lngLatToTile(lng, lat, z)` → `{ x, y }`, `tilesForBounds(bounds, minZoom, maxZoom)` generator, `countTiles`, `estimateBytes(count)` (~18 KB/tile average), `primaryTileUrl(template, z, x, y)`.
- Use the active style's tile template from `MAP_STYLES` (`lib/map-styles.ts`). **Confirmed scope:** OpenStreetMap (`osm` — default, env-configurable via `VITE_MAP_TILE_URL`), OpenTopoMap (`opentopo`), and Google tile styles (`google_hybrid`, `google_satellite`, `google_terrain`, `google_dark`). Use **one primary URL** per tile (e.g. the `mt0.google.com` template for Google styles); SW's `matchTileWithSubdomains` already matches `mt1..mt3` / `a..c` variants on read.
- Provider resolution: add a small `getDownloadableTileTemplate(styleId)` helper returning the primary template for the active style; keep Google templates in `map-styles.ts` as-is so both map rendering and offline download use the same URLs. Document in README that production can override to MapTiler to comply with provider terms.
- Caps: max 25,000 tiles per area across all selected zoom levels, min zoom 6, max zoom 17, up to 12 zoom levels (full range; tile cap is the hard guard). Large downloads (25k tiles ≈ 439 MB estimated, potentially 1 GB+ for imagery) use the batched/resumable protocol below with quota precheck, explicit confirmation, and pause/resume.

### 5.2 Service Worker additions (`web-admin/public/sw.js`)
- Implemented batched/resumable message protocol:
  - `BEGIN_TILE_PRECACHE`: `{ areaId }` → reset the job state for an area before starting/resuming.
  - `PRECACHE_TILE_BATCH`: `{ areaId, batchId, urls, concurrency?, base }` (400 URLs per page-driven batch) → open `TILE_CACHE_NAME`, fetch each URL if not already cached (6 concurrent, max 12), `cache.put(url, response.clone())` when `ok`/`opaque`; report throttled `TILE_PRECACHE_PROGRESS` (every ~25 tiles or ~400 ms) and a `TILE_PRECACHE_BATCH_RESULT` reply (`succeeded`, `failed`, `bytes`, `cancelled`, `quotaExceeded`). `QuotaExceededError` on `cache.put`/open sets a quota flag and stops the batch early.
  - `CANCEL_TILE_PRECACHE`: marks the area job cancelled between/within batches.
  - `DELETE_TILE_CACHE_URLS`: `{ urls }` batches (chunked client messages, parallel deletion with concurrency 32; client computes URLs to remove = URLs of the deleted area minus URLs still needed by other saved areas).
  - `GET_TILE_CACHE_STATS` → approximate entries count / estimate for UI.
- The page orchestrator (`lib/offline-area-jobs.ts`) awaits each batch, persists `downloaded_tiles`/`download_cursor`/`download_state` in IndexedDB after each batch, keeps partial tiles on interruption, and resumes from the saved cursor (SW skips already-cached tiles).
- No change to tile request handling (`handleTileRequest` is already cache-first, so pre-cached tiles work offline, and `overzoomCachedTile` zooms beyond saved max zoom); cache name stays `dengler-map-tiles-v2`.

### 5.3 UI + storage
- IDB store `offline_areas` in `dengler_offline_v1` (version 2): `{ id, label, styleId, bounds, minZoom, maxZoom, tileCount, urlTemplate, created_at, updated_at?, downloaded_tiles?, download_cursor?, download_state? }`.
- Button "Save offline map" in map toolbar / sidebar offline sheet opens `OfflineMapDialog`:
  - Shows current map bounds (from `onViewChange`/`mainMapViewRef`), style name, editable area name auto-filled from the map center (offline province/coordinate fallback + debounced locality reverse geocode; manual text never overwritten, with "Use suggested name" action), and a collapsible embedded flat map picker (pan/zoom updates bounds/name; tap recenters keeping span; "Use current view" resets).
  - Zoom range sliders (full z6–17 range, max 12 levels), tile count vs 25,000 cap, size estimate, warning if over cap or provider tile URL unavailable, storage quota precheck (`navigator.storage.estimate()`) + storage warning + explicit confirmation for large selections (> 10,000 tiles or 200 MB).
  - Download → page-driven batches (`PRECACHE_TILE_BATCH`) with persisted cursor/progress, throttled progress UI, pause/resume/stop, early stop on `QuotaExceededError`; saved area record updated per batch.
  - Saved areas list with paused/partial state + "Resume download", "Center map", "Update", "Delete" (batched cache deletion only removes tile URLs not shared by other areas + area record).
  - Offline banner/pill can show "Offline map: N area(s)".
- Optional stretch: when creating a user checkpoint online, offer a small one-tap "Save map around this checkpoint" (e.g. ~200 m radius, z 14–16, ≤ ~60 tiles) so personal checkpoints automatically have offline tiles around them.

---

## 6. Backend Implementation Plan (Phase 3)

### 6.1 Proto
`backend/proto/dengler/v1/user_checkpoint.proto`:
- messages `UserCheckpoint`, `ListMyCheckpointsRequest/Response`, `UpsertMyCheckpointRequest/Response`, `DeleteMyCheckpointRequest/Response`, `SyncMyCheckpointsRequest/Response`.
- Reuse enums/messages from `common.proto` (`LocalizedText`, `GeoPoint`, `Province`, `CheckpointCategory`, `SafetyLevel`, `AccessType`, `Facility`, `SignalCoverage`, `EmergencyContact`, `Photo`) for consistency.
- HTTP annotations as in §3.4. Run `make proto` (or `cd backend && buf lint && buf generate`) to regenerate Go + gateway + OpenAPI; regenerate `web-admin/src/api` types if the project consumes OpenAPI (check how `api/types.ts` is maintained — currently hand-written; keep hand-written client methods + types to match existing style, or wire generated types if present).

### 6.2 Go module `backend/internal/usercheckpoint/`
- `model.go` — Mongo struct + proto conversions; validation helpers.
- `repository.go` — `Repository` interface + `MongoRepository` + `MemoryRepository` (for tests, follows `internal/bookmark` pattern):
  - `ListByUser(ctx, userID, updatedSince, pageSize, pageToken)`
  - `Upsert(ctx, userID, record)` with upsert on `{user_id, client_id}`, last-write-wins guard on `updated_at`
  - `SoftDelete(ctx, userID, clientID)` (ownership-scoped)
  - `Sync(ctx, userID, changed, deletedClientIDs)` returns canonical list
- `service.go` — validation (name required, coordinates in Cambodia bounds via `domain.ValidateCoords`, enum normalization, defaults `CAUTION`, max lengths/counts, max 500 records/user), timestamps, idempotency.
- `handler.go` — gRPC handlers with `auth.RequireRoles(ctx, auth.RoleUser, auth.RoleApprover, auth.RoleAdmin)`; owner from principal.
- `service_test.go` / `handler_test.go` — memory repo tests: idempotent upsert by `client_id`, ownership isolation (user A cannot read/modify B), soft delete tombstones in sync, invalid coords rejected, unauthenticated → `Unauthenticated` (HTTP 401 through gateway), tombstone cleanup.
- Wire in `internal/server/server.go` (`RegisterUserCheckpointServiceServer` + `RegisterUserCheckpointServiceHandlerFromEndpoint`) and `internal/db/indexes.go`; pass repo in `cmd/server/main.go` / `internal/server` dependencies.
- Public `GET /v1/map-bundle` unchanged — add a server test asserting user checkpoints never leak into the bundle.

### 6.3 "Submit for public review"
- Client-only integration: reuse `api.createSubmission` with `type: SUBMISSION_TYPE_NEW_CHECKPOINT` (or `UPDATE_CHECKPOINT` if linking an existing official one) and the prefilled form. Store returned submission id on the local user checkpoint (`submitted_submission_id`) and show "Submitted — pending review" state in detail sheet.
- Photos for submission: upload via existing `/v1/media/public` when online; offline, keep local and prompt user to submit when online.

---

## 7. Phased Delivery

### Phase 1 — Offline-first My Checkpoints (local only) — core MVP
- [x] Client types + adapter (`api/types.ts`, `lib/user-checkpoints.ts`).
- [x] IndexedDB v2 store `user_checkpoints` + localStorage fallback + sync getters (in `lib/offline-map-store.ts` or new store file).
- [x] `useUserCheckpoints` state/hook; merge into `ExplorerPage` (`filteredCheckpoints`, `mapSearchResults`, active checkpoint lookup, offline banner).
- [x] `CambodiaMap` distinct user pin layer (halo + icon + click/hover + selection filter).
- [x] `MyCheckpointDialog` add/edit/delete (map picker, GPS, bilingual fields, validation) + toolbar/sidebar buttons.
- [x] "My checkpoints only" filter + count; detail-sheet actions (Edit/Delete/Submit for review) + unverified/personal badge.
- [x] i18n EN/KM keys; local-only bookmark behavior for user ids.
- [x] Manual test: offline create/edit/delete + reload + map/list/search/detail/offline compass route.

### Phase 2 — Offline map area downloads
- [x] `lib/offline-areas.ts` tile math + estimates.
- [x] `sw.js` tile precache/cancel/delete messages + progress.
- [x] `offline_areas` IDB store + saved areas management.
- [x] `OfflineMapDialog` + toolbar button + offline map status in banner.
- [x] (Optional) one-tap "Save map around this checkpoint".

### Phase 3 — Account sync + public submission
- [x] Proto + `internal/usercheckpoint` Go module + indexes + gateway/server wiring + tests.
- [x] Client `api` methods + `lib/user-checkpoint-sync.ts` (push/pull, tombstones, last-write-wins, guest claim, multi-owner scoping, triggers on online/app load/mutation).
- [x] Sync UI (status pill, sync now, pending count); "Submit for public review" prefilled submission flow.
- [x] Logout/login behavior (hide other owner's records, keep local device records).

### Phase 4 — QA, docs, polish
- [x] Run `cd web-admin && npm run typecheck && npm run lint && npm run build`.
- [x] Run `cd backend && go vet ./... && go test ./...` (and `make test` if available).
- [x] Manual offline QA checklist (below).
- [x] Update `README.md`, `docs/DESIGN.md` (add "User Checkpoints" & "Offline Map Areas" sections), and write the final `docs/Next_plan.md`.

---

## 8. Verification & Offline QA Checklist

**Commands**
- Web: `cd web-admin && npm run typecheck`, `npm run lint`, `npm run build`
- Backend: `cd backend && go vet ./... && go test ./...`
- Optional frontend unit tests: add Vitest for pure helpers (`user-checkpoints` adapter/merge/validation, `offline-areas` tile math) if adding a test runner is acceptable.

**Manual QA (DevTools → Network → Offline after one online visit)**
1. Online: load app, bundle caches, create a personal checkpoint → appears on map/list immediately.
2. Offline: reload — app shell loads from SW, map shows cached tiles, official checkpoints + personal checkpoint visible; no crash.
3. Offline: create a second checkpoint via GPS/click, edit the first, delete one → all persist after reload; pending states shown.
4. Offline: open detail sheet, start compass route to personal checkpoint → works without network; emergency/hazard banners unaffected.
5. Online: "Save offline map" around current area → progress finishes; go offline, pan/zoom inside area → tiles show; outside area → plain background, app stays responsive; delete area frees tiles.
6. Signed-in sync (Phase 3): reconnect → pending changes sync; log in on a second browser → same checkpoints appear; delete propagates; logout hides other users' checkpoints on shared device.
7. Guest → sign in: device-local checkpoints are claimed and pushed.
8. Submit for review: user checkpoint opens prefilled submission; approval by approver publishes an official checkpoint (visible in bundle), personal copy remains marked as submitted.

---

## 9. Defaults & Open Questions

Defaults assumed by this plan:
1. **Personal, private, local-first** user checkpoints (not auto-public); public only via existing approval queue.
2. **Explicit offline area download** added, supporting OpenStreetMap (`osm` — current default, env-configurable for MapTiler in prod), OpenTopoMap (`opentopo`), and the Google tile styles including `google_terrain`.
3. **Offline photos optional**: local compressed photos allowed with small caps; upload on sync (can defer to Phase 3 if MVP should be text-only).
4. **Account sync in Phase 3**; Phase 1 works fully without backend changes.

**Confirmed / implemented decisions:**
- Q1: Optional local compressed photos supported (3 max, 1.5 MB each, 4 MB total), uploaded on sync/submission when online.
- Q2: Guests can create and use personal checkpoints fully offline; signing in claims device records to the account.
- Q3: Offline map downloads support OpenStreetMap (`osm` — current default), OpenTopoMap (`opentopo`), and the Google tile styles, swappable via `VITE_MAP_TILE_URL` / `map-styles.ts`.
- Q4: Phase 1 local-first without backend changes; Phase 3 adds account sync (`user_checkpoints` service, `/v1/me/checkpoints*`).
- Q5: "Submit for public review" lives in Phase 3 and reuses the existing Suggest dialog / Approval Queue (prefilled; requires account + online).
