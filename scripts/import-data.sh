#!/usr/bin/env bash
# Restore data made by export-data.sh. This REPLACES the current database and files.
# Usage: scripts/import-data.sh <houseapp-db-....sql.gz> [<houseapp-files-....tgz>]
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."
DB_FILE="${1:?usage: scripts/import-data.sh <db .sql.gz> [files .tgz]}"
FILES="${2:-}"

echo "Restoring the database from $DB_FILE"
gunzip -c "$DB_FILE" | docker compose exec -T db psql -U houseapp -d houseapp -v ON_ERROR_STOP=1 -q

if [ -n "$FILES" ]; then
  DIR="$(cd "$(dirname "$FILES")" && pwd -W 2>/dev/null || pwd)"
  echo "Restoring the files from $FILES"
  docker run --rm -v houseapp_s3_data:/data -v "$DIR":/backup alpine \
    sh -c "rm -rf /data/* /data/.[!.]* 2>/dev/null; tar xzf /backup/$(basename "$FILES") -C /data"
fi
echo "Done. Restart the stack with: docker compose restart api worker s3"
