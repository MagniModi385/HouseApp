#!/usr/bin/env bash
# Export the local data so it can be moved or kept:
#   backups/houseapp-db-<time>.sql.gz     the database as plain SQL (restorable on any Postgres)
#   backups/houseapp-files-<time>.tgz     the photos, renders and reports (the S3 volume)
# Usage: scripts/export-data.sh [backup-dir]
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash on Windows must not rewrite /data paths
cd "$(dirname "$0")/.."
DIR="${1:-backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"
ABS="$(cd "$DIR" && pwd -W 2>/dev/null || pwd)"

echo "Database -> $DIR/houseapp-db-$STAMP.sql.gz"
docker compose exec -T db pg_dump -U houseapp -d houseapp --clean --if-exists \
  | gzip > "$DIR/houseapp-db-$STAMP.sql.gz"

echo "Files    -> $DIR/houseapp-files-$STAMP.tgz"
docker run --rm -v houseapp_s3_data:/data:ro -v "$ABS":/backup alpine \
  tar czf "/backup/houseapp-files-$STAMP.tgz" -C /data .

ls -lh "$DIR"/houseapp-*-"$STAMP".*
