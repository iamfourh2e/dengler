# Offline Web & PWA Implementation Plan (`vite-plugin-pwa` + Workbox)

## 1. តើត្រូវប្រើអ្វីដើម្បីឱ្យ User បើក Webpage ដោយមិនចាំបាច់មាន Internet?

ដើម្បីឱ្យ User អាចបើកគេហទំព័រ (`web-admin`) ពេលគ្មាន Internet (Offline) បាន ត្រូវការធាតុផ្សំសំខាន់ ៣ យ៉ាង៖
1. **Service Worker + Workbox (`vite-plugin-pwa`)** — រក្សាទុក (Precache) ឯកសារ App Shell ទាំងអស់ (`index.html`, JS chunks, CSS, icons, fonts, `offline.html`) ក្នុង Cache របស់ Browser បន្ទាប់ពី User ចូលមើលលើកទី១។
2. **Web App Manifest (`public/manifest.webmanifest`)** — អនុញ្ញាតឱ្យដំឡើងជា PWA (Install / Add to Home Screen) លើ iOS, Android, និង Desktop។
3. **IndexedDB / Cache Storage** — រក្សាទុកទិន្នន័យ Map Bundle (`checkpoints`, `safety_zones`), Personal Checkpoints និង Map Tiles (ដែល Dengler មានស្រាប់នៅក្នុង `offline-map-store.ts`, `user-checkpoints.ts`, និង `sw.js`)។

> [!IMPORTANT]
> Browser ទូទៅត្រូវការ **HTTPS** (ឬ `http://localhost` សម្រាប់ local dev) ទើប Service Worker អាចដំណើរការបាន។

---

## 2. ជម្រើសល្អៗដែលមាន (Best Options)

| ជម្រើស | របៀបដំណើរការ | គុណសម្បត្តិ | កំណត់ចំណាំ |
| --- | --- | --- | --- |
| **1. PWA + `vite-plugin-pwa` (`injectManifest`)** *(ណែនាំ)* | បញ្ចូល Workbox precache ទៅក្នុង `public/sw.js` ដែលមានស្រាប់ | រក្សាមុខងារ Download Offline Map Tiles (`dengler-map-tiles-v2`) ដែលមានស្រាប់ + Precache គ្រប់ lazy JS chunks ស្វ័យប្រវត្តិ | ត្រូវការបើក Web យ៉ាងតិច ១ ដងពេលមាន Internet |
| **2. PWA + `vite-plugin-pwa` (`generateSW`)** | ឱ្យ Vite បង្កើត Service Worker ថ្មីទាំងស្រុងដោយស្វ័យប្រវត្តិ | សរសេរ Config ខ្លី ងាយស្រួលបំផុត (`registerType: 'autoUpdate'`) | មិនអាចប្រើ custom `sw.js` message handlers (`PRECACHE_URLS` / offline area download) ផ្ទាល់បានទេ ប្រសិនបើមិនបម្លែង |
| **3. Hybrid Native App (Capacitor / Tauri / Electron)** | ខ្ចប់ `web-admin/dist/` ចូលក្នុង `.apk`, `.ipa`, ឬ `.exe` | User បើកប្រើ Offline បាន **ភ្លាមៗតាំងពីលើកដំបូង** ដោយមិនបាច់បើក Browser ជាមួយ Internet មុន | ត្រូវ Build និង Distribute ជា App ដាច់ដោយឡែក |
| **4. Offline Single-File (`vite-plugin-singlefile`) / Local Server** | រួម HTML/JS/CSS ទៅជា file តែមួយ ឬ Run លើ Local LAN | ចែកចាយតាម USB / Local Network បាន | មិនសមស្របសម្រាប់ MapLibre worker & heavy tiles |

---

## 3. Current State in Dengler (`web-admin/`)

- `web-admin/public/manifest.webmanifest`: មានរួចរាល់ (`display: "standalone"`).
- `web-admin/public/sw.js`: មាន Custom Service Worker (`dengler-shell-v4`, `dengler-map-tiles-v2`, `dengler-glyphs-v1`, `dengler-media-v1`) និងត្រូវបាន register នៅ `web-admin/src/main.tsx`.
- **ចំណុចខ្វះខាតបច្ចុប្បន្ន**:
  - `sw.js` precache តែ `/` និង `<script>` នៅទំព័រដំបូង — lazy-loaded chunks (`AdminLayout`, `CheckpointsPage`, `OfflineMapDialog`, `maplibre-gl-worker`) មិនទាន់ត្រូវបាន precache មុនពេល User ចុចចូលទេ។
  - មិនទាន់មាន `/offline.html` fallback page និង `navigateFallbackDenylist` សម្រាប់ `/v1/` និង `/api/`។

---

## 4. Implementation Plan (Workbox + `vite-plugin-pwa`)

### Step 1: Install Dependencies
```powershell
cd web-admin
npm install -D vite-plugin-pwa workbox-precaching workbox-routing workbox-strategies
```

### Step 2: Create `web-admin/public/offline.html`
- បង្កើតទំព័រ Fallback ជា ២ ភាសា (ខ្មែរ / English) ដែលប្រាប់ User ថាគ្មាន Internet និងមានប៊ូតុង **Try Again / ព្យាយាមម្តងទៀត** (`window.location.reload()`) នៅពេល `/index.html` មិនទាន់មានក្នុង Cache ឬ Route ណាមួយមិនអាចបើកបាន។

