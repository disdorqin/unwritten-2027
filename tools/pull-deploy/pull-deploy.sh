#!/usr/bin/env bash
# Only a verified origin/town-release advance can switch the running town-preview project.
set -Eeuo pipefail

REPO_DIR="${REPO_DIR:-/opt/apps/unwritten-2027}"
STATE_DIR="$REPO_DIR/.pull-deploy"
LOCK_FILE="${TOWN_PREVIEW_LOCK_FILE:-/opt/apps/.unwritten-town-preview.lock}"
HEALTH_URL="${TOWN_PREVIEW_HEALTH_URL:-https://town.disdorqin.cn/healthz}"
TARGET_REF=refs/heads/town-release
TRACKING_REF=refs/remotes/origin/town-release
LIVE_SHA="$REPO_DIR/.deployed-sha"
LIVE_PREV="$REPO_DIR/.deployed-sha.prev"
LEGACY_OVERRIDE="$STATE_DIR/legacy-compose-override"
RELEASE_URL="${HEALTH_URL%/healthz}/releasez"
export GIT_TERMINAL_PROMPT=0
umask 077
mkdir -p "$STATE_DIR"
LOG="$STATE_DIR/pull-deploy.log"
exec >>"$LOG" 2>&1
log() { printf '%s %s\n' "$(date -Is)" "$*"; }
fail() { log "$*"; exit 1; }

exec 9>"$LOCK_FILE"
flock -n 9 || { log "another town-preview release is in progress, skip"; exit 0; }

read_sha() { if [[ -f "$1" ]]; then cat "$1"; fi; }

write_sha() {
  local path="$1" sha="$2" tmp
  tmp=$(mktemp "$path.XXXXXX") || return 1
  if printf '%s\n' "$sha" >"$tmp" &&
      { [[ ! -e $path ]] || chmod --reference="$path" "$tmp"; } &&
      mv -f "$tmp" "$path"; then return 0; fi
  rm -f "$tmp"
  return 1
}

release_mode() {
  if [[ -f "$1/tools/compose.town-mounted-release.yaml" ]]; then printf mounted; else printf legacy; fi
}

health_exact() {
  local sha="$1" timeout="${2:-8}" mode="${3:-legacy}"
  curl -fsS --connect-timeout 4 --max-time "$timeout" "$HEALTH_URL" | cmp -s - <(printf 'town-preview %s' "$sha") || return 1
  # 3.5 checks both the actual authority and the web image revision.
  if [[ $mode = mounted ]]; then
    curl -fsS --connect-timeout 4 --max-time "$timeout" "$RELEASE_URL" | cmp -s - <(printf 'town-preview %s' "$sha")
  fi
}

wait_health() {
  local sha="$1" mode="$2" deadline=$((SECONDS + 180)) remaining
  while (( SECONDS < deadline )); do
    remaining=$((deadline - SECONDS))
    if (( remaining > 8 )); then remaining=8; fi
    health_exact "$sha" "$remaining" "$mode" && return 0
    (( SECONDS < deadline )) && sleep 1
  done
  return 1
}

sync_state() {
  local live="$1" previous="$2" acknowledged="$3"
  write_sha "$STATE_DIR/prev-sha" "$previous" &&
    write_sha "$STATE_DIR/deployed-sha" "$live" &&
    write_sha "$STATE_DIR/release-sha" "$acknowledged"
}

worktree() {
  local sha="$1" tree="$REPO_DIR-release-$1"
  if [[ ! -d "$tree" ]]; then git worktree add --detach "$tree" "$sha" >&2 || return 1; fi
  [[ $(git -C "$tree" rev-parse HEAD) = "$sha" && -z $(git -C "$tree" status --porcelain) ]] || return 1
  printf '%s' "$tree"
}

compose() {
  local sha="$1" tree="$2"; shift 2
  local -a env_args=()
  if [[ -f "$REPO_DIR/.env" ]]; then
    env_args=(--env-file "$REPO_DIR/.env")
  fi
  local -a configs
  if [[ $(release_mode "$tree") = mounted ]]; then
    configs=(-f "$tree/tools/compose.town-mounted-release.yaml")
  else
    [[ -n $override && -r $override ]] || return 1
    configs=(-f "$tree/tools/compose.town-preview.yaml" -f "$override")
  fi
  TOWN_RELEASE="$sha" docker compose "${env_args[@]}" -p unwritten-preview "${configs[@]}" "$@"
}

