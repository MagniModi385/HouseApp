#!/usr/bin/env bash
# Writes /opt/houseapp/.env from app.env (not secret) plus the SecureStrings under /houseapp/ in
# SSM Parameter Store. Needs the instance role (read /houseapp/* only). The file is root-only.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$here/common.sh"

region="${AWS_REGION:-$(env_value S3_REGION 2>/dev/null || true)}"
[ -f "$APP_DIR/app.env" ] || die "$APP_DIR/app.env is missing (copy app.env.example and fill it in)"
region="${region:-$(grep -E '^S3_REGION=' "$APP_DIR/app.env" | cut -d= -f2-)}"

umask 077
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
cp "$APP_DIR/app.env" "$tmp"

# every parameter /houseapp/NAME becomes NAME=value
aws ssm get-parameters-by-path --path /houseapp/ --with-decryption --region "$region" \
  --query 'Parameters[].[Name,Value]' --output text |
while IFS=$'\t' read -r name value; do
  [ -n "$name" ] || continue
  case "${name#/houseapp/}" in
    # only the deploy script needs this one: it must not reach the containers' environment
    GHCR_TOKEN) ( umask 077; printf '%s' "$value" > "$STATE_DIR/ghcr_token" ) ;;
    *) printf '%s=%s\n' "${name#/houseapp/}" "$value" >> "$tmp" ;;
  esac
done

for required in DB_PASSWORD JWT_SECRET SEGMENTER_TOKEN AI_VISION_API_KEY; do
  grep -qE "^$required=." "$tmp" || die "SSM parameter /houseapp/$required is missing or empty"
done
# the database address is made here so the password is never typed twice
db_password="$(grep -E '^DB_PASSWORD=' "$tmp" | cut -d= -f2-)"
case "$db_password" in *[!A-Za-z0-9]*) die "DB_PASSWORD must be letters and digits only (use: openssl rand -hex 24)";; esac
printf 'DATABASE_URL=postgresql+psycopg://houseapp:%s@db:5432/houseapp\n' "$db_password" >> "$tmp"

install -m 600 -o root -g root "$tmp" "$ENV_FILE"
log "wrote $ENV_FILE ($(grep -c . "$ENV_FILE") settings; values not shown)"
