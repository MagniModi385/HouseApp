SHELL := /bin/sh
COMPOSE := docker compose

.PHONY: up down build restart logs ps test lint migrate seed smoke-ai create-admin export-data import-data

up: ## Start the local stack (api, worker, db, s3, web)
	$(COMPOSE) up --build -d

down: ## Stop and remove containers
	$(COMPOSE) down

build: ## Build the backend image
	$(COMPOSE) build

restart:
	$(COMPOSE) restart api worker

logs: ## Follow api and worker logs
	$(COMPOSE) logs -f api worker

ps:
	$(COMPOSE) ps

test: ## Run backend and frontend tests
	$(COMPOSE) run --rm api sh -c "alembic upgrade head && pytest -q"
	$(COMPOSE) run --rm --no-deps web sh -c "npm install --include=dev && npm test"

lint: ## Run ruff and frontend lint/typecheck
	$(COMPOSE) run --rm api ruff check app
	$(COMPOSE) run --rm api ruff format --check app
	$(COMPOSE) run --rm --no-deps web sh -c "npm install --include=dev && npm run lint && npm run typecheck"

migrate: ## Apply database migrations
	$(COMPOSE) run --rm api alembic upgrade head

seed: ## Seed data (arrives in Phase 6, P6.1)
	@echo "No seed data yet: the material catalogue arrives in Phase 6 (P6.1)."

smoke-ai: ## Real AI provider smoke test (arrives with providers; see spikes/)
	@echo "AI provider smoke is not wired yet; Phase 0 spikes live in spikes/."

create-admin: ## Make an existing account an administrator: make create-admin EMAIL=you@example.com
	@test -n "$(EMAIL)" || (echo "Usage: make create-admin EMAIL=you@example.com" && exit 1)
	$(COMPOSE) run --rm api python -m app.cli create-admin $(EMAIL)

export-data: ## Save the database (SQL) and the stored files to backups/
	./scripts/export-data.sh

import-data: ## Restore saved data: make import-data DB=backups/houseapp-db-....sql.gz [FILES=backups/houseapp-files-....tgz]
	@test -n "$(DB)" || (echo "Usage: make import-data DB=<db .sql.gz> [FILES=<files .tgz>]" && exit 1)
	./scripts/import-data.sh $(DB) $(FILES)
