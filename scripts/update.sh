#!/usr/bin/env bash
# Keeps a docker-compose deployment in sync with origin/<branch>.
#
#   scripts/update.sh            update if origin has new commits
#   scripts/update.sh --check    only report whether an update is available (exit 10 = yes)
#   scripts/update.sh --force    rebuild and restart even if already up to date
#
# Safety: fast-forward only, refuses a dirty checkout, builds before stopping the running container,
# snapshots data/ first, waits for the health check and rolls back automatically on failure.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"
SERVICE="${SERVICE:-planner}"
WORKER_SERVICE="${WORKER_SERVICE:-plugin-worker}"
CONTAINER="${CONTAINER:-family-planner}"
IMAGE="${IMAGE:-family-planner}"
WORKER_IMAGE="${WORKER_IMAGE:-family-planner-plugin-worker}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
KEEP_SNAPSHOTS="${KEEP_SNAPSHOTS:-7}"
NOTIFY_URL="${NOTIFY_URL:-}"   # optional webhook, receives {"text": "..."}
MODE="${1:-update}"
FAILED_MARK=".update-failed"   # sha of a release that failed; not retried until a newer commit (or --force)

cd "$APP_DIR"
log() { printf '%s [update] %s\n' "$(date '+%F %T')" "$*"; }
notify() {
  [ -n "$NOTIFY_URL" ] || return 0
  curl -fsS -m 10 -H 'content-type: application/json' -d "{\"text\": \"Family Planner: $1\"}" "$NOTIFY_URL" >/dev/null 2>&1 || true
}
fail() { log "ERROR: $*"; notify "update failed — $*"; exit 1; }

command -v docker >/dev/null || fail "docker not found"
docker compose version >/dev/null 2>&1 || fail "docker compose plugin not found"

# One run at a time (timer overlap, manual run during a timer run).
exec 9>"$APP_DIR/.update.lock"
flock -n 9 || { log "another update is running, skipping"; exit 0; }

[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "working tree has local changes; refusing to update"

git fetch --quiet origin "$BRANCH" || fail "git fetch failed (network?)"
CURRENT="$(git rev-parse HEAD)"
TARGET="$(git rev-parse "origin/$BRANCH")"

if [ "$CURRENT" = "$TARGET" ] && [ "$MODE" != "--force" ]; then
  log "up to date ($(git rev-parse --short HEAD))"
  exit 0
fi
if [ "$MODE" = "update" ] && [ "$(cat "$FAILED_MARK" 2>/dev/null || true)" = "$TARGET" ]; then
  log "release $(git rev-parse --short "$TARGET") failed earlier; waiting for a newer commit (use --force to retry)"
  exit 0
fi
if [ "$MODE" = "--check" ]; then
  log "update available: $(git rev-parse --short "$CURRENT") -> $(git rev-parse --short "$TARGET")"
  exit 10
fi
git merge-base --is-ancestor "$CURRENT" "$TARGET" || fail "origin/$BRANCH is not a fast-forward of the local checkout"

log "updating $(git rev-parse --short "$CURRENT") -> $(git rev-parse --short "$TARGET")"

# Keep the running image so a failed release can be rolled back without rebuilding.
if docker image inspect "$IMAGE:latest" >/dev/null 2>&1; then docker tag "$IMAGE:latest" "$IMAGE:previous"; fi
if docker image inspect "$WORKER_IMAGE:latest" >/dev/null 2>&1; then docker tag "$WORKER_IMAGE:latest" "$WORKER_IMAGE:previous"; fi

git merge --ff-only --quiet "origin/$BRANCH"

rollback() {
  log "rolling back to $(git rev-parse --short "$CURRENT")"
  git checkout --quiet --detach "$CURRENT" && git checkout --quiet -B "$BRANCH" "$CURRENT"
  if docker image inspect "$IMAGE:previous" >/dev/null 2>&1; then docker tag "$IMAGE:previous" "$IMAGE:latest"; fi
  if docker image inspect "$WORKER_IMAGE:previous" >/dev/null 2>&1; then docker tag "$WORKER_IMAGE:previous" "$WORKER_IMAGE:latest"; fi
  docker compose up -d --no-build "$SERVICE" "$WORKER_SERVICE" || true
  echo "$TARGET" > "$FAILED_MARK"
  fail "release $(git rev-parse --short "$TARGET") failed the health check; rolled back to $(git rev-parse --short "$CURRENT")"
}

# Build while the old version keeps serving.
if ! docker compose build --quiet "$SERVICE" "$WORKER_SERVICE"; then
  git checkout --quiet -B "$BRANCH" "$CURRENT"
  if docker image inspect "$IMAGE:previous" >/dev/null 2>&1; then docker tag "$IMAGE:previous" "$IMAGE:latest"; fi
  if docker image inspect "$WORKER_IMAGE:previous" >/dev/null 2>&1; then docker tag "$WORKER_IMAGE:previous" "$WORKER_IMAGE:latest"; fi
  echo "$TARGET" > "$FAILED_MARK"
  fail "image build failed for $(git rev-parse --short "$TARGET"); staying on $(git rev-parse --short "$CURRENT")"
fi

# Consistent data snapshot: SQLite is only copied while the app is stopped.
if [ -d data ]; then
  docker compose stop "$SERVICE" >/dev/null
  mkdir -p data/pre-update
  tar -czf "data/pre-update/data-$(date +%Y%m%d-%H%M%S)-${CURRENT:0:7}.tar.gz" --exclude=data/pre-update --exclude='data/backups' -C . data 2>/dev/null \
    || log "warning: snapshot failed, continuing"
  ls -1t data/pre-update/*.tar.gz 2>/dev/null | tail -n +$((KEEP_SNAPSHOTS + 1)) | xargs -r rm -f
fi

docker compose up -d --no-build "$SERVICE" "$WORKER_SERVICE"

log "waiting for health (up to ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
while :; do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$CONTAINER" 2>/dev/null || echo missing)"
  case "$status" in
    healthy|running) break ;;
    unhealthy|exited|dead|missing) rollback ;;
  esac
  [ "$SECONDS" -lt "$deadline" ] || rollback
  sleep 3
done

rm -f "$FAILED_MARK"
docker image prune -f >/dev/null 2>&1 || true
log "done: now at $(git rev-parse --short HEAD) — $(git log -1 --pretty=%s)"
notify "updated to $(git rev-parse --short HEAD) — $(git log -1 --pretty=%s)"
