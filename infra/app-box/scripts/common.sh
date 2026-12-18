#!/usr/bin/env bash
# Shared settings for the app machine's scripts. Source it, do not run it.
APP_DIR="${APP_DIR:-/opt/houseapp}"
# one or more compose files (space separated); the local rehearsal adds a second one
COMPOSE_FILES="${COMPOSE_FILES:-$APP_DIR/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-$APP_DIR/.env}"
STATE_DIR="${STATE_DIR:-$APP_DIR/state}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
mkdir -p "$STATE_DIR" "$BACKUP_DIR"

log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

# docker compose with the right files; TAG must be set by the caller
dc() {
  local args=() f
  for f in $COMPOSE_FILES; do args+=(-f "$f"); done
  TAG="${TAG:-$(cat "$STATE_DIR/current_tag" 2>/dev/null || echo none)}" docker compose "${args[@]}" --env-file "$ENV_FILE" "$@"
}

# read one value from the env file without exporting everything
env_value() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2-; }

# wait until a compose service reports healthy (or give up after $2 seconds)
wait_healthy() {
  local service="$1" limit="${2:-120}" waited=0 status
  while [ "$waited" -lt "$limit" ]; do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
      "$(dc ps -q "$service" 2>/dev/null | head -1)" 2>/dev/null || echo missing)"
    if [ "$status" = "healthy" ]; then return 0; fi
    if [ "$status" = "running" ] && [ "${3:-}" = "any" ]; then return 0; fi
    sleep 3; waited=$((waited + 3))
  done
  return 1
}
