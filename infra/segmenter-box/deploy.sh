#!/usr/bin/env bash
# Deploy one segmenter release and go back to the previous one if it does not become healthy.
# Usage: deploy.sh <tag>
set -euo pipefail
cd "$(dirname "$0")"
tag="${1:?usage: deploy.sh <tag>}"
[ -f segmenter.env ] || { echo "segmenter.env is missing"; exit 1; }
mkdir -p state
previous="$(cat state/current_tag 2>/dev/null || true)"
region="$(grep -E '^AWS_REGION=' segmenter.env | cut -d= -f2-)"
user="$(grep -E '^GHCR_USER=' segmenter.env | cut -d= -f2- || true)"

# .env = the settings + the token (root-only file)
umask 077
{
  cat segmenter.env
  printf 'SEGMENTER_TOKEN=%s\n' "$(aws ssm get-parameter --name /houseapp/SEGMENTER_TOKEN --with-decryption --region "$region" --query Parameter.Value --output text)"
} > .env.new && mv .env.new .env

# private images: log in when a token exists
if token="$(aws ssm get-parameter --name /houseapp/GHCR_TOKEN --with-decryption --region "$region" --query Parameter.Value --output text 2>/dev/null)" && [ -n "$user" ]; then
  printf '%s' "$token" | docker login ghcr.io -u "$user" --password-stdin >/dev/null
fi

wait_healthy() {
  for _ in $(seq 1 60); do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q segmenter | head -1)" 2>/dev/null)" = healthy ] && return 0
    sleep 5
  done
  return 1
}

TAG="$tag" docker compose --env-file .env pull || { echo "could not pull $tag; nothing was changed"; exit 1; }
TAG="$tag" docker compose --env-file .env up -d
if wait_healthy; then
  echo "$tag" > state/current_tag; [ -n "$previous" ] && echo "$previous" > state/previous_tag
  docker image prune -f >/dev/null 2>&1 || true
  echo "segmenter $tag is live"
else
  echo "segmenter $tag did not become healthy"
  if [ -n "$previous" ]; then TAG="$previous" docker compose --env-file .env up -d && echo "back on $previous"; fi
  exit 1
fi