cd "$REPO_DIR"
git fetch --quiet --no-tags origin "+$TARGET_REF:$TRACKING_REF" || fail "fetch failed: $TARGET_REF"
target=$(git rev-parse --verify "$TRACKING_REF^{commit}") || fail "cannot resolve $TRACKING_REF"
live=$(read_sha "$LIVE_SHA")
previous=$(read_sha "$LIVE_PREV")
acknowledged=$(read_sha "$STATE_DIR/release-sha")
[[ $target =~ ^[0-9a-f]{40}$ && $live =~ ^[0-9a-f]{40}$ && $previous =~ ^[0-9a-f]{40}$ ]] ||
  fail "invalid release ref or live town-preview ledger"
old_tree=$(worktree "$live") || fail "cannot verify rollback worktree: $live"
old_mode=$(release_mode "$old_tree")
health_exact "$live" 8 "$old_mode" || fail "public release health disagrees with live ledger: $live"

if [[ $target = "$live" || $target = "$acknowledged" ]]; then
  if [[ $target != "$acknowledged" || $live != "$(read_sha "$STATE_DIR/deployed-sha")" ||
        $previous != "$(read_sha "$STATE_DIR/prev-sha")" ]]; then
    log "polled origin/town-release: $target"
    log "healthz exact: town-preview $live"
    sync_state "$live" "$previous" "$target" || fail "cannot synchronize verified deployment state"
    log "deployed-sha recorded: $live"
    log "prev-sha recorded: $previous"
    log "release acknowledged; existing containers retained"
  fi
  exit 0
fi

active_files=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.config_files"}}' unwritten-preview-web-1) ||
  fail "cannot inspect active Compose configuration"
IFS=, read -r -a active_configs <<<"$active_files"
override=''
for config in "${active_configs[@]}"; do
  case "$config" in "$REPO_DIR"/.presence-*.yaml) override="$config";; esac
done
new_tree=$(worktree "$target") || fail "cannot verify target worktree: $target"
new_mode=$(release_mode "$new_tree")
if [[ $old_mode = legacy ]]; then
  [[ -n $override && -r $override ]] || fail "cannot locate the active legacy Compose override"
  write_sha "$LEGACY_OVERRIDE" "$override" || fail "cannot retain legacy rollback configuration"
else
  [[ $active_files = "$old_tree/tools/compose.town-mounted-release.yaml" ]] || fail "active mounted Compose configuration differs from live ledger"
  override=$(read_sha "$LEGACY_OVERRIDE")
fi
if [[ $old_mode = legacy || $new_mode = legacy ]]; then
  case "$override" in "$REPO_DIR"/.presence-*.yaml) ;; *) fail "invalid legacy rollback override path";; esac
  [[ -r $override ]] || fail "missing legacy rollback configuration"
fi
if [[ $new_mode = mounted && $old_mode = legacy && ${TOWN_ALLOW_MOUNTED_RELEASE:-off} != on ]]; then
  fail "first mounted migration needs explicit TOWN_ALLOW_MOUNTED_RELEASE=on"
fi
presence_image=unwritten-town-presence
[[ $old_mode != mounted ]] || presence_image=unwritten-town-mounted-presence
docker image inspect "unwritten-town-preview:$live" "$presence_image:$live" >/dev/null ||
  fail "verified rollback images unavailable: $live"
log "release change: $live -> $target"
compose "$target" "$new_tree" config --quiet || fail "invalid target Compose configuration"
compose "$target" "$new_tree" build web presence || fail "build failed, running release retained: $live"
now=$(git ls-remote --exit-code origin "$TARGET_REF") || fail "cannot recheck the release ref after build"
[[ $now = "$target"$'\t'"$TARGET_REF" ]] || fail "release ref advanced during build; retry at the next poll"

rollback() {
  log "rolling back to $live"
  # Stop the candidate writer before replacing the shared network namespace.
  compose "$target" "$new_tree" stop presence || true
  if compose "$live" "$old_tree" up -d --force-recreate --no-build --pull never --wait --wait-timeout 180 && wait_health "$live" "$old_mode"; then
    write_sha "$LIVE_PREV" "$previous" &&
      write_sha "$LIVE_SHA" "$live" &&
      sync_state "$live" "$previous" "$acknowledged" || fail "rollback healthy but could not restore ledger"
    log "rollback verified: $live"
  else
    log "ROLLBACK FAILED — manual intervention needed"
  fi
  exit 1
}
trap rollback INT TERM
# The old authority must stop before the new one mounts its durable volume.
if compose "$live" "$old_tree" stop presence &&
   compose "$target" "$new_tree" up -d --force-recreate --no-build --pull never --wait --wait-timeout 180 &&
   wait_health "$target" "$new_mode"; then
  write_sha "$LIVE_PREV" "$live" && write_sha "$LIVE_SHA" "$target" &&
    sync_state "$target" "$live" "$target" || rollback
  trap - INT TERM
  log "deployed OK: $target"
else
  log "DEPLOY FAILED: $target"
  rollback
fi
