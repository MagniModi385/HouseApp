#!/usr/bin/env bash
# A rehearsal of the real machine on this computer: the production images, Caddy with HTTPS,
# the deploy / rollback / backup / restore scripts, all against throw-away data. It runs beside the
# development stack (other ports, other volumes) and never touches it.
#
#   infra/rehearse.sh up            build the images and deploy them (first run takes a few minutes)
#   infra/rehearse.sh status        what is running, and where to open it
#   infra/rehearse.sh e2e           the browser test of the whole flow against it
#   infra/rehearse.sh drill         a backup, then a restore into a scratch database
#   infra/rehearse.sh release-test  a good release, a broken release (must roll back by itself), a manual rollback
#   infra/rehearse.sh down          stop it (data stays)       infra/rehearse.sh purge   stop it and delete its data
#
# Open:  http://localhost:8088   (or https://localhost:8443, a self-made certificate: the browser warns once)
set -euo pipefail
# a Windows-style path when there is one (Docker Desktop wants D:/..., not /d/...)
repo="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
export APP_DIR="$repo/.rehearsal/app"
export COMPOSE_FILES="$APP_DIR/docker-compose.prod.yml $APP_DIR/docker-compose.rehearsal.yml"
export COMPOSE_PROJECT_NAME=houseapp-rehearsal
export MSYS_NO_PATHCONV=1
scripts="$repo/infra/app-box/scripts"
say() { printf '\n== %s\n' "$*"; }

prepare() {
  mkdir -p "$APP_DIR"
  cp "$repo/infra/app-box/docker-compose.prod.yml" "$repo/infra/app-box/docker-compose.rehearsal.yml" "$APP_DIR/"
  if [ ! -f "$APP_DIR/.env" ]; then
    local pw jwt s3key s3sec
    pw="$(openssl rand -hex 16)"; jwt="$(openssl rand -hex 32)"; s3key="rehearsal"; s3sec="$(openssl rand -hex 16)"
    {
      echo "BACKEND_IMAGE=houseapp-backend"
      echo "WEB_IMAGE=houseapp-web"
      echo "SITE_ADDRESS=localhost, http://localhost"
      echo "TLS_MODE=internal"
      echo "HTTP_PORT=8088"
      echo "HTTPS_PORT=8443"
      echo "VOLUME_PREFIX=houseapp_rehearsal"
      echo "CSP_IMG_EXTRA=http://localhost:9100"
      echo "APP_ENV=production"
      echo "LOG_LEVEL=INFO"
      echo "DB_PASSWORD=$pw"
      echo "DATABASE_URL=postgresql+psycopg://houseapp:$pw@db:5432/houseapp"
      echo "JWT_SECRET=$jwt"
      echo "S3_ENDPOINT_URL=http://s3:9000"
      echo "S3_PUBLIC_ENDPOINT_URL=http://localhost:9100"
      echo "S3_BUCKET=houseapp-rehearsal"
      echo "S3_REGION=us-east-1"
      echo "S3_ACCESS_KEY=$s3key"
      echo "S3_SECRET_KEY=$s3sec"
      echo "SEGMENTER_URL=http://host.docker.internal:8800"
      echo "SEGMENTER_TOKEN=dev-segmenter-token"
      echo "BACKUP_S3_URI="
      if [ "${REHEARSAL_REAL_AI:-0}" = 1 ] && grep -q '^AI_VISION_API_KEY=.' "$repo/backend/.env" 2>/dev/null; then
        # the real photo check (Groq, ADR-003): the key is copied from the git-ignored backend/.env
        echo "AI_VISION_PROVIDER=openai_compat"
        echo "AI_VISION_BASE_URL=https://api.groq.com/openai/v1"
        echo "AI_VISION_MODEL=qwen/qwen3.8-27b"
        echo "AI_VISION_IMAGE_FIRST=true"
        echo "AI_VISION_TIMEOUT_SECONDS=120"
        grep -E '^AI_VISION_API_KEY=' "$repo/backend/.env"
      else
        # production refuses the fake photo check, so the rehearsal runs as "staging" (all else the same)
        echo "AI_VISION_PROVIDER=fake"
        echo "COOKIE_SECURE=true"
      fi
    } > "$APP_DIR/.env"
    chmod 600 "$APP_DIR/.env" 2>/dev/null || true
    if grep -q '^AI_VISION_PROVIDER=fake' "$APP_DIR/.env"; then
      sed -i 's/^APP_ENV=production/APP_ENV=staging/' "$APP_DIR/.env"
      echo "note: the rehearsal uses the fake photo check (APP_ENV=staging, secure cookies on). REHEARSAL_REAL_AI=1 uses Groq instead."
    fi
  fi
}

