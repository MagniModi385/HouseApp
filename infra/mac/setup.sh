#!/usr/bin/env bash
# Hosts HouseApp on a Mac (Docker Desktop must be running), for use on the home network.
# Everything lives in its own Docker project ("houseapp-mac") with its own volumes and ports, so it
# never touches other Docker projects on the machine.
#
#   infra/mac/setup.sh up           build the images and start everything (first run: 10 to 20 minutes)
#   infra/mac/setup.sh status       what is running and where to open it
#   infra/mac/setup.sh update       rebuild from the files in this folder and switch to the new build
#   infra/mac/setup.sh rollback     go back to the build before this one
#   infra/mac/setup.sh admin <email>  make an existing account an administrator
#   infra/mac/setup.sh backup       a database dump into ../run/app/backups
#   infra/mac/setup.sh logs [service]   follow the logs (api, worker, caddy, db, s3, segmenter)
#   infra/mac/setup.sh down         stop it (data stays)      infra/mac/setup.sh purge   stop it and delete its data
#
# Open:  http://<this Mac's address>:8088     (the address is printed by "status")
set -euo pipefail
export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
run="${HOUSEAPP_RUN_DIR:-$(cd "$repo/.." && pwd)/run}"
export APP_DIR="$run/app"
export COMPOSE_FILES="$APP_DIR/docker-compose.prod.yml $APP_DIR/docker-compose.mac.yml"
export COMPOSE_PROJECT_NAME=houseapp-mac
scripts="$repo/infra/app-box/scripts"
say() { printf '\n== %s\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

command -v docker >/dev/null || die "Docker is not installed (Docker Desktop)"
docker info >/dev/null 2>&1 || die "Docker Desktop is not running: open it and wait until it says it is running"

lan_ip() {
  if [ -n "${HOST_IP:-}" ]; then echo "$HOST_IP"; return; fi
  ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || die "no network address found; set HOST_IP=..."
}

# set KEY=value in the env file (replacing an earlier line)
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  grep -v "^${key}=" "$APP_DIR/.env" > "$tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  cat "$tmp" > "$APP_DIR/.env"; rm -f "$tmp"
}

prepare() {
  mkdir -p "$APP_DIR"
  cp "$repo/infra/app-box/docker-compose.prod.yml" "$repo/infra/mac/docker-compose.mac.yml" "$APP_DIR/"
  if [ ! -f "$APP_DIR/.env" ]; then
    local pw
    pw="$(openssl rand -hex 16)"
    umask 077
    {
      echo "BACKEND_IMAGE=houseapp-mac-backend"
      echo "WEB_IMAGE=houseapp-mac-web"
      echo "SEGMENTER_IMAGE=houseapp-mac-segmenter"
      echo "TLS_MODE=auto"
      echo "HTTP_PORT=8088"
      echo "HTTPS_PORT=8443"
      echo "S3_PORT=9100"
      echo "VOLUME_PREFIX=houseapp_mac"
      # on a home network the page is plain http, so the sign-in cookie cannot be the "secure only" kind
      echo "APP_ENV=staging"
      echo "COOKIE_SECURE=false"
      echo "LOG_LEVEL=INFO"
      echo "DB_PASSWORD=$pw"
      echo "DATABASE_URL=postgresql+psycopg://houseapp:$pw@db:5432/houseapp"
      echo "JWT_SECRET=$(openssl rand -hex 32)"
      echo "S3_ENDPOINT_URL=http://s3:9000"
      echo "S3_BUCKET=houseapp"
      echo "S3_REGION=us-east-1"
      echo "S3_ACCESS_KEY=houseapp"
      echo "S3_SECRET_KEY=$(openssl rand -hex 16)"
      echo "SEGMENTER_URL=http://segmenter:8800"
      echo "SEGMENTER_TOKEN=$(openssl rand -hex 24)"
      echo "BACKUP_S3_URI="
      # The automatic photo check. "fake" accepts every photo. For the real one, add these lines and run "update":
      #   AI_VISION_PROVIDER=openai_compat  AI_VISION_BASE_URL=https://api.groq.com/openai/v1
      #   AI_VISION_MODEL=qwen/qwen3.8-27b  AI_VISION_IMAGE_FIRST=true  AI_VISION_TIMEOUT_SECONDS=120  AI_VISION_API_KEY=<your key>
      echo "AI_VISION_PROVIDER=fake"
    } > "$APP_DIR/.env"
  fi
  # the address can change (DHCP): keep the links to the photo storage in step with it
  local ip; ip="$(lan_ip)"
  set_env SITE_ADDRESS "http://$ip"
  set_env S3_PUBLIC_ENDPOINT_URL "http://$ip:$(grep '^S3_PORT=' "$APP_DIR/.env" | cut -d= -f2)"
  set_env CSP_IMG_EXTRA "http://$ip:$(grep '^S3_PORT=' "$APP_DIR/.env" | cut -d= -f2)"
  set_env PUBLIC_IP "$ip"
}

