# MapLibre GL JS & Cross-Device GPS Implementation Plan

## 1. Objectives

1. **MapLibre GL JS v6 Alignment** (per `.agents/skills/maplibre-*`):
   - Maintain ESM-only v6 imports (`import * as maplibregl from "maplibre-gl"`), explicit `maplibregl.setWorkerUrl(...)`, and v6 event/camera APIs (`map.getZoom()`, `map.getCenter()`, `setMissingStyleImageResolver`).
   - Enhance `GeolocateControl` with accuracy circle (`showAccuracyCircle: true`), user heading indicator (`showUserHeading: true`), sensible zoom cap (`fitBoundsOptions: { maxZoom: 16 }`), and event listeners (`geolocate`, `error`) to sync user location and surface permission/HTTPS issues.
   - Ensure smooth touch & mobile gestures (`touchZoomRotate: true`, `touchPitch`, capped `pixelRatio`, safe-area aware controls).

2. **Universal GPS Support Across All Mobile & Desktop Devices**:
   - **iOS Safari / iOS PWA**: Handle `kCLErrorLocationUnknown`, `webkitCompassHeading`, and strict user-gesture/secure-context requirements.
   - **Android Chrome / WebView**: Support high-accuracy GNSS with automatic fallback to network/Wi-Fi location when indoors.
   - **Desktop (macOS CoreLocation, Windows Location Service, Linux GeoClue)**: Automatically downgrade from `enableHighAccuracy: true` to `enableHighAccuracy: false` on `POSITION_UNAVAILABLE` or `TIMEOUT` without failing.
   - **Insecure Context Diagnostics**: Detect non-HTTPS non-localhost origins (e.g. mobile LAN testing over `http://192.168.x.x`) and report `INSECURE_CONTEXT` clearly via i18n.

---

## 2. Architecture & File Changes

### Step 1: Shared GPS Utility (`web-admin/src/lib/gps.ts`)
- Define typed `GpsFix`, `GpsErrorCode` (`UNSUPPORTED`, `INSECURE_CONTEXT`, `PERMISSION_DENIED`, `POSITION_UNAVAILABLE`, `TIMEOUT`), and `GpsError`.
- `getCurrentGpsPosition(options?)`:
  - Validates `navigator.geolocation` and `window.isSecureContext` (allowing `localhost` / `127.0.0.1`).
  - Requests `enableHighAccuracy: true` first; on `POSITION_UNAVAILABLE` or `TIMEOUT`, automatically retries once with `enableHighAccuracy: false`. Never retries on `PERMISSION_DENIED`.
- `watchGpsPosition(onFix, onError?, options?)`:
  - Starts `navigator.geolocation.watchPosition` with `enableHighAccuracy: true` and automatically downgrades to `enableHighAccuracy: false` if a non-permission error occurs.
  - Returns a clean `() => void` stop function.
- `getGpsErrorKey(code)`: Maps each `GpsErrorCode` to an i18n `TranslationKey`.

### Step 2: MapLibre `GeolocateControl` & Touch Support (`web-admin/src/components/CambodiaMap.tsx`)
- Enable `showAccuracyCircle: true`, `showUserHeading: true`, and `fitBoundsOptions: { maxZoom: 16 }` on `GeolocateControl`.
- Attach `geolocate` and `error` listeners on `GeolocateControl` and expose `onUserLocationChange?: (pt: GeoPoint) => void` and `onGeolocateError?: (code: GpsErrorCode) => void`.
- Ensure `touchZoomRotate: true` on `new maplibregl.Map(...)`.

### Step 3: Consolidate All App GPS Call Sites
- **`web-admin/src/features/explorer/ExplorerPage.tsx`**:
  - Replace duplicated `navigator.geolocation.getCurrentPosition` / `watchPosition` blocks in `toggleSortByNearest`, `runDirections`, `startNavigationWatch`, and `useMyGps` with `getCurrentGpsPosition` and `watchGpsPosition`.
- **`web-admin/src/features/explorer/MyCheckpointDialog.tsx`**:
  - Replace `handleUseMyLocation` with `getCurrentGpsPosition` and show accurate i18n GPS error messages (instead of misreporting `validationOutsideCambodia` on permission/timeout errors).

