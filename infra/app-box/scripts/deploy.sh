#!/usr/bin/env bash
# Deploy one release (a git SHA) and go back to the previous one by itself if it does not come up.
#   1 secrets   2 backup   3 pull   4 migrations   5 restart   6 health checks   7 roll back on failure
# Usage: deploy.sh <tag>
# Needs docker login for private GHCR images: put a read:packages token in SSM as /houseapp/GHCR_TOKEN
# and the user name in app.env as GHCR_USER.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$here/common.sh"

new_tag="${1:?usage: deploy.sh <tag>}"
previous_tag="$(cat "$STATE_DIR/current_tag" 2>/dev/null || true)"
log "deploying $new_tag (running now: ${previous_tag:-nothing})"

if [ "${SKIP_SECRETS:-0}" != "1" ]; then "$here/fetch-secrets.sh"; fi

# private images: log in
ghcr_user="$(env_value GHCR_USER || true)"
if [ -s "$STATE_DIR/ghcr_token" ] && [ -n "$ghcr_user" ]; then
  docker login ghcr.io -u "$ghcr_user" --password-stdin < "$STATE_DIR/ghcr_token" >/dev/null
fi

roll_back() {
  log "ROLLING BACK to ${previous_tag:-nothing}"
  if [ -n "$previous_tag" ]; then
    TAG="$previous_tag" dc up -d --remove-orphans || true
    if wait_healthy api 120; then log "the previous release ($previous_tag) is running again"; else log "the previous release did not come back either: look at 'docker compose logs'"; fi
  fi
  exit 1
}

# 1 the images first: a failed pull must not touch what is running
# (SKIP_PULL=1: the images were built on this machine, as in the local rehearsal)
if [ "${SKIP_PULL:-0}" != "1" ]; then
  TAG="$new_tag" dc pull db caddy api worker || { log "could not pull the images; nothing was changed"; exit 1; }
else
  for image in "$(env_value BACKEND_IMAGE):$new_tag" "$(env_value WEB_IMAGE):$new_tag"; do
    docker image inspect "$image" >/dev/null 2>&1 || { log "image $image is not on this machine; nothing was changed"; exit 1; }
  done
fi

# 2 a dump before anything changes (not on the very first deploy: there is no database yet)
if [ -n "$(dc ps -q db 2>/dev/null)" ]; then "$here/backup.sh" pre-deploy >/dev/null || die "the pre-deploy backup failed, nothing was changed"; fi

# 3 migrations: they are written to work with the previous release too (add first, remove later)
TAG="$new_tag" dc up -d db
wait_healthy db 90 || roll_back
TAG="$new_tag" dc --profile tools run --rm migrate || roll_back

# 4 start the new release and wait for it
TAG="$new_tag" dc up -d --remove-orphans || roll_back
wait_healthy api 150 || roll_back
wait_healthy caddy 60 || roll_back
# the real check: the API answers /ready (database and storage) through Caddy, the way a visitor reaches it
https_port="$(env_value HTTPS_PORT || true)"; https_port="${https_port:-443}"
http_port="$(env_value HTTP_PORT || true)"; http_port="${http_port:-80}"
site="$(env_value SITE_ADDRESS)"; host="${site%%,*}"; host="${host#http://}"; host="${host#https://}"; host="${host%%:*}"
if [ "${SKIP_PUBLIC_CHECK:-0}" != "1" ]; then
  if [ -n "${PUBLIC_CHECK_URL:-}" ]; then
    # a plain address to ask (the Mac set-up, which serves http only)
    curl -sf --max-time 15 "$PUBLIC_CHECK_URL" >/dev/null || { log "/ready did not answer through Caddy"; roll_back; }
  elif [ -n "$host" ]; then
    # --resolve: ask for the real name but connect to this machine (the certificate is checked only when it is a real one)
    curl -sf --max-time 15 --resolve "$host:$https_port:127.0.0.1" "https://$host:$https_port/ready" -k >/dev/null \
      || { log "/ready did not answer through Caddy"; roll_back; }
  else
    curl -sf --max-time 15 "http://127.0.0.1:$http_port/ready" >/dev/null || { log "/ready did not answer through Caddy"; roll_back; }
  fi
fi

echo "$previous_tag" > "$STATE_DIR/previous_tag"
echo "$new_tag" > "$STATE_DIR/current_tag"
log "release $new_tag is live"

# tidy: keep the images of this and the previous release (that is what a rollback needs)
docker image prune -f >/dev/null 2>&1 || true
