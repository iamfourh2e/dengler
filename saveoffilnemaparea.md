# Save Offline Map Area — Detailed Explanation

> Status: **Implemented** in `web-admin/`.
> Target app: `web-admin/` (React + Vite + MapLibre + Service Worker PWA).

## 0. Summary of changes

1. **Area name from the current map view / map picker**
   - The **Area name** field in **Save Offline Map Area** is auto-filled from the current map view's center.
   - A **Pick on map** button opens an embedded flat map picker inside the dialog. Panning/zooming the picker selects that visible area as the download bounds, and tapping the map recenters the area on the tapped point while keeping the current span. The suggested name updates from the picked location.
   - The name remains fully editable. Manual text is stored separately from the suggestion and is **never overwritten** by async lookups or map moves. A `Suggested from map: … · Use suggested name` action lets the user opt back into the latest suggestion.
2. **25,000 tiles per area across zoom levels**
   - The per-area tile limit was raised from **1,500 → 25,000** tiles, counted across **all selected zoom levels**.
   - The zoom-level span allows the full **z6–17** range (up to **12** zoom levels); the 25,000-tile cap is the hard guard.
   - Because 25,000 tiles is a large download, the Service Worker pipeline was hardened with batched/resumable downloads, persisted cursor/progress, throttled progress, storage quota precheck + confirmation, early pause on `QuotaExceededError`, pause/resume UI, and batched cache deletion.

---

## 1. Before vs. after

| Area | Before | After |
| --- | --- | --- |
| Area name | Cleared (`""`) on every dialog open; user had to type it. | Auto-filled from map center: instant offline province/coordinate fallback, then debounced locality-level reverse geocode; editable, never auto-overwritten after manual edits. |
| Map picker | No map inside the dialog; only **Use current view**. | Collapsible embedded `CambodiaMap` picker with selection rectangle; pan/zoom updates bounds, tap recenters, **Use current view** resets and re-fits. |
| Tile limit | `1,500` tiles per area; max `8` zoom levels. | **25,000** tiles per area total across all selected zoom levels; max **12** zoom levels (full z6–17). |
| Download pipeline | One `PRECACHE_TILES` message with the full URL list; progress event every 4 tiles; metadata saved at start/finish only. | Page-driven `PRECACHE_TILE_BATCH` batches of **400** URLs; SW replies per batch; progress throttled (every ~25 tiles or >400 ms); cursor/state persisted per batch; resumable after stop/reload. |
| Quota handling | None; `QuotaExceededError` was not handled specifically. | `navigator.storage.estimate()` precheck, storage warning for large selections, explicit confirmation above 10,000 tiles / 200 MB, best-effort `navigator.storage.persist()`, SW detects `QuotaExceededError` and stops early, UI reports paused/quota state and allows resume. |
| Delete | Sequential `cache.delete` per URL in the SW. | URL dedupe against other saved areas, client sends URLs in 2,000-item chunks, SW deletes in parallel (concurrency 32). |
| Provider hint | Referenced Google Maps Platform only. | Notes that public OSM tile servers forbid bulk downloads and Google Maps Platform restricts offline pre-caching; production must configure a provider licensed for offline packs. |

---

## 2. Area naming

### 2.1 User experience

1. User opens **Save Offline Map Area**.
   - Bounds and zoom range come from the main map view (same as before).
   - The name field immediately shows a local suggestion for the area center and refines asynchronously to a place name when online.
2. User toggles **Pick on map**:
   - The embedded picker frames the selected area with a dashed blue rectangle overlay (`offline-bounds` GeoJSON layer).
   - Pan/zoom → the visible picker viewport becomes the area `bounds`; tile count, size estimate, and auto name update live.
   - Tap → moves the area center to the tapped point keeping the current span; the picker recenters flat (no pitch); the name updates.
   - **Use current view** → resets bounds/zoom to the main map's current view, re-fits the picker, and refreshes the suggestion.
