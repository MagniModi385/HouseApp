#!/usr/bin/env bash
# Part of the local rehearsal: proves that a bad release cannot take the app down for good.
#   1 a user is created on release r1          4 a release that cannot start  -> goes back to r2 by itself
#   2 r2 is deployed (a good release)          5 a release that does not exist -> nothing is touched
#   3 the user can still log in                6 a manual rollback to r1; the user is still there
set -uo pipefail
repo="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
export APP_DIR="$repo/.rehearsal/app" MSYS_NO_PATHCONV=1
state="$APP_DIR/state"
failures=0
ok()   { echo "  PASS  $*"; }
bad()  { echo "  FAIL  $*"; failures=$((failures + 1)); }
tag()  { cat "$state/current_tag" 2>/dev/null || echo none; }
api()  { curl -s --max-time 20 -o /dev/null -w '%{http_code}' "$@"; }
expect_tag() { [ "$(tag)" = "$1" ] && ok "release in use: $1" || bad "release in use is $(tag), expected $1"; }
live() { [ "$(api http://localhost:8088/ready)" = 200 ] && ok "/ready answers through Caddy" || bad "/ready does not answer"; }
running_image() { docker inspect --format '{{.Config.Image}}' "$(docker ps -q --filter label=com.docker.compose.project=houseapp-rehearsal --filter label=com.docker.compose.service=api | head -1)" 2>/dev/null; }

email="release-test-$(date +%s)@example.com"
login() {
  api -X POST http://localhost:8088/api/v1/auth/login -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"correct horse battery\"}"
}

echo "== 1. a user on the current release ($(tag))"
code="$(api -X POST http://localhost:8088/api/v1/auth/register -H 'Content-Type: application/json' \
  -d "{\"email\":\"$email\",\"password\":\"correct horse battery\",\"name\":\"Release Test\"}")"
[ "$code" = 201 ] && ok "registered $email" || bad "register answered $code"

echo "== 2. a good release (r2 is the same code under a new name)"
for image in houseapp-backend houseapp-web; do docker tag "$image:r1" "$image:r2"; done
SKIP_SECRETS=1 SKIP_PULL=1 "$repo/infra/app-box/scripts/deploy.sh" r2 >/tmp/rehearse-r2.log 2>&1 && ok "deploy r2 succeeded" || { bad "deploy r2 failed"; tail -15 /tmp/rehearse-r2.log; }
expect_tag r2; live
[ "$(login)" = 200 ] && ok "the user can log in on r2" || bad "login on r2 answered $(login)"

echo "== 3. a release that cannot start (its api crashes at once)"
docker build -q -t houseapp-backend:r-bad - >/dev/null <<'DOCKER'
FROM houseapp-backend:r1
ENTRYPOINT ["sh","-c","case \"$1\" in alembic) exec \"$@\";; *) echo simulated crash >&2; exit 1;; esac","--"]
DOCKER
docker tag houseapp-web:r1 houseapp-web:r-bad
if SKIP_SECRETS=1 SKIP_PULL=1 "$repo/infra/app-box/scripts/deploy.sh" r-bad >/tmp/rehearse-bad.log 2>&1; then bad "the broken release was accepted"; else ok "the broken release was refused"; fi
grep -E "ROLLING BACK|running again|is live" /tmp/rehearse-bad.log | sed 's/^/        /'
expect_tag r2; live
case "$(running_image)" in *:r2) ok "the api container runs r2 again" ;; *) bad "api container image is $(running_image)" ;; esac
[ "$(login)" = 200 ] && ok "the user can still log in" || bad "login answered $(login)"

echo "== 4. a release that does not exist"
if SKIP_SECRETS=1 SKIP_PULL=1 "$repo/infra/app-box/scripts/deploy.sh" no-such-release >/tmp/rehearse-none.log 2>&1; then bad "a missing release was accepted"; else ok "refused"; fi
grep -E "not on this machine" /tmp/rehearse-none.log | sed 's/^/        /'
expect_tag r2; live

echo "== 5. a manual rollback to r1"
"$repo/infra/app-box/scripts/rollback.sh" >/tmp/rehearse-rb.log 2>&1 && ok "rollback ran" || { bad "rollback failed"; tail -10 /tmp/rehearse-rb.log; }
expect_tag r1; live
[ "$(login)" = 200 ] && ok "the user is still there after the rollback" || bad "login answered $(login)"

echo
[ "$failures" = 0 ] && echo "release test: all checks passed" || { echo "release test: $failures check(s) failed"; exit 1; }
