#!/usr/bin/env bash
# One command to build, check and publish everything.
#
#   npm run deploy                 build, test, smoke, commit, push (Pages redeploys)
#   npm run deploy -- --dry        build, test, smoke, show the diff, change nothing
#   npm run deploy -- --no-push    commit locally, do not push
set -euo pipefail
cd "$(dirname "$0")/.."

DRY=0
PUSH=1
for arg in "$@"; do
  case "$arg" in
    --dry) DRY=1 ;;
    --no-push) PUSH=0 ;;
    *) echo "unknown flag: $arg"; exit 2 ;;
  esac
done

ORIGIN="${SITE_ORIGIN:-https://codered-dot.github.io/income-engine}"
PORT="${PORT:-3999}"
export SITE_ORIGIN="$ORIGIN"

echo "== 1/5 capture the old sites once, if no snapshot is committed"
if [ ! -f migrate/snapshot/manifest.json ]; then
  node migrate/capture.mjs
else
  echo "snapshot present, nothing to capture"
fi

echo "== 2/5 build the static site for $ORIGIN"
node migrate/build.mjs

echo "== 3/5 precompute the data"
node scripts/daily.mjs

echo "== 4/5 site tests and smoke test"
# Only the site test belongs here, like the pages workflow. The video, loop and
# publisher tests need their own packages and secrets and must not block a
# clean deploy.
node --test test/site.test.mjs
node scripts/serve.mjs --port "$PORT" &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
sleep 2
SMOKE_BASE="http://127.0.0.1:$PORT" node scripts/smoke.mjs
kill "$SERVER_PID" 2>/dev/null || true
trap - EXIT

echo "== 5/5 commit and push"
git add -A
if git diff --staged --quiet; then
  echo "nothing changed"
else
  git status --short | head -40
  if [ "$DRY" = "1" ]; then
    echo "dry run: the change above is not committed"
    exit 0
  fi
  git commit -m "deploy: $(date -u +%F\ %H:%M) UTC"
fi

if [ "$DRY" = "1" ]; then
  echo "dry run: not pushing"
  exit 0
fi
if [ "$PUSH" = "1" ]; then
  echo "pushing to $(git rev-parse --abbrev-ref HEAD)"
  git push
  echo "pushed. GitHub Actions builds and deploys the site, then the smoke test runs."
else
  echo "committed locally, not pushed (--no-push)"
fi