3. Naming behavior:
   - While auto-managed (`labelTouched === false`), the input displays `autoName`; map/picker moves update it (debounced).
   - Typing sets `labelTouched = true` and stores the text in `label`; auto-updates continue updating `autoName` in the background but never replace the input.
   - When a manual name differs from the latest suggestion, a `Suggested from map: <autoName>` row with **Use suggested name** is shown.
   - Clearing the field keeps it touched; submitting falls back to the current suggestion, then the local fallback — the saved label is never empty.
   - Changing zoom sliders does not reset the name (the center is unchanged).
   - Updating/re-downloading an existing saved area keeps that area's saved label.

### 2.2 Algorithm (`web-admin/src/lib/offline-area-naming.ts`)

- **Step 1 — Immediate offline fallback** (`fallbackOfflineAreaName`):
  - Uses `isPointInCambodia(center.lng, center.lat)`.
  - Inside Cambodia: `inferProvinceFromCoords` → `PROVINCES` entry → `locale === "km" ? entry.km : entry.label`.
  - Outside Cambodia / `PROVINCE_OTHER` / unknown: `lat.toFixed(3), lng.toFixed(3)`.
- **Step 2 — Online refinement** (`suggestOfflineAreaName`):
  - Calls `lookupNearbyPlace(center, signal, { zoom: 12, locale })` — locality/town/district level rather than noisy POI level (`zoom=18` default preserved for existing callers).
  - The Nominatim request sends `Accept-Language: km,en` or `en,km`, `namedetails=1`, and parses `namedetails["name:en"]` / `namedetails["name:km"]`.
  - `composeOfflineAreaName` uses only results with `inCambodia === true`:
    - `provinceLabel` from `info.province` + `PROVINCES` in the active locale.
    - `place`: for Khmer `nameKm → nameEn → sangkat → district`; for English `nameEn → district → sangkat`.
    - Displays `"<place>, <province>"` unless `place` already equals/contains the province label; otherwise `place || provinceLabel`.
    - Truncates to **80 characters** (`OFFLINE_AREA_LABEL_MAX_LENGTH`).
  - On failure/timeout/abort/empty result, returns the local fallback (also returns fallback if the signal aborted before resolution).
- **Step 3 — Request hygiene**:
  - `NAME_DEBOUNCE_MS = 350` ms (in dialog) before calling the geocoder.
  - `AbortController` + incrementing request sequence guard: stale responses are ignored, previous requests aborted.
  - 3 s Nominatim timeout (existing `lookupNearbyPlace` behavior); download is never blocked on naming.
  - Existing `lookupNearbyPlace` cache is keyed by rounded center (`4` decimals) + zoom + locale, capped at ~200 entries.
  - Called only on dialog open, center changes from picker move/tap, and **Use current view**.
- **Cache key detail:** `${lat.toFixed(4)},${lng.toFixed(4)}|z${zoom}|${locale ?? "default"}` — existing callers without options keep the previous `z18|default` behavior and cache namespace.

### 2.3 Edge cases handled

- **Offline**: local province/coordinate label works; online refinement fails silently after timeout.
- **Fast map moves**: sequence counter + abort ignore stale lookups.
- **Outside Cambodia**: coordinate fallback, and online place names are only used when the geocoder confirms `country_code === "kh"` (inCambodia).
- **Manual rename**: `labelTouched` input value never gets overwritten by `setAutoName`.
- **Existing saved areas**: labels untouched; updates keep the saved area label.

---

## 3. Embedded map picker

### 3.1 `CambodiaMap` extensions (`web-admin/src/components/CambodiaMap.tsx`)

All new props are optional and backwards-compatible:

