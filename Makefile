SHELL := /bin/sh
COMPOSE := docker compose

.PHONY: up down build restart logs ps test lint migrate seed smoke-ai create-admin export-data import-data local-vision segmenter rehearse rehearse-test rehearse-down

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

seed: ## Load the material catalogue (the api also does this on start; missing entries only)
	$(COMPOSE) run --rm api python -c "from app.db.session import SessionLocal; from app.services.catalogue import seed_materials; s = SessionLocal(); print(seed_materials(s), 'materials added')"

segmenter: ## Start the segmentation service (SAM) here and point the api at it, for "Outline with help"
	SEGMENTER_URL=http://segmenter:8800 SEGMENTER_TOKEN=dev-segmenter-token $(COMPOSE) --profile segmenter up -d --build segmenter api worker
	@echo "Outline with help is on. The first click on a photo takes a few seconds while the model reads it."

local-vision: ## Start a local vision model (Qwen3-VL 4B instruct, CPU) for testing; prints the settings to use
	$(COMPOSE) --profile local-vision up -d ollama
	$(COMPOSE) --profile local-vision exec ollama ollama pull qwen3-vl:4b-instruct
	@echo "Now start the stack with these set (a root .env file works):"
	@echo "  AI_VISION_PROVIDER=openai_compat AI_VISION_BASE_URL=http://ollama:11434/v1"
	@echo "  AI_VISION_MODEL=qwen3-vl:4b-instruct AI_VISION_TIMEOUT_SECONDS=900 AI_VISION_SEND_LONG_SIDE=640"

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

rehearse: ## The production setup on this computer (http://localhost:8088); see docs/deployment.md
	./infra/rehearse.sh up

rehearse-test: ## Rehearsal checks: good release, broken release rolls back, manual rollback
	./infra/rehearse.sh release-test

rehearse-down: ## Stop the rehearsal (its data stays; delete it with infra/rehearse.sh purge)
	./infra/rehearse.sh down