new_tag() { echo "m$(date +%Y%m%d%H%M)"; }

build() {
  local tag="$1"
  say "building the backend as :$tag"
  docker build -q -t "houseapp-mac-backend:$tag" "$repo/backend" >/dev/null
  say "building the web app as :$tag"
  docker build -q -f "$repo/infra/app-box/web.Dockerfile" -t "houseapp-mac-web:$tag" "$repo" >/dev/null
  if ! docker image inspect "houseapp-mac-segmenter:$tag" >/dev/null 2>&1; then
    say "building the segmentation service as :$tag (the largest build: it includes PyTorch)"
    docker build -q -t "houseapp-mac-segmenter:$tag" "$repo/segmenter" >/dev/null
  fi
}

deploy() {
  SKIP_SECRETS=1 SKIP_PULL=1 PUBLIC_CHECK_URL="http://127.0.0.1:$(grep '^HTTP_PORT=' "$APP_DIR/.env" | cut -d= -f2)/ready" "$scripts/deploy.sh" "$1"
}

status() {
  local tag; tag="$(cat "$APP_DIR/state/current_tag" 2>/dev/null || echo none)"
  TAG="$tag" docker compose -f "$APP_DIR/docker-compose.prod.yml" -f "$APP_DIR/docker-compose.mac.yml" --env-file "$APP_DIR/.env" ps --format 'table {{.Service}}\t{{.Image}}\t{{.Status}}'
  echo; echo "build: $tag   (previous: $(cat "$APP_DIR/state/previous_tag" 2>/dev/null || echo none))"
  echo "open:  http://$(grep '^PUBLIC_IP=' "$APP_DIR/.env" | cut -d= -f2):$(grep '^HTTP_PORT=' "$APP_DIR/.env" | cut -d= -f2)"
}

dcm() {
  local tag; tag="$(cat "$APP_DIR/state/current_tag" 2>/dev/null || echo none)"
  TAG="$tag" docker compose -f "$APP_DIR/docker-compose.prod.yml" -f "$APP_DIR/docker-compose.mac.yml" --env-file "$APP_DIR/.env" "$@"
}

cmd="${1:-help}"; shift || true
case "$cmd" in
  up|update)
    prepare
    tag="$(new_tag)"
    build "$tag"
    say "starting :$tag"
    deploy "$tag"
    status ;;
  status) status ;;
  rollback) "$scripts/rollback.sh"; status ;;
  admin) dcm exec -T api python -m app.cli create-admin "${1:?usage: setup.sh admin <email>}" ;;
  backup) "$scripts/backup.sh" manual ;;
  logs) dcm logs -f --tail 100 "$@" ;;
  down) dcm down ;;
  purge) dcm down -v 2>/dev/null || true; rm -rf "$run"; echo "stopped, and the data is gone" ;;
  *) sed -n 2,16p "$0" ;;
esac