| Prop | Purpose |
| --- | --- |
| `highlightBounds?: MapBounds \| null` | Adds `offline-bounds` GeoJSON source plus `offline-bounds-fill` / `offline-bounds-line` layers (dashed blue outline, low-opacity fill). Updated by effect via `source.setData(...)`. |
| `fitBoundsTarget?: { bounds, padding?, maxZoom?, duration?, nonce? } \| null` | Effect calls `map.fitBounds(...)` when the target object changes (open picker / **Use current view**). |
| `recenterTarget?: { lng, lat, nonce? } \| null` | Effect calls `map.flyTo(...)` on tap while preserving current zoom/span; flat when `disablePitch`. |
| `disablePitch?: boolean` | Forces flat 2D picker: `maxPitch: 0`, disables `dragRotate` / `touchPitch` / `pitchWithRotate`, disables terrain sync, overrides `focusTarget`'s automatic 3D pitch; runtime effect re-applies flat camera if toggled. |
| `showControls?: boolean` (default `true`) | When `false`, skips Navigation / Geolocate / layers controls for the compact picker. |
| `onUserInteraction?: () => void` | Fires on `dragstart` and user-initiated `zoomstart` (`event.originalEvent` present), so the dialog can distinguish real gestures from synthetic `fitBounds`/load `moveend` events. |

Map init reads the latest `disablePitch` / `showControls` through refs so existing `[]`-dependency initialization stays stable. Zoom/pan from the picker emits `MapViewInfo` through the existing `onViewChange` (`{ lng, lat, zoom, bounds }`) and taps use the existing `onPickLocation` click handler.

### 3.2 Dialog integration (`OfflineMapDialog.tsx`)

- Button toggles `pickerOpen`; when opened, a `fitBoundsTarget` (with nonce) frames the current `bounds` with `duration: 0`.
- Render: compact `CambodiaMap` (`h-56 sm:h-64`, `key={activeStyle}`, `disablePitch`, `showControls={false}`, `highlightBounds={bounds}`, `onViewChange`, `onPickLocation`, `onUserInteraction`).
- Interaction gating with `pickerInteractedRef`:
  - `onUserInteraction` sets the ref; the next `onViewChange` (from `moveend`) accepts the picker viewport as `bounds` and clears the ref.
  - Synthetic `load` / `fitBounds` / `recenterTarget` `moveend` events are ignored because the ref is false — opening the picker or **Use current view** does not distort the exact bounds.
- Tap handling (`onPickLocation`): reads current span from `bounds`, clamps the tapped point so the box stays within lng `[-180, 180]` / lat `[-85, 85]`, builds new bounds with the same span, sets a new `recenterTarget`, and updates the name via the center effect.
- **Use current view**: re-reads `getCurrentViewRef.current()`, resets bounds + zoom range (same clamp as open), clears errors/confirmation, resets picker interaction, bumps `fitBoundsTarget` nonce (if picker open), and bumps `namingRefresh` to re-suggest even if the center did not change.
- Picker style matches `activeStyle`; style change remounts the picker via `key={activeStyle}`.
- Opening the dialog resets `pickerOpen`, `labelTouched`, `label`, fit/recenter targets, `pendingConfirm`, formulas, and fetches the current view.

---

## 4. 25,000-tile cap and zoom levels

### 4.1 Constants (`web-admin/src/lib/offline-areas.ts`)

```ts
export const OFFLINE_AREA_MAX_TILES = 25_000
export const OFFLINE_AREA_MIN_ZOOM = 6
export const OFFLINE_AREA_MAX_ZOOM = 17
export const OFFLINE_AREA_MAX_ZOOM_LEVELS =
  OFFLINE_AREA_MAX_ZOOM - OFFLINE_AREA_MIN_ZOOM + 1 // 12
export const OFFLINE_TILE_ESTIMATE_BYTES = 18 * 1024
export const OFFLINE_TILE_CONCURRENCY = 6
export const OFFLINE_TILE_BATCH_SIZE = 400
export const OFFLINE_TILE_PROGRESS_INTERVAL = 25 // mirrors SW throttle
```

