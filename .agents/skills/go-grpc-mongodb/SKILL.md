---
name: go-grpc-mongodb
description: >-
  Guides development of the Dengler Go gRPC + gRPC-Gateway + MongoDB backend
  following iamfourh2e/backend-go-skill conventions (Buf/Proto, Repository-Service
  pattern, interceptors, 2dsphere geo indexes, and AG-UI/A2UI-ready service design).
  Use when creating or modifying backend Go modules, .proto contracts, MongoDB
  repositories, auth interceptors, or tests in `backend/`.
---

# Go gRPC + MongoDB Backend Skill (Dengler)

Follow these exact conventions when working in `backend/` (aligned with `iamfourh2e/backend-go-skill` and `docs/DESIGN.md`).

## 1. Architecture & Module Layout

Every domain module under `backend/internal/<module>/` strictly follows the **Repository-Service** pattern:
- `model.go` — MongoDB BSON structs + domain validation helpers.
- `repository.go` — Interface + `mongo-driver/v2` implementation (no business logic).
- `service.go` — Business rules, validation, slug generation, fail-closed safety derivation, and proto mapping.
- `handler.go` — Thin gRPC server adapter delegating to `service.go` and mapping errors to `google.golang.org/grpc/status`.

## 2. Protobuf, Buf & Loopback gRPC-Gateway Rules

1. Define all contracts under `backend/proto/dengler/v1/` with `*_UNSPECIFIED = 0` on every enum.
2. Run `buf lint && buf generate` after any `.proto` edit. `buf.gen.yaml` generates:
   - Go protobuf & gRPC stubs (`backend/gen/go/`)
   - `gRPC-Gateway` HTTP handlers (`google.api.http` annotations)
   - `OpenAPI v2` JSON (`backend/gen/openapi/`) for `web-admin` TypeScript codegen.
3. **CRITICAL — Loopback Dialing Only:** In `cmd/server/main.go`, register `gRPC-Gateway` using `Register*HandlerFromEndpoint` dialing `127.0.0.1:50051`. **Never** use in-process `Register*HandlerServer`, which bypasses gRPC interceptors.
4. **Partial Updates:** Every `PATCH` RPC must accept `google.protobuf.FieldMask` (`update_mask`) so proto3 zero-values never overwrite stored fields.

## 3. MongoDB (`mongo-driver/v2`) Conventions

- Use GeoJSON `[longitude, latitude]` order everywhere.
- Bootstrap compound indexes on startup in `internal/db/indexes.go`:
  - `checkpoints`: `{ deleted_at: 1, is_published: 1, location: "2dsphere" }`, `{ deleted_at: 1, is_published: 1, province: 1, category: 1, "safety.status": 1 }`, and partial unique `{ slug: 1 }` where `deleted_at: null`.
  - `safety_zones`: `{ deleted_at: 1, is_active: 1, center: "2dsphere" }` and `{ deleted_at: 1, is_active: 1, province: 1, level: 1, valid_until: 1 }`.
  - `submissions`: `{ status: 1, created_at: -1 }` and `{ target_id: 1, status: 1 }`.
  - `sessions`: TTL index on `expires_at`.
- **Soft Deletes Only:** Set `deleted_at = now` on delete; always filter `deleted_at: null` on reads.
- **Fail-Closed Safety Zones:** Never hide expired `RESTRICTED`/`CAUTION` zones. Compute `review_state = EXPIRED_PENDING_REVIEW` and `is_stale = true` in the service layer when `valid_until < now`.
- **Maker-Checker Submissions:** Public `POST /v1/submissions` is rate-limited (5/hr per IP) and stored as `PENDING` (never shown in `GetMapBundle`). `ApproveSubmission` (`APPROVER` / `ADMIN`) must use a conditional `status == "PENDING"` update to prevent duplicate publishing on concurrent clicks.

## 4. Interceptors, Auth & Media

- Chain unary interceptors in order: `Recovery` → `slog Request Logger` → `JWT + MongoDB Session Auth`.
- Accept auth from either `HttpOnly` cookie (web admin, forwarded via `runtime.WithMetadata`) or `Authorization: Bearer <jwt>` header (Flutter mobile).
- Support both email/password (`argon2id`, rate-limited 5 attempts / 15 min) and **Google Sign-In** (`POST /v1/auth/google` verifying Google `id_token` via `google.golang.org/api/idtoken`, upserting `role: "USER"`).
- Support `BookmarkService` (`bookmarks` collection with unique `{ user_id: 1, checkpoint_id: 1 }`) including `SyncBookmarks` to merge local guest bookmarks on first sign-in.
- Media uploads (`POST /v1/media`) use a pluggable `MediaStorage` interface (Local volume in dev, Cloudflare R2/S3 in prod), sniffing MIME magic bytes (`image/jpeg`, `image/png`, `image/webp`) with a 5 MB hard cap.

## 5. AG-UI & A2UI Future-Readiness Rules

Keep domain services (`checkpoint`, `safetyzone`, `mapbundle`) **transport-agnostic** (accept plain Go structs / context, return domain structs) so a future `internal/agent/` SSE handler can:
- Wrap read services directly as deterministic LLM tools (e.g., `check_area_safety`, `find_nearby_emergency`).
- Stream **AG-UI** JSON events (`RunStarted`, `TextMessageContent`, `ToolCallStart/End`, `RunFinished`) over HTTP SSE (`POST /v1/agent/run`).
- Emit **A2UI** declarative surface payloads (`createSurface`, `updateComponents`, `updateDataModel`) referencing Dengler's native component catalog.

## 6. New Module Checklist & Verification

1. Add `.proto` in `backend/proto/dengler/v1/` and run `buf lint && buf generate`.
2. Implement `model.go`, `repository.go`, `service.go`, `handler.go` in `backend/internal/<module>/`.
3. Register gRPC service and loopback gateway handler in `cmd/server/main.go`.
4. Add unit + integration tests (assert `401 Unauthorized` on every mutating HTTP route).
5. Verify with: `cd backend && go vet ./... && go test -race ./...`
