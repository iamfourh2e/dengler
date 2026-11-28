---
name: flutter-offline-map
description: >-
  Guides development of the Dengler Flutter mobile app (Riverpod, flutter_map,
  offline JSON bundle cache, bilingual EN/KM UI, and A2UI/AG-UI catalog-ready
  widgets). Use when scaffolding or modifying files in `mobile/`.
---

# Flutter Offline-First Map Skill (Dengler)

Follow these conventions when building or modifying `mobile/`.

## 1. Core Stack & Offline-First Data Flow

- **State Management:** `flutter_riverpod` (`AsyncNotifier` / `Notifier` providers).
- **Transport:** `dio` over HTTPS/JSON calling `GET /v1/map-bundle` (no Dart gRPC/protobuf codegen in v1). Send `If-None-Match` with the saved `ETag` to handle `304 Not Modified`.
- **Offline Bundle Cache:** Persist the raw `MapBundle` JSON (both `checkpoints` and `safety_zones` + `synced_at` + `etag`) via `path_provider`.
  - **Read Policy:** Load cached bundle immediately on startup (instant render), refresh in background when online, and display a clear banner (`Offline mode · Synced X ago`) when network fetch fails.
- **Client-Side Spatial Operations:** Perform province/category/safety filtering, Haversine distance sorting, and point-in-circle safety zone checks in pure Dart (`lib/core/geo/haversine.dart`) so everything works at <1ms offline.

## 2. Map & Offline Fallback UX

- **Map Engine:** `flutter_map` + `flutter_map_marker_cluster` using env-driven `MAP_TILE_URL` (`--dart-define=MAP_TILE_URL=...`).
- **Safety Zone Rendering:** Render `CircleLayer` polygons with `useRadiusInMeter: true`:
  - `SAFE` (green tint), `CAUTION` (amber tint), `RESTRICTED` (red tint), `EXPIRED_PENDING_REVIEW` (dashed red/amber border + warning chip).
- **Offline Directory Fallback:** Because offline map tile packs are deferred to v2, always maintain a dedicated **List & Emergency Directory** tab (`lib/features/directory/`) that works 100% offline with search, distance sort, safety status badges, and 1-tap `url_launcher` (`tel:`) emergency dialing.
- **Google Sign-In & Offline-First Bookmarks:** Support optional 1-tap `google_sign_in` (`POST /v1/auth/google` returning Bearer JWT stored in `flutter_secure_storage`). Bookmarks work offline locally as a Guest, and automatically merge/sync to `/v1/bookmarks` (`POST /v1/bookmarks:sync`) once signed in with Google.
- **Community Suggest / Report Flow:** Provide a lightweight "Suggest / Report" sheet (`POST /v1/submissions`) allowing travelers/guides to propose a new checkpoint, safety update, or hazard zone with map pin picker and clear confirmation that an authorized reviewer will verify it before publishing.
- **Bilingual EN/KM:** Every `LocalizedText` helper resolves `locale == 'km' && km.isNotEmpty ? km : en`.

## 3. A2UI & AG-UI Catalog-Ready Widget Design

Place reusable domain widgets in `lib/core/catalog/` so they can plug directly into `a2ui_flutter` component catalogs and an AG-UI SSE stream in v2:
- **Stateless & Schema-Driven:** Widgets (`CheckpointCard`, `SafetyZoneAlert`, `SignalCoverageBadge`, `EmergencyContactsCard`) must accept immutable JSON-serializable model props and an `onAction(String action, Map<String, dynamic> args)` callback.
- **Decoupled from Riverpod/Network:** Keep `lib/core/catalog/` widgets free of `WidgetRef` or direct `dio` calls; wire providers only in screen/feature wrappers (`lib/features/`).
- See `.agents/skills/a2ui-agui-ready/references/catalog-contracts.md` for shared cross-platform prop contracts.

## 4. Verification

Before finishing any `mobile/` change, run:
1. `cd mobile && flutter analyze`
2. `cd mobile && flutter test`