- `OFFLINE_AREA_MAX_TILES` is the single source of truth for the dialog's `overCap` state, the 25,000 display, and `startOfflineAreaDownload`'s defense-in-depth validation (`too_many_tiles`).
- `OFFLINE_TILE_ESTIMATE_BYTES` is unchanged: 25,000 × 18 KB = 460,800,000 bytes ≈ **439 MB** as formatted by `formatBytes` (`~439 MB` in EN, `ប្រហែល 439 MB` in KM). Real imagery/satellite tiles can be significantly larger (potentially 1 GB+), which is why storage warnings and quota checks are required.
- The tile-store name (`dengler-map-tiles-v2`) and IndexedDB version are unchanged; only optional fields were added to `OfflineArea`.

### 4.2 How the cap applies

Total tiles = sum over every selected zoom level:

```text
tiles(z) = (xMax(z) - xMin(z) + 1) * (yMax(z) - yMin(z) + 1)
total    = Σ tiles(z)   for z in [minZoom .. maxZoom]
```

Each additional zoom level adds roughly 4× the tiles of the previous level; the highest selected zoom dominates. Examples (approximate, since tile-grid alignment can add a row/column):

| Footprint at base zoom | Zoom range | Total tiles | Result with 25,000 cap |
| --- | --- | --- | --- |
| 2×2 at z14 | z14–z17 | 340 | OK |
| 4×3 at z12 | z12–z16 | 4,092 | OK |
| 4×3 at z12 | z12–z17 | 16,380 | OK |
| 4×4 at z12 | z12–z17 | 21,840 | OK (near limit) |
| 5×4 at z12 | z12–z17 | 27,300 | Blocked (`too_many_tiles`) |
| 6×4 at z12 | z12–z17 | 32,760 | Blocked (`too_many_tiles`) |

### 4.3 Dialog behavior

- On open (and **Use current view**): `minZoom = clamp(round(view.zoom), 6, 17)`, `maxZoom = min(17, minZoom + 2)` (existing behavior).
- Slider handlers respect `OFFLINE_AREA_MAX_ZOOM_LEVELS` (12), so the full z6–17 span is selectable for small areas when under the tile cap; the other endpoint is adjusted to keep the span valid.
- The tile readout shows `tileCount / 25,000`; over-cap turns red, shows `offlineMapTooManyTiles`, and disables Download. The same cap is re-checked in `startOfflineAreaDownload`.
- Tile count and size use `countTiles` / `estimateBytes` (O(zoom levels), no URL enumeration), so updating while panning is instant.
- Checkpoint "Save map around this checkpoint" (250 m radius, z14–16) is far below the cap and unchanged.

### 4.4 Large-download guardrails (`OfflineMapDialog.tsx`)

- `isLargeSelection`: `tileCount > 10,000` or `estimatedBytes > 200 MB`; shows the amber storage warning while within the cap.
- `isLowStorage`: if `navigator.storage.estimate()` returns `free = quota - usage` and `estimatedBytes > free`, the same warning is shown.
- Before starting any new download / update / resume (`requestStart`):
  - Calls `navigator.storage.estimate()`.
  - Blocks with `offlineMapStorageInsufficient` if the needed bytes (for resume: remaining tiles after `download_cursor`) exceed free storage.
  - For large selections that are not resumes, sets `pendingConfirm` and shows an inline confirmation panel (`offlineMapLargeDownloadConfirm` + storage warning) with **Cancel** / **Continue**; Download stays disabled until resolved. Changing bounds/zoom clears the pending confirmation.
- `requestPersistentStorage()` calls `navigator.storage.persist()` best-effort (ignores denial/failure) before saving the area/starting downloads.
- Successfully started jobs show live progress, done/total, bytes, failed count; `quota_exceeded` shows the dedicated alert; paused/stopped jobs show **Resume download**. Saved areas show partial progress bars, persisted `downloaded_tiles`, and switch their action from **Update** to **Resume download** when interrupted.

---

## 5. Batched, resumable download runtime

### 5.1 Data model

`OfflineArea` keeps all existing fields and adds optional resumable metadata (no IndexedDB schema/version bump):