### Step 3: Configure `VitePWA` in `web-admin/vite.config.ts`
```ts
import { VitePWA } from "vite-plugin-pwa"

VitePWA({
  registerType: "autoUpdate",
  strategies: "injectManifest", // រក្សា custom offline map tile caching ក្នុង sw.js
  srcDir: "src",
  filename: "sw.ts", // ឬបម្លែង public/sw.js -> src/sw.ts
  workbox: {
    globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,mjs}"],
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // សម្រាប់ maplibre chunk (~1.1 MB)
    navigateFallback: "/offline.html",
    navigateFallbackDenylist: [/^\/api/, /^\/v1/], // API calls មិនធ្លាក់ទៅ offline.html ទេ
  },
})
```
> [!NOTE]
> ប្រសិនបើជ្រើសរើស `generateSW` (ដូច snippet ខាងដើម) ត្រូវបង្កើន `maximumFileSizeToCacheInBytes` ដល់ `4 * 1024 * 1024` (default របស់ Workbox គឺ `2 MB` ប៉ុន្តែ `maplibre` chunk + worker មានទំហំធំ) និងបន្ថែម `^\/v1` ចូល `navigateFallbackDenylist` ព្រោះ Backend API របស់ Dengler ប្រើ `/v1/...`។

### Step 4: Update `src/main.tsx` Registration
- ប្រើ `registerSW({ immediate: true })` ពី `virtual:pwa-register` ជំនួស `navigator.serviceWorker.register("/sw.js")` ដើម្បីឱ្យ Auto-Update ដំណើរការស្វ័យប្រវត្តិ។

### Step 5: Verification Checklist
1. `npm --prefix web-admin run build` — ពិនិត្យថា `dist/sw.js` និង precache manifest ត្រូវបានបង្កើតដោយគ្មាន error ទំហំ file។
2. `npm --prefix web-admin run preview` — បើកក្នុង Chrome DevTools → **Application → Service Workers** → ចុច **Offline** → Refresh ទំព័រ (ត្រូវតែបើកបានទាំង Offline)។
3. សាកល្បង `fetch('/v1/map-bundle')` ពេល Offline — ត្រូវធ្លាក់ចូល Demo/IndexedDB fallback មិនមែន `/offline.html`។

---

## 5. Offline GPS Tracker & Live Navigation (ប្រើ GPS ពេលគ្មាន Internet)

### តើ GPS ដំណើរការពេលគ្មាន Internet ឬទេ?
- **ដំណើរការបាន ១០០%**: ទូរស័ព្ទ (iOS / Android) និងឧបករណ៍មាន Chip GNSS (GPS / GLONASS / Galileo / BeiDou) ទទួលសញ្ញាផ្កាយរណបដោយផ្ទាល់ មិនចាំបាច់មាន Wi-Fi ឬ Cellular Data ទេ។
- ការប្រើ `getCurrentGpsPosition()` / `watchGpsPosition()` និង `watchDeviceCompass()` (ក្នុង `web-admin/src/lib/gps.ts`) ដំណើរការនៅ Client-side សុទ្ធ (requires HTTPS / installed PWA)។

### អ្វីដែលត្រូវការដើម្បីឱ្យ GPS Tracker ប្រើបានពេញលេញពេល Offline:
1. **App Shell Precached (`VitePWA` / `sw.js`)**:
   - ត្រូវប្រាកដថា `index.html`, MapLibre GL JS + Worker (`**/*.mjs`), `gps.ts`, និង `ExplorerPage` chunks ត្រូវបាន precache ជាស្រេច ដើម្បីឱ្យ User បើក Tracker បានទោះគ្មានសេវា។
2. **Offline Map Tiles & Glyphs (`dengler-map-tiles-v2` + `dengler-glyphs-v1`)**:
   - User Download តំបន់ផែនទីទុកមុនតាម `OfflineMapDialog.tsx` — ពេល Offline ផែនទីនៅតែបង្ហាញផ្លូវ និងទីតាំង GPS របស់ User លើផែនទីបាន។
   - `GeolocateControl` និង `watchGpsPosition` បន្តបង្ហាញចំណុចខៀវ (User Location) + Accuracy Circle + Compass Heading ពេលដើរ ឬជិះម៉ូតូ/ឡាន។
3. **Offline Track & Personal Checkpoints Storage (IndexedDB)**:
   - រក្សាទុកចំណុច GPS Track / Personal Checkpoints (`user-checkpoints.ts` + IndexedDB) ក្នុងឧបករណ៍ពេល Offline និង Sync ទៅ Backend (`/v1/user-checkpoints`) ដោយស្វ័យប្រវត្តិពេលមាន Internet វិញ (`online` event)។
4. **Offline Direct Compass Navigation**:
   - ពេល Offline ដែលមិនអាចហៅ Routing API ខាងក្រៅបាន `ExplorerPage.tsx` (`runDirections`) ប្រើ In-app Direct Compass Navigation + Haversine distance (`geo.ts`) + Voice/Bearing guidance ដោយមិនចាំបាច់មាន Internet។
   - `gps.ts` fallback ពី `enableHighAccuracy: true` (GNSS) ដោយស្វ័យប្រវត្តិ ប្រសិនបើមាន timeout និងប្រើ `watchDeviceCompass()` (`webkitCompassHeading` / `deviceorientationabsolute`) ពេលឈរស្ងៀម។

