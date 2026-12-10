.DEFAULT_GOAL := dev
.PHONY: dev help server web mongo seed import-osm proto test

dev: ## Default: run Go backend (air) + React Web UI (Vite) together with prefixed logs (Ctrl+C stops both)
	@echo "Starting Dengler [server] (air) + [web] (Vite)..."
	@trap 'kill 0' INT TERM EXIT; \
	(cd backend && air -c .air.toml 2>&1 | awk '{printf "\033[36m[server]\033[0m %s\n", $$0; fflush()}') & \
	(cd web-admin && npm run dev 2>&1 | awk '{printf "\033[35m[web]\033[0m    %s\n", $$0; fflush()}') & \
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