```ts
export type OfflineAreaDownloadState = "idle" | "downloading" | "paused" | "complete"

export interface OfflineArea {
  // ...existing fields...
  downloaded_tiles?: number
  download_cursor?: number      // number of URLs from the start processed so far
  download_state?: OfflineAreaDownloadState
}
```

Older saved area records without these fields remain valid and behave as before (Update re-enumerates and the SW skips already-cached tiles).

### 5.2 Service Worker protocol (`web-admin/public/sw.js`)

The old single-shot `PRECACHE_TILES` handler was replaced by:

| Message | Direction | Behavior |
| --- | --- | --- |
| `BEGIN_TILE_PRECACHE` `{ areaId }` | Page → SW | Marks any existing job for that area cancelled and resets a fresh job state (`cancelled:false, quotaExceeded:false`). |
| `PRECACHE_TILE_BATCH` `{ areaId, batchId, urls, concurrency?, base }` | Page → SW | Runs up to 400 URLs with concurrency clamped to 1–12 (default 6). For each URL: if already present via `matchTileWithSubdomains` count as succeeded without fetching; otherwise `fetchTileForPrecache` (CORS then no-cors fallback) and `cache.put` in `dengler-map-tiles-v2`. Uses `event.waitUntil(...)`. |
| `TILE_PRECACHE_PROGRESS` `{ areaId, batchId, done, total, failed, succeeded, bytes, finished:false, cancelled, paused:false, error }` | SW → clients | Throttled: sent at batch start, every `TILE_PROGRESS_INTERVAL = 25` tiles, when >400 ms elapsed, and at batch end. Includes cumulative base values. Broadcast to all clients (plus source fallback). |
| `TILE_PRECACHE_BATCH_RESULT` `{ areaId, batchId, succeeded, failed, bytes, cancelled, quotaExceeded, error? }` | SW → clients | Sent once per batch after all workers finish (or on setup error). `error` is `"quota_exceeded"` or `"batch_failed"`. |
| `CANCEL_TILE_PRECACHE` `{ areaId }` | Page → SW | Sets `cancelled = true` on the area's job; workers stop claiming new URLs. Existing semantics preserved. |
| `DELETE_TILE_CACHE_URLS` `{ urls }` | Page → SW | Deletes URLs plus subdomain variants from the tile cache using parallel workers (`TILE_DELETE_CONCURRENCY = 32`). |
| `GET_TILE_CACHE_STATS` | Page → SW | Unchanged. |

Quota handling: `isQuotaError(err)` checks `QuotaExceededError`, code `22`/`1014`, or a `/quota/i` message. If `cache.put` (or cache open) throws a quota error, the SW sets `job.quotaExceeded = true`, records the tile as failed, and stops claiming further tiles, returning early instead of looping through the rest of the batch/area.

Progress no longer fires every 4 tiles (which would mean ~6,250 messages for 25,000 tiles); it fires roughly every 25 tiles or 400 ms, keeping the UI responsive and the message channel lightly loaded.

### 5.3 Page orchestrator (`web-admin/src/lib/offline-area-jobs.ts`)

- `startOfflineAreaDownload(input)`:
  - Rejects with `"busy"` if any job is unfinished (single active job).
  - Resolves the template via `getDownloadableTileTemplate(input.styleId) ?? input.urlTemplate`; clamps zooms; enumerates URLs and validates non-empty and `<= 25,000` (`"no_tiles"` / `"too_many_tiles"`).
  - Requires an active service worker (`"service_worker_unavailable"`).
  - **Resume logic**:
    - `resumableState = download_state === "paused" || "downloading"`.
    - Resumes from `download_cursor` only when the cursor is in `(0, urls.length)`, the saved cursor is valid, and `input.tileCount === urls.length`; otherwise restarts at cursor `0` (the SW still skips any already-cached tiles, so restart is fast and fills gaps).
    - `downloaded_tiles` is carried forward as succeeded count; the difference up to cursor is counted as failed.
  - Saves the area with `download_state: "downloading"`, `download_cursor`, `downloaded_tiles`, `updated_at`.
  - Creates an in-memory job snapshot (`getOfflineAreaJobsSnapshot` is stable for `useSyncExternalStore`), posts `BEGIN_TILE_PRECACHE`, and starts the async run.
  - `runPromises` is tracked per area so deletion can wait for an active run to stop.