### Step 4: i18n & Unit Tests
- Add `gpsPermissionDenied`, `gpsInsecureContext`, `gpsUnavailable`, `gpsUnsupported` keys to `web-admin/src/locales/en.json` and `web-admin/src/locales/km.json`.
- Add `web-admin/src/lib/__tests__/gps.test.mjs` covering:
  - High-accuracy fix success
  - Automatic fallback to standard accuracy on `POSITION_UNAVAILABLE` and `TIMEOUT`
  - Immediate rejection without retry on `PERMISSION_DENIED`
  - `INSECURE_CONTEXT` detection
  - `watchGpsPosition` automatic downgrade and cleanup
  - `getGpsErrorKey` mapping
- Verify with `npm --prefix web-admin test`, `typecheck`, `lint`, and `build`.

---

## 3. Basemap Styles & Cambodia Offline Map Check

- **Default Basemap**: `bright` (OpenFreeMap Bright vector GL style: `https://tiles.openfreemap.org/styles/bright`).
- **Available Styles (`web-admin/src/lib/map-styles.ts`)**:
  - Vector GL (`style.json`, no API key): `voyager`, `positron`, `dark-matter` (CARTO); `liberty`, `bright`, `fiord` (OpenFreeMap); `colorful`, `eclipse`, `graybeard` (VersaTiles).
  - Raster: `osm` (OpenStreetMap), `arcgis-hybrid` (Esri World Imagery + Boundaries/Places), `opentopo`, `google_satellite`, `google_hybrid`, `google_terrain`, `google_dark`.
  - Switching between any vector GL style and raster bundle in `CambodiaMap.tsx` automatically re-attaches all custom overlay sources/layers (`terrain-dem`, `safety-zones`, `preview-circle`, `route`, `checkpoints`, `offline-bounds`) on `style.load`.
- **Do you need to download a Cambodia map into the project?**
  - **No, not required for normal use**: `web-admin/public/` intentionally does not bundle a multi-hundred-MB Cambodia `.pmtiles` file in Git.
  - **On-demand offline caching**: `OfflineMapDialog.tsx` + `public/sw.js` let users download and cache selected Cambodia regions (raster tiles + checkpoints/safety zones) directly in the browser/PWA.
  - **Optional self-hosted full-country vector map**: If you later want 100% offline vector tiles for all of Cambodia without internet, generate `cambodia.pmtiles` with Planetiler (`planetiler --area=cambodia --output=cambodia.pmtiles`) and serve it via the `pmtiles` protocol.

---

## 4. GPS Pick Location & Map Context Menu (Desktop + Mobile)

- **Pick Location with GPS** across all map forms:
  - `ExplorerPage.tsx` (Public Suggest / Submit form): **Use My GPS** button (`getCurrentGpsPosition`).
  - `MyCheckpointDialog.tsx` (Personal Checkpoints): **Use My GPS** button (`getCurrentGpsPosition`).
  - `CheckpointsPage.tsx` (Admin Create/Edit Checkpoint): **Use My GPS** button (`getCurrentGpsPosition`).
  - `SafetyZonesPage.tsx` (Admin Create Safety Zone): **Use My GPS** button (`getCurrentGpsPosition`).
  - `CambodiaMap.tsx`: `GeolocateControl` + Map Context Menu **Pin my GPS location**.
- **Map Context Menu (`CambodiaMap.tsx`)**:
  - **Desktop**: Right-click (`contextmenu`) anywhere on the map.
  - **Mobile / Touch**: Press and hold (`touchstart` for `500ms`, cancelled on >10px drag or multi-touch).
  - **Actions**:
    1. Coordinate preview (`lat, lng`)
    2. **Pick location here** (when `onPickLocation` is active in forms)
    3. **Add checkpoint here** (when `onContextAddCheckpoint` is active on Explorer map)
    4. **Pin my GPS location** (`getCurrentGpsPosition` + `flyTo` + `onPickLocation`)
    5. **Copy coordinates** (Clipboard API)
    6. **Center map here** (`map.easeTo`)
    7. **Open in Google Maps**

