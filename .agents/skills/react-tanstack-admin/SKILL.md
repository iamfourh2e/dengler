---
name: react-tanstack-admin
description: >-
  Guides development of the Dengler React + Vite + TypeScript + TanStack
  (Router, Query, Table) + MapLibre web admin portal, including A2UI/AG-UI
  catalog-ready UI component architecture. Use when scaffolding or modifying
  files in `web-admin/`.
---

# React + TanStack Web Admin Skill (Dengler)

Follow these conventions when building or modifying `web-admin/`.

## 1. Core Stack & API Contract

- **Framework & UI System:** Vite + React 19 + TypeScript (strict mode) + **shadcn/ui** initialized with preset `b2D0wqNxT` (`https://ui.shadcn.com/create?preset=b2D0wqNxT&template=vite`, Tailwind CSS + Radix primitives). Use shadcn/ui primitives (`Card`, `Badge`, `Button`, `Dialog`, `Sheet`, `DataTable`, `Sidebar`, `Form`) consistently across all admin views and A2UI catalog components.
- **TanStack Suite:**
  - `@tanstack/react-router` — typed route definitions + `beforeLoad` auth guard redirecting unauthenticated users to `/login`.
  - `@tanstack/react-query` — all server state, centralized query-key factories (`queryKeys.checkpoints.list(filters)`), and cache invalidation on mutations.
  - `@tanstack/react-table` — sortable, filterable admin tables for Checkpoints and Safety Zones.
- **Map:** `maplibre-gl` with env-driven `VITE_MAP_TILE_URL` (pin picker for checkpoints; 1-click center + `radius_m` circle editor for safety zones).
- **Typed API Client:** Generate TypeScript types from `backend/gen/openapi/` via `openapi-typescript`. All fetch calls must send `credentials: 'include'` for `HttpOnly` cookie auth and never store tokens in `localStorage`.

## 2. Domain UI Rules

- **Bilingual Inputs:** Every localized field renders `EN` (required) and `KM` (optional) inputs side by side (`LocalizedInput` component).
- **Safety Status Badges:** Use consistent color tokens:
  - `SAFE` → Green
  - `CAUTION` → Amber
  - `RESTRICTED` → Red
  - `EXPIRED_PENDING_REVIEW` → Dashed Red/Amber with explicit "Re-verify Now" CTA.
- **Verification & Approval Queue:** Provide a 1-click "Mark Verified Today" button (`POST /v1/checkpoints/{id}:verify`, `POST /v1/safety-zones/{id}:verify`) and a dedicated `/approvals` Approval Queue (`APPROVER` / `ADMIN`) with pending badge count, MapLibre preview of proposed pin/zone, optional edit-before-approve, and **Approve & Publish** / **Reject** actions.
- **Partial Updates:** When submitting `PATCH` forms, construct `update_mask` from only dirty form fields so unmodified fields are never overwritten.

## 3. A2UI & AG-UI Catalog-Ready Component Design

Structure reusable domain UI components under `src/components/catalog/` so they can be registered directly into an `@a2ui/react` component catalog and driven by `@ag-ui/client` streams in v2:
- **Pure & Props-Driven:** Catalog components (`CheckpointCard`, `SafetyZoneAlert`, `SignalCoverageBadge`, `EmergencyContactsCard`, `VerificationPromptCard`) must receive all data via plain JSON-serializable props and emit user actions via typed callbacks (`onAction(name, payload)`).
- **No Hidden Fetching:** Never call `useQuery` or `useMutation` directly inside `src/components/catalog/` components—keep data fetching in route/feature container components (`src/features/`).
- See `.agents/skills/a2ui-agui-ready/references/catalog-contracts.md` for canonical prop schemas.

## 4. Verification

Before finishing any `web-admin/` change, run:
1. `cd web-admin && npm run typecheck`
2. `cd web-admin && npm run lint`
3. `cd web-admin && npm run build`