- **Batch loop** (`runOfflineAreaJob`):
  - Slices `urls.slice(cursor, cursor + 400)`; each batch gets a unique `batchId`; posts `PRECACHE_TILE_BATCH` and awaits its `TILE_PRECACHE_BATCH_RESULT` (5-minute timeout).
  - The window-level message listener (`ensureOfflineAreaListener`) matches results by `areaId:batchId`; late progress from cancelled/timed-out batches is ignored via `currentBatchByArea`.
  - Advances `cursor` by `succeeded + failed`; persists `downloaded_tiles`, `download_cursor`, `download_state` to IndexedDB **after every batch**; notifies job and area subscribers.
  - Stops early on cancel/stop, timeout/no SW reply (keeps cached tiles, posts cancel, state paused), `quotaExceeded` (paused + `error: "quota_exceeded"`), zero processed, or partial batch with error.
  - On completion persists `download_state: "complete"`, `download_cursor: urls.length`, and marks job finished.
  - On any pause/stop/error persists `download_state: "paused"` and finished+paused job snapshot (with `cancelled` and `error` flags).
  - Errors during the loop fall back to the paused path with last known counters.
- `cancelOfflineAreaDownload(areaId)` sets `cancelRequested` on the active run and posts `CANCEL_TILE_PRECACHE`. The SW finishes the in-flight batch quickly with partial counts; the orchestrator persists the partial cursor as paused, so the area can be resumed.
- `deleteOfflineAreaAndTiles(areaId)`:
  - If the area has an active run, requests cancellation and waits up to 10 s for it to settle.
  - Loads all areas; builds a `Set` of URLs needed by **other** saved areas (lazily iterating `tilesForBounds`), then iterates the target area's tiles lazily and collects only URLs not used by any other area.
  - Deletes the IndexedDB record, clears the in-memory job, notifies listeners, then posts deletes in chunks of 2,000 (`postDeleteTileCacheUrls`). Shared tiles are never removed.
- `postBeginTilePrecache`, `postTilePrecacheBatch`, `postCancelTilePrecache`, `postDeleteTileCacheUrls` are all guarded with try/catch so an unavailable worker or postMessage failure returns `false`/no-ops instead of throwing.

---

## 6. File-by-file change map

