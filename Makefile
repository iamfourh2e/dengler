.DEFAULT_GOAL := dev
.PHONY: dev dev-emulator emulator help server web mongo seed import-osm proto test

dev: ## Default: run Go backend (air) + React Web UI (Vite) together with prefixed logs (Ctrl+C stops both)
	@echo "Starting Dengler [server] (air) + [web] (Vite)..."
	@trap 'kill 0' INT TERM EXIT; \
	(cd backend && air -c .air.toml 2>&1 | awk '{printf "\033[36m[server]\033[0m %s\n", $$0; fflush()}') & \
	(cd web-admin && npm run dev 2>&1 | awk '{printf "\033[35m[web]\033[0m    %s\n", $$0; fflush()}') & \
	wait

emulator: ## Start Firebase Auth Emulator (port 9099) + Emulator UI (http://127.0.0.1:4000)
	@if command -v firebase >/dev/null 2>&1; then \
		firebase emulators:start --only auth; \
	else \
		npx --yes firebase-tools emulators:start --only auth; \
	fi

dev-emulator: ## Run Firebase Auth Emulator + Go backend + React Web UI wired together for local auth testing
	@echo "Starting Dengler [firebase] (9099/4000) + [server] (air) + [web] (Vite)..."
	@trap 'kill 0' INT TERM EXIT; \
	(if command -v firebase >/dev/null 2>&1; then firebase emulators:start --only auth; else npx --yes firebase-tools emulators:start --only auth; fi 2>&1 | awk '{printf "\033[33m[firebase]\033[0m %s\n", $$0; fflush()}') & \
	(cd backend && FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_PROJECT_ID=dengler-fc2a8 air -c .air.toml 2>&1 | awk '{printf "\033[36m[server]\033[0m   %s\n", $$0; fflush()}') & \
	(cd web-admin && VITE_FIREBASE_AUTH_EMULATOR_HOST=http://127.0.0.1:9099 npm run dev 2>&1 | awk '{printf "\033[35m[web]\033[0m      %s\n", $$0; fflush()}') & \
	wait

server: ## Run Go gRPC + HTTP Gateway server with air live-reload
	cd backend && air -c .air.toml

web: ## Run React + Vite + shadcn/ui web app
	cd web-admin && npm run dev

mongo: ## Start local MongoDB 7 via Docker Compose
	docker compose --profile local-mongo up -d mongo

seed: ## Seed Cambodia checkpoints, safety zones, submissions, and Admin/Approver accounts
	cd backend && go run ./cmd/seed

import-osm: ## Import Cambodia POIs from OpenStreetMap Overpass API (100% free)
	cd backend && go run ./cmd/import-osm

proto: ## Lint and regenerate Protobuf, gRPC, gRPC-Gateway, and OpenAPI specs
	cd backend && buf lint && buf generate

test: ## Run Go vet/tests (-race) and Web typecheck/build
	cd backend && go vet ./... && go test -race ./...
	cd web-admin && npm run typecheck && npm run build

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
