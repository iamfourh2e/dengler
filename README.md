# Dengler — Cambodia Tourism & Outdoor Safety Checkpoint Map

Interactive tourism checkpoint & outdoor safety map for Cambodia, built with:
- **Backend (`backend/`):** Go gRPC + Loopback `gRPC-Gateway` + Buf/Protobuf + MongoDB 7 (`2dsphere` geospatial indexes), Firebase Admin SDK (Google Sign-In), fail-closed safety zones (`EXPIRED_PENDING_REVIEW`), Maker-Checker Submission Approval Queue, and `ETag`/`304` offline map bundle delivery.
- **Web Explorer & Admin (`web-admin/`):** React + Vite + TypeScript + shadcn/ui + TanStack (Router, Query, Table) + MapLibre GL (GPU WebGL clustering + Street/Satellite toggle), bilingual `EN / ខ្មែរ` UI, cloud-synced bookmarks, 1-tap crowd verification, and A2UI/AG-UI catalog-ready components.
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

- **Public Explorer Map:** http://localhost:5173
- **Admin / Reviewer Portal:** http://localhost:5173/admin/approvals
- **API Health Check:** http://localhost:8080/healthz

---

## Common Commands

| Command | Description |
| :--- | :--- |
| `make` or `make dev` | Run Go backend (`air`) + Web UI (`Vite`) together with prefixed logs |
| `make server` | Run Go backend only with `air` live-reload |
| `make web` | Run React + Vite web app only |
| `make mongo` | Start MongoDB 7 container via Docker Compose |
| `make seed` | Seed Admin/Approver accounts and Cambodia sample data |
| `make proto` | Lint & regenerate Protobuf, gRPC, gRPC-Gateway, and OpenAPI specs |
| `make test` | Run `go vet`, `go test -race ./...`, `tsc --noEmit`, and `vite build` |

---

## Documentation
- Architecture & EGM-Reviewed Design Plan: [docs/DESIGN.md](./docs/DESIGN.md)
- A2UI & AG-UI Component Catalog Blueprint: [.agents/skills/a2ui-agui-ready/references/catalog-contracts.md](./.agents/skills/a2ui-agui-ready/references/catalog-contracts.md)
