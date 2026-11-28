# Dengler A2UI Component Catalog & AG-UI Event Contracts (v2 Blueprint)

This reference defines the shared declarative UI catalog contracts that `web-admin/src/components/catalog/` (React) and `mobile/lib/core/catalog/` (Flutter) must match so v1 components plug seamlessly into `@a2ui/react` and `a2ui_flutter`.

---

## 1. Canonical A2UI Component Catalog

| Catalog Component ID | Purpose | Required Props (JSON-Serializable) | Emitted Actions (`@call`) |
| :--- | :--- | :--- | :--- |
| `CheckpointCard` | Displays a tourism/outdoor checkpoint summary with safety status. | `id`, `name: {en, km}`, `province`, `category`, `safetyLevel`, `isStale`, `lastVerifiedAt`, `distanceM?`, `photoUrl?` | `open_checkpoint({ id })`, `navigate_to({ lat, lng })` |
| `SafetyZoneAlert` | High-visibility warning banner for `CAUTION`, `RESTRICTED`, or `EXPIRED_PENDING_REVIEW` zones. | `id`, `name: {en, km}`, `level`, `reviewState`, `reason: {en, km}`, `validUntil?` | `focus_zone({ id })` |
| `SignalCoverageBadge` | Shows Cambodian carrier signal ratings. | `smart`, `cellcard`, `metfone` (`NONE` \| `WEAK` \| `GOOD`) | *(none)* |
| `EmergencyContactsCard` | One-tap emergency directory for a checkpoint or province. | `contacts: [{ label: {en, km}, phone, type }]` | `dial_phone({ phone })` |
| `VerificationPromptCard` | *(Admin Web)* Human-in-the-loop card prompting a curator to confirm/update a stale safety record. | `entityType`, `entityId`, `currentLevel`, `lastVerifiedAt`, `proposedSummary` | `verify_entity({ entityType, entityId, level })`, `dismiss()` |

---

## 2. Sample AG-UI SSE Stream + A2UI Surface Payload

When a traveler asks *"Is Bokor / Popokvil safe right now?"*, the future Go `POST /v1/agent/run` SSE endpoint streams:

```json
{"type":"RunStarted","threadId":"thr_01","runId":"run_01"}
{"type":"ToolCallStart","toolCallId":"tc_1","toolName":"check_area_safety"}
{"type":"ToolCallArgs","toolCallId":"tc_1","delta":"{\"province\":\"KAMPOT\",\"query\":\"Popokvil\"}"}
{"type":"ToolCallEnd","toolCallId":"tc_1"}
{"type":"ToolCallResult","toolCallId":"tc_1","content":"{\"checkpointId\":\"cp_1\",\"safetyLevel\":\"CAUTION\"}"}
{"type":"TextMessageStart","messageId":"msg_1","role":"assistant"}
{"type":"TextMessageContent","messageId":"msg_1","delta":"Popokvil Waterfall is currently marked CAUTION due to slippery basalt rocks."}
{"type":"TextMessageEnd","messageId":"msg_1"}
{"type":"Custom","name":"a2ui","value":{"createSurface":{"surfaceId":"safety_brief_1"}}}
{"type":"Custom","name":"a2ui","value":{"updateComponents":{"surfaceId":"safety_brief_1","components":[{"id":"c1","type":"CheckpointCard","props":{"id":"@cp.id","name":"@cp.name","province":"@cp.province","category":"@cp.category","safetyLevel":"@cp.safetyLevel","isStale":"@cp.isStale","lastVerifiedAt":"@cp.lastVerifiedAt"}},{"id":"c2","type":"EmergencyContactsCard","props":{"contacts":"@cp.emergencyContacts"}}]}}}
{"type":"Custom","name":"a2ui","value":{"updateDataModel":{"surfaceId":"safety_brief_1","data":{"cp":{"id":"cp_1","name":{"en":"Popokvil Waterfall","km":"ទឹកជ្រោះពពកវិល"},"province":"KAMPOT","category":"ATTRACTION","safetyLevel":"CAUTION","isStale":false,"lastVerifiedAt":"2026-11-20T08:00:00Z","emergencyContacts":[{"label":{"en":"Bokor Park Ranger","km":"ឧទ្យានុរក្សបូកគោ"},"phone":"+855-12-000-000","type":"RANGER"}]}}}}}
{"type":"RunFinished","threadId":"thr_01","runId":"run_01"}
```

---

## 3. Rules for Component Authors
1. Every catalog component in React and Flutter must render cleanly with **mock JSON fixtures** in unit/widget tests without any network or router provider.
2. Never pass raw HTML or arbitrary executable expressions into catalog props.
3. All localized text props use `{ en: string, km?: string }` with automatic fallback to `en`.
