#!/usr/bin/env bash
# Hosts HouseApp on a Mac (Docker Desktop must be running), for use on the home network.
# Everything lives in its own Docker project ("houseapp-mac") with its own volumes and ports, so it
# never touches other Docker projects on the machine.
#
#   infra/mac/setup.sh up           build the images and start everything (first run: 10 to 20 minutes)
#   infra/mac/setup.sh start        bring everything up again WITHOUT rebuilding (opens Docker Desktop if needed, waits until the
#                                   models are loaded, prints the address). Use this after a restart of the Mac.
#   infra/mac/setup.sh public       make the site reachable from the internet through ngrok and print the link
#                                   (needs ngrok signed in on this Mac; `start --public` does it after starting)
#   infra/mac/setup.sh unpublic     close the ngrok tunnel
#   infra/mac/setup.sh autostart on|off|status
#                                   on: a login item that runs start-houseapp.sh --public every time this Mac user logs in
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

# Docker Desktop must be running. `start` opens it by itself and waits; the other commands only say so.
ensure_docker() {
  if docker info >/dev/null 2>&1; then return 0; fi
  if [ "${1:-}" = "open" ]; then
    echo "opening Docker Desktop ..."
    open -a Docker 2>/dev/null || die "could not open Docker Desktop"
    for _ in $(seq 1 60); do
      sleep 5
      docker info >/dev/null 2>&1 && return 0
    done
  fi
  die "Docker Desktop is not running: open it and wait until it says it is running"
}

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
  mkdir -p "$run/media"
  set_env MEDIA_DIR "$run/media"
  local ip; ip="$(lan_ip)"
  # any host name: the same site answers on the Mac's address and on a tunnel's address
  set_env SITE_ADDRESS ":80"
  # photos and renders are fetched through the site itself (/files/...), so one address is enough
  set_env S3_PUBLIC_PATH_PREFIX "/files"
  set_env S3_PUBLIC_ENDPOINT_URL ""
  set_env CSP_IMG_EXTRA ""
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

# the part finder loads its models in the background after the service starts: wait for it
wait_for_models() {
  local tag; tag="$(cat "$APP_DIR/state/current_tag" 2>/dev/null || echo none)"
  echo "waiting for the models to load (the first start after an update downloads them: a few minutes) ..."
  for _ in $(seq 1 90); do
    local state
    state="$(dcm exec -T segmenter python -c "import urllib.request,json; print(json.load(urllib.request.urlopen('http://127.0.0.1:8800/health', timeout=4)).get('finder'))" 2>/dev/null || true)"
    if [ "$state" = "ready" ]; then echo "models ready: Find the parts for me and Outline with help are on"; return 0; fi
    sleep 5
  done
  echo "the models are still loading: Find the parts for me will appear when they are (check: setup.sh logs segmenter)"
  : "$tag"
}

# keep the Mac awake while it is plugged in (a login item, user level); loaded now if it is not
ensure_awake() {
  local plist="$HOME/Library/LaunchAgents/com.houseapp.caffeinate.plist"
  if [ -f "$plist" ] && ! launchctl list 2>/dev/null | grep -q com.houseapp.caffeinate; then launchctl load "$plist" 2>/dev/null || true; fi
}

# the address the ngrok agent is serving, if one is running
tunnel_url() {
  curl -s --max-time 3 http://127.0.0.1:4040/api/tunnels 2>/dev/null |
    python3 -c "import sys,json; t=json.load(sys.stdin).get('tunnels',[]); print(t[0]['public_url'] if t else '')" 2>/dev/null || true
}

# ngrok refuses agents that are too old: a current copy kept in ~/houseproject/bin is used before the installed one
ngrok_bin() {
  local own; own="$(cd "$repo/.." && pwd)/bin/ngrok"
  if [ -x "$own" ]; then echo "$own"; else command -v ngrok || true; fi
}

open_tunnel() {
  local ngrok; ngrok="$(ngrok_bin)"
  [ -n "$ngrok" ] || die "ngrok is not installed on this Mac (download it from ngrok.com into ~/houseproject/bin)"
  local url; url="$(tunnel_url)"
  if [ -z "$url" ]; then
    local domain args port attempt
    port="$(grep '^HTTP_PORT=' "$APP_DIR/.env" | cut -d= -f2)"
    domain="$(grep '^NGROK_DOMAIN=' "$APP_DIR/.env" 2>/dev/null | cut -d= -f2 || true)"
    args=(http "127.0.0.1:$port" --log=stdout)
    [ -n "$domain" ] && args+=("--url=$domain")
    mkdir -p "$run"
    # right after a login the network may not be up yet: try a few times before giving up
    for attempt in 1 2 3 4 5 6; do
      pkill -x ngrok 2>/dev/null || true
      nohup "$ngrok" "${args[@]}" > "$run/ngrok.log" 2>&1 &
      for _ in $(seq 1 30); do sleep 1; url="$(tunnel_url)"; [ -n "$url" ] && break; done
      [ -n "$url" ] && break
      echo "the tunnel did not open (attempt $attempt of 6), trying again ..."
      sleep 10
    done
  fi
  [ -n "$url" ] || die "the ngrok tunnel did not open: see $run/ngrok.log"
  # the link changes every time (unless a domain is reserved): keep the latest where it is easy to find
  printf '%s\n' "$url" > "$run/public-link.txt"
  echo
  echo "PUBLIC LINK (anyone with it can open the site): $url"
}

