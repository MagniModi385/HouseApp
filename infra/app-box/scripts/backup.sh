#!/usr/bin/env bash
# A compressed dump of the database. Keeps the last 3 on the machine and, when BACKUP_S3_URI is
# set in the env file (or BACKUP_DEST for another place), copies it there too.
# Usage: backup.sh [label]      (the label goes into the file name, e.g. pre-deploy)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$here/common.sh"

label="${1:-nightly}"
stamp="$(date -u +%Y%m%d-%H%M%S)"
file="$BACKUP_DIR/houseapp-$label-$stamp.dump"

cid="$(dc ps -q db | head -1)"
[ -n "$cid" ] || die "the database container is not running"
docker exec "$cid" pg_dump -U houseapp -d houseapp -Fc --no-owner > "$file.partial"
[ -s "$file.partial" ] || die "the dump is empty"
mv "$file.partial" "$file"
log "dump written: $file ($(du -h "$file" | cut -f1))"

dest="${BACKUP_DEST:-$(env_value BACKUP_S3_URI 2>/dev/null || true)}"
if [ -n "$dest" ]; then
  case "$dest" in
    s3://*) aws s3 cp "$file" "${dest%/}/$(basename "$file")" --only-show-errors && log "copied to ${dest%/}/" ;;
    *) mkdir -p "$dest" && cp "$file" "$dest/" && log "copied to $dest/" ;;
  esac
fi

# keep only the newest 3 on this machine (the lifecycle rule on the bucket keeps 30 days there)
# (a loop, not "xargs -r": that option does not exist on a Mac)
for old in $(ls -1t "$BACKUP_DIR"/houseapp-*.dump 2>/dev/null | tail -n +4); do rm -f "$old"; done
echo "$file"
