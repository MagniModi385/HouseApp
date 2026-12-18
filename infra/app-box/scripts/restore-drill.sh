#!/usr/bin/env bash
# Proves a backup works: restores it into a throw-away Postgres container (nothing live is touched)
# and checks the tables and the migration version.
# Usage: restore-drill.sh <dump file | s3://bucket/key | latest>
#   latest = the newest dump in BACKUP_S3_URI (or in the local backups folder)
# With IMAGE=<backend image:tag> it also runs the app's `alembic current` against the restored copy.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$here/common.sh"

source_arg="${1:-latest}"
work="$(mktemp -d)"
name="houseapp-restore-drill-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; docker network rm "$name-net" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

case "$source_arg" in
  latest)
    s3="$(env_value BACKUP_S3_URI 2>/dev/null || true)"
    if [ -n "$s3" ]; then
      key="$(aws s3 ls "${s3%/}/" | awk '{print $4}' | grep -E '\.dump$' | sort | tail -1)"
      [ -n "$key" ] || die "no dump found in $s3"
      aws s3 cp "${s3%/}/$key" "$work/db.dump" --only-show-errors
    else
      latest="$(ls -1t "$BACKUP_DIR"/houseapp-*.dump 2>/dev/null | head -1)"
      [ -n "$latest" ] || die "no dump found in $BACKUP_DIR"
      cp "$latest" "$work/db.dump"
    fi ;;
  s3://*) aws s3 cp "$source_arg" "$work/db.dump" --only-show-errors ;;
  *) cp "$source_arg" "$work/db.dump" ;;
esac
log "restoring $(du -h "$work/db.dump" | cut -f1) into a scratch database"

docker network create "$name-net" >/dev/null
docker run -d --name "$name" --network "$name-net" -e POSTGRES_PASSWORD=drill -e POSTGRES_USER=drill -e POSTGRES_DB=drill postgres:16 >/dev/null
for _ in $(seq 1 40); do
  docker exec "$name" pg_isready -U drill -d drill >/dev/null 2>&1 && break
  sleep 2
done
# the dump goes in through standard input (no file paths cross into the container)
docker exec -i "$name" pg_restore -U drill -d drill --no-owner --exit-on-error < "$work/db.dump"

q() { docker exec "$name" psql -U drill -d drill -tAc "$1"; }
users="$(q 'select count(*) from users')"
projects="$(q 'select count(*) from projects')"
images="$(q 'select count(*) from images')"
version="$(q 'select version_num from alembic_version')"
log "restored: $users users, $projects projects, $images photos, migration $version"
[ -n "$version" ] || die "the restored database has no migration version"

if [ -n "${IMAGE:-}" ]; then
  out="$(docker run --rm --network "$name-net" -e APP_ENV=development \
    -e DATABASE_URL="postgresql+psycopg://drill:drill@$name:5432/drill" "$IMAGE" alembic current 2>&1 | tail -1)" || true
  log "the app sees: $out"
  case "$out" in *"$version"*) ;; *) die "the app and the restored database disagree on the migration version";; esac
fi
log "restore drill passed"