| File | Changes |
| --- | --- |
| `web-admin/src/lib/offline-areas.ts` | `OFFLINE_AREA_MAX_TILES = 25_000`; `OFFLINE_AREA_MAX_ZOOM_LEVELS = 12`; added `OFFLINE_TILE_BATCH_SIZE = 400`, `OFFLINE_TILE_PROGRESS_INTERVAL = 25`; `OfflineAreaDownloadState` + optional `download_cursor`/`download_state` on `OfflineArea`; replaced `PRECACHE_TILES` helpers with `postBeginTilePrecache` / `postTilePrecacheBatch`; `postDeleteTileCacheUrls` chunks 2,000 URLs and guards errors. |
| `web-admin/src/lib/offline-area-naming.ts` (new) | `OFFLINE_AREA_LABEL_MAX_LENGTH = 80`, `fallbackOfflineAreaName`, `composeOfflineAreaName`, `suggestOfflineAreaName` (abort-safe, catches failures, EN/KM composition). |
| `web-admin/src/lib/osm-lookup.ts` | Added `LookupNearbyPlaceOptions { zoom?, locale? }` to `lookupNearbyPlace`; cache key includes rounded coords + zoom + locale; sends `Accept-Language`; requests `namedetails=1`; parses `name:en` / `name:km` into `nameEn` / `nameKm`; existing callers unchanged. |
| `web-admin/src/components/CambodiaMap.tsx` | Added `MapBounds`, `buildOfflineBoundsGeoJSON`, optional props `recenterTarget`, `highlightBounds`, `fitBoundsTarget`, `disablePitch`, `showControls`, `onUserInteraction`; `offline-bounds` source + fill/line layers; effect syncing highlight bounds; fit-bounds and recenter effects; pitch-disabling options/effects; conditional controls; user interaction signaling on `dragstart` / user `zoomstart`. |
| `web-admin/src/features/explorer/OfflineMapDialog.tsx` | Rewrote form state/UI: auto name + touched/label separation, debounce/abort/stale guard, embedded flat map picker, bounds update from picker gestures and tap recenter, **Use current view** reset, storage estimate precheck, storage warning + large-download confirmation, paused/resume/quota UI, 25,000 cap display, saved areas partial progress. |
| `web-admin/src/lib/offline-area-jobs.ts` | Rewritten batch orchestrator: batch/result matching, per-batch cursor/state persistence, pause/stop/resume, quota detection, timeout handling, area-change subscription, lazy delete dedupe, `startOfflineAreaDownload` typed result. |
| `web-admin/public/sw.js` | Replaced `runTilePrecache` with `runTilePrecacheBatch`; `BEGIN_TILE_PRECACHE` / `PRECACHE_TILE_BATCH` / `TILE_PRECACHE_BATCH_RESULT`; throttled progress; `isQuotaError` early stop; parallel `deleteTileCacheUrls` (32 workers); cancel between/within batches. Cache names unchanged. |
| `web-admin/src/lib/i18n.ts` | Updated `offlineMapCapHint`, `offlineMapTooManyTiles`, `offlineMapProviderHint`; added EN + KM keys: `offlineMapMinZoom`, `offlineMapMaxZoom`, `offlineMapPickOnMap`, `offlineMapHidePicker`, `offlineMapPickerHint`, `offlineMapNameFromMap`, `offlineMapSuggestedName`, `offlineMapUseSuggestedName`, `offlineMapStorageWarning`, `offlineMapLargeDownloadConfirm`, `offlineMapStorageInsufficient`, `offlineMapQuotaExceeded`, `offlineMapPaused`, `offlineMapResume`, `offlineMapContinue`. |
| `README.md`, `docs/DESIGN.md`, `docs/Next_plan.md` | Updated limits (25,000 tiles, 12 zoom levels), naming/picker behavior, batch/resume/quota protocol, and provider licensing notes. |
| `saveoffilnemaparea.md` | This detailed explanation document. |

No backend/proto/API changes; no IndexedDB version bump; no change to tile read handling (`handleTileRequest` remains cache-first, subdomain-variant aware, and overzooms cached parents).

---

## 7. i18n keys added/updated (EN + KM)

- Updated:
  - `offlineMapCapHint` — now says limit 25,000 tiles per area and ~439 MB / long download in EN and KM.
  - `offlineMapTooManyTiles` — mentions 25,000 max.
  - `offlineMapProviderHint` — public OSM bulk download ban + Google Maps Platform offline restriction; use a licensed provider via `VITE_MAP_TILE_URL`.
- Added:
  - `offlineMapMinZoom`, `offlineMapMaxZoom` — slider labels/aria labels localized (replaces hardcoded Min/Max).
  - `offlineMapPickOnMap`, `offlineMapHidePicker`, `offlineMapPickerHint`.
  - `offlineMapNameFromMap`, `offlineMapSuggestedName`, `offlineMapUseSuggestedName`.
  - `offlineMapStorageWarning`, `offlineMapLargeDownloadConfirm`, `offlineMapStorageInsufficient`, `offlineMapQuotaExceeded`.
  - `offlineMapPaused`, `offlineMapResume`, `offlineMapContinue`.

All keys exist in both `dict.en` and `dict.km`; `TranslationKey = keyof typeof dict.en` enforces parity at typecheck time.

---

## 8. Verification