build() {
  local tag="${1:-r1}"
  say "building the backend image (production: no test tools) as :$tag"
  docker build -q -t "houseapp-backend:$tag" "$repo/backend" >/dev/null
  say "building the web image (the app inside Caddy) as :$tag"
  docker build -q -f "$repo/infra/app-box/web.Dockerfile" -t "houseapp-web:$tag" "$repo" >/dev/null
  docker image ls --format '  {{.Repository}}:{{.Tag}}  {{.Size}}' | grep -E "houseapp-(backend|web):$tag"
}

deploy() { SKIP_SECRETS=1 SKIP_PULL=1 "$scripts/deploy.sh" "$1"; }

cmd="${1:-help}"; shift || true
case "$cmd" in
  up)
    prepare
    tag="${1:-r1}"
    docker image inspect "houseapp-backend:$tag" >/dev/null 2>&1 && docker image inspect "houseapp-web:$tag" >/dev/null 2>&1 && [ "${REBUILD:-0}" != 1 ] || build "$tag"
    say "deploying :$tag"
    deploy "$tag"
    "$0" status ;;
  build) build "${1:-r1}" ;;
  deploy) prepare; deploy "${1:?tag}" ;;
  status)
    TAG="$(cat "$APP_DIR/state/current_tag" 2>/dev/null || echo none)"; export TAG
    docker compose -f "$APP_DIR/docker-compose.prod.yml" -f "$APP_DIR/docker-compose.rehearsal.yml" --env-file "$APP_DIR/.env" ps --format 'table {{.Service}}\t{{.Image}}\t{{.Status}}'
    echo; echo "release: $(cat "$APP_DIR/state/current_tag" 2>/dev/null || echo none)   (previous: $(cat "$APP_DIR/state/previous_tag" 2>/dev/null || echo none))"
    echo "open: http://localhost:8088    https://localhost:8443 (certificate made by Caddy itself)" ;;
  e2e)
    : "${E2E_PHOTO:?set E2E_PHOTO to a house photo (at least 720 x 1000 px)}"
    ( cd "$repo/e2e" && E2E_BASE="${E2E_BASE:-http://localhost:8088}" E2E_CHANNEL="${E2E_CHANNEL:-msedge}" node "${1:-choose-materials.mjs}" ) ;;
  drill)
    . "$scripts/common.sh"
    file="$("$scripts/backup.sh" drill | tail -1)"
    IMAGE="houseapp-backend:$(cat "$APP_DIR/state/current_tag")" "$scripts/restore-drill.sh" "$file" ;;
  release-test) "$repo/infra/rehearse-release-test.sh" ;;
  down) docker compose -f "$APP_DIR/docker-compose.prod.yml" -f "$APP_DIR/docker-compose.rehearsal.yml" --env-file "$APP_DIR/.env" down ;;
  purge)
    docker compose -f "$APP_DIR/docker-compose.prod.yml" -f "$APP_DIR/docker-compose.rehearsal.yml" --env-file "$APP_DIR/.env" down -v 2>/dev/null || true
    rm -rf "$repo/.rehearsal"; echo "the rehearsal and its data are gone" ;;
  *) sed -n 2,14p "$0" ;;
esac
