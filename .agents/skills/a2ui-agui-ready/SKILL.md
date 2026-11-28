---
name: a2ui-agui-ready
description: >-
  Guides architectural readiness and future implementation of A2UI (Agent-to-UI
  declarative generative UI) and AG-UI (Agent-User Interaction streaming event
  protocol) across Dengler's Go backend, React web admin, and Flutter mobile app.
  Use when designing agentic UI features, shared component catalogs, SSE agent
  endpoints, or reviewing v1 components for future A2UI/AG-UI compatibility.
---

# A2UI & AG-UI Readiness Skill (Dengler)

This skill keeps Dengler's Go, React, and Flutter layers cleanly aligned with **AG-UI** (Agent ↔ User streaming protocol) and **A2UI** (declarative generative UI protocol) so an AI Tourism & Safety Assistant can be added in v2 without refactoring v1 code.

## 1. Protocol Separation of Concerns

| Protocol | Role in Dengler (v2) | Transport / Format |
| :--- | :--- | :--- |
| **AG-UI** | Session lifecycle, token streaming, tool execution visibility, shared state sync, and human-in-the-loop actions. | HTTP POST → **SSE** (`RunStarted`, `TextMessageContent`, `ToolCallStart/Args/End/Result`, `StateDelta`, `RunFinished`, `RunError`). |
| **A2UI** | Safe, declarative generative UI rendered with native React (`@a2ui/react`) and Flutter (`a2ui_flutter`) widgets from a pre-approved catalog. | Flat declarative JSON payloads (`createSurface`, `updateComponents`, `updateDataModel`, `@path` data bindings, bidirectional `@call` actions). |

## 2. Mandatory Readiness Rules for v1 Code

1. **Strict Component Catalog Boundary (React & Flutter):**
   - Build reusable domain cards/banners in `web-admin/src/components/catalog/` and `mobile/lib/core/catalog/`.
   - Components must be **purely props-driven** (JSON-serializable inputs, typed `onAction` callback) with **zero embedded network calls or global store coupling**.
   - Use identical component names and prop schemas across React and Flutter (defined in [catalog-contracts.md](./references/catalog-contracts.md)).
2. **Tool-Ready Go Services:**
   - Keep `internal/checkpoint`, `internal/safetyzone`, and `internal/mapbundle` service methods decoupled from gRPC/HTTP types so an agent orchestrator can call them directly as deterministic tools (`check_area_safety`, `find_nearby_emergency`, `list_checkpoints`).
3. **Safety-First Agent Guardrail:**
   - An AI agent must **never** invent safety statuses or override `RESTRICTED` / `EXPIRED_PENDING_REVIEW` zones. All safety cards rendered via A2UI must bind directly to verified MongoDB records returned by backend tool calls (`updateDataModel`).

## 3. Future v2 Implementation Blueprint

When enabling the AI Travel & Safety Assistant in v2:
1. **Go Backend (`internal/agent/`):** Add `POST /v1/agent/run` SSE endpoint emitting AG-UI event frames + A2UI surface messages inside tool/UI events, backed by existing domain services.
2. **React Web Admin:** Mount `@ag-ui/client` + `@a2ui/react` renderer mapped to `src/components/catalog/*` (e.g., AI-assisted safety advisory drafting & curator verification prompts).
3. **Flutter Mobile App:** Mount an AG-UI Dart SSE client + `a2ui_flutter` renderer mapped to `lib/core/catalog/*` (e.g., conversational "Is Kampot safe this weekend?" returning native `SafetyZoneAlert`, `CheckpointCard`, and `EmergencyContactsCard` widgets).

## 4. Reference Contracts

Read [catalog-contracts.md](./references/catalog-contracts.md) for the canonical Dengler A2UI component catalog schemas and sample AG-UI + A2UI event payloads.