Commands run in `web-admin/`:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run build       # tsc -b && vite build
```

All three pass. There is no test runner configured in `web-admin/package.json`.

### Manual QA checklist

**Area naming**
- [ ] Open over Siem Reap / Kampot / Phnom Penh / remote area: label fills immediately with local fallback and refines to a place name online.
- [ ] Type a custom name, then move picker / press **Use current view**: custom text is preserved; `Suggested from map` + **Use suggested name** appears and applies the suggestion when clicked.
- [ ] Clear the name and download: saved label falls back to current suggestion (never empty), max 80 chars.
- [ ] EN and KM locales show localized province/place names.
- [ ] Offline (DevTools offline): local province/coordinate fallback, no unhandled errors.
- [ ] Fast panning: stale lookup responses do not overwrite newer suggestions.

**Map picker**
- [ ] **Pick on map** opens the embedded map framed on current bounds; initial load does not change bounds.
- [ ] Pan/zoom updates bounds, tile count, size estimate, and auto name; dashed rectangle tracks bounds.
- [ ] Tapping the map recenters while keeping the span; picker stays flat (pitch 0, no rotation).
- [ ] **Use current view** resets bounds/zoom, re-fits picker, refreshes suggestion (respecting manual name).
- [ ] Picker matches active map style; mobile scrolling/dragging/buttons work.

**25,000 tile cap / zoom levels**
- [ ] Zoom range can span 6–17 for small areas; over-cap combinations (e.g. 5×4 tiles at z12 → z17 ≈ 27,300) show the over-cap warning and disable Download.
- [ ] Near-limit combinations (e.g. 4×4 at z12 → z17 ≈ 21,840) are allowed.
- [ ] Exactly 25,000 allowed; 25,001 rejected in both UI and `startOfflineAreaDownload`.
- [ ] 25,000 tiles displays ~439 MB estimate; large selection shows warning and requires explicit confirmation (> 10,000 tiles or > 200 MB).
- [ ] Storage precheck blocks when the needed estimate exceeds free quota; simulated `QuotaExceededError` stops the SW early, reports quota error, keeps partial `downloaded_tiles`, and allows resume after freeing space.
- [ ] Progress messages are throttled (~25 tiles / 400 ms); batch results persist cursor/progress per batch.
- [ ] Stop mid-download or reload the tab: area becomes paused/partial, **Resume download** continues from the cursor and skips already-cached tiles.
- [ ] Deleting an area removes only URLs not shared with other saved areas; UI stays responsive with 25,000-tile deletion.
- [ ] Existing saved areas (from the 1,500-tile era), checkpoint "Save map around this checkpoint", and live/offline tile caching still work.

---

## 9. Decisions and limitations

- **Zoom span**: full z6–17 (`OFFLINE_AREA_MAX_ZOOM_LEVELS = 12`) with the 25,000-tile cap as the hard guard. Keeping the old 8-level span would be a one-line change to the constant; all logic respects it.
- **Offline zoom bounds**: z6–17 unchanged.
- **Naming source**: local province fallback + Nominatim reverse geocode at `zoom=12`. No new backend endpoint; if Nominatim usage becomes a concern, `suggestOfflineAreaName` can be swapped for another geocoder without changing dialog API.
- **Picker approach**: embedded compact `CambodiaMap` (same pattern as `MyCheckpointDialog`) rather than a modal mode on the main map, keeping `ExplorerPage` state untouched.
- **Caching/eviction**: `navigator.storage.persist()` is best-effort; mobile browsers can enforce lower quotas or evict large caches. The UI warns, prechecks, pauses on quota errors, and preserves partial progress.
- **Resume semantics**: resume continues from the persisted `download_cursor`; tiles that failed within already-processed batches are retried by **Update** (which restarts enumeration from 0 while the SW skips cached tiles). The SW skips already-cached tiles during any restart/resume.
- **Provider licensing**: a 25,000-tile pack amplifies provider rate-limit/ToS concerns; production deployments must use a provider whose license permits offline packs (e.g. MapTiler or self-hosted tiles via `VITE_MAP_TILE_URL` / `map-styles.ts`). Public OSM tile servers forbid bulk downloading.
