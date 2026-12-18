#!/usr/bin/env bash
# Go back to the release that ran before the current one (its images are still on the machine).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$here/common.sh"
previous="$(cat "$STATE_DIR/previous_tag" 2>/dev/null || true)"
current="$(cat "$STATE_DIR/current_tag" 2>/dev/null || true)"
[ -n "$previous" ] || die "there is no previous release recorded"
log "rolling back from ${current:-?} to $previous"
TAG="$previous" dc up -d --remove-orphans
wait_healthy api 150 || die "the previous release did not become healthy"
echo "$current" > "$STATE_DIR/previous_tag"
echo "$previous" > "$STATE_DIR/current_tag"
log "release $previous is live again (database changes of $current stay: they are written to be compatible)"