# a login item (a user LaunchAgent) that starts everything, and the public link, when this Mac user logs in
AUTOSTART_LABEL="com.houseapp.autostart"
AUTOSTART_PLIST="$HOME/Library/LaunchAgents/$AUTOSTART_LABEL.plist"

autostart() {
  local action="${1:-status}"
  local starter; starter="$(cd "$repo/.." && pwd)/start-houseapp.sh"
  case "$action" in
    on)
      [ -x "$starter" ] || cp "$repo/infra/mac/start-houseapp.sh" "$starter" && chmod +x "$starter"
      mkdir -p "$HOME/Library/LaunchAgents" "$run"
      cat > "$AUTOSTART_PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$AUTOSTART_LABEL</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>$starter</string><string>--public</string>
  </array>
  <key>RunAtLoad</key><true/>
  <!-- the tunnel is started by this job and must go on running after the job ends -->
  <key>AbandonProcessGroup</key><true/>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin</string>
  </dict>
  <key>StandardOutPath</key><string>$run/autostart.log</string>
  <key>StandardErrorPath</key><string>$run/autostart.log</string>
</dict></plist>
PLIST
      launchctl bootout "gui/$(id -u)/$AUTOSTART_LABEL" 2>/dev/null || true
      launchctl bootstrap "gui/$(id -u)" "$AUTOSTART_PLIST" 2>/dev/null || launchctl load "$AUTOSTART_PLIST"
      echo "auto-start is ON: every login runs  bash $starter --public  (log: $run/autostart.log)"
      echo "the link of the day is written to $run/public-link.txt" ;;
    off)
      launchctl bootout "gui/$(id -u)/$AUTOSTART_LABEL" 2>/dev/null || launchctl unload "$AUTOSTART_PLIST" 2>/dev/null || true
      rm -f "$AUTOSTART_PLIST"; echo "auto-start is OFF" ;;
    status)
      if [ -f "$AUTOSTART_PLIST" ]; then echo "auto-start is ON ($AUTOSTART_PLIST)"; else echo "auto-start is OFF"; fi
      [ -f "$run/public-link.txt" ] && echo "last public link: $(cat "$run/public-link.txt")" || true
      [ -f "$run/autostart.log" ] && { echo "--- last lines of the log"; tail -5 "$run/autostart.log"; } || true ;;
    *) die "usage: setup.sh autostart on|off|status" ;;
  esac
}

cmd="${1:-help}"; shift || true
case "$cmd" in start|help|unpublic|autostart) ;; *) ensure_docker ;; esac
case "$cmd" in
  start)
    ensure_docker open
    [ -f "$APP_DIR/state/current_tag" ] || die "nothing has been built yet: run  infra/mac/setup.sh up  first"
    prepare
    ensure_awake
    say "starting every service (the images are already built)"
    dcm up -d --remove-orphans
    for _ in $(seq 1 40); do
      curl -sf --max-time 5 "http://127.0.0.1:$(grep '^HTTP_PORT=' "$APP_DIR/.env" | cut -d= -f2)/ready" >/dev/null 2>&1 && break
      sleep 3
    done
    wait_for_models
    status
    case " $* " in *" --public "*) open_tunnel ;; *) [ -z "$(tunnel_url)" ] || echo "public link: $(tunnel_url)" ;; esac ;;
  public) open_tunnel ;;
  autostart) autostart "$@" ;;
  unpublic) pkill -x ngrok 2>/dev/null && echo "the public link is closed" || echo "no tunnel was running" ;;
  up|update)
    prepare
    tag="$(new_tag)"
    build "$tag"
    say "starting :$tag"
    deploy "$tag"
    status ;;
  status) status; [ -z "$(tunnel_url)" ] || echo "public link: $(tunnel_url)" ;;
  rollback) "$scripts/rollback.sh"; status ;;
  admin) dcm exec -T api python -m app.cli create-admin "${1:?usage: setup.sh admin <email>}" ;;
  backup) "$scripts/backup.sh" manual ;;
  logs) dcm logs -f --tail 100 "$@" ;;
  down) dcm down ;;
  purge) dcm down -v 2>/dev/null || true; rm -rf "$run"; echo "stopped, and the data is gone" ;;
  *) sed -n 2,16p "$0" ;;
esac
