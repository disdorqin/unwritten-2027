#!/usr/bin/env bash
# Isolated integration of the actual pull-deploy script with fake external
# commands. No real docker, git remote, network, or production files.
set -Eeuo pipefail
script=$(cd "$(dirname "$0")" && pwd)/pull-deploy.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export REPO_DIR="$tmp/repo" TOWN_PREVIEW_LOCK_FILE="$tmp/lock"
export TOWN_PREVIEW_HEALTH_URL=https://example.invalid/healthz
export MOCK_ROOT="$tmp" OLD=$(printf '%040d' 1) NEW=$(printf '%040d' 2) THIRD=$(printf '%040d' 3)
mkdir -p "$REPO_DIR/.pull-deploy" "$tmp/bin"
for sha in "$OLD" "$NEW" "$THIRD"; do mkdir -p "$REPO_DIR-release-$sha/tools"; done
touch "$REPO_DIR-release-$OLD/tools/compose.town-preview.yaml" "$REPO_DIR/.presence-legacy.yaml"
touch "$REPO_DIR-release-$NEW/tools/compose.town-mounted-release.yaml" "$REPO_DIR-release-$THIRD/tools/compose.town-mounted-release.yaml"
cat > "$tmp/bin/git" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$1" in
 fetch) ;;
 rev-parse) cat "$MOCK_ROOT/target";;
 -C) case "$3" in rev-parse) printf '%s\n' "$2" | sed 's/.*-release-//';; status) ;; *) exit 9;; esac;;
 ls-remote) printf '%s\trefs/heads/town-release\n' "$(cat "$MOCK_ROOT/target")";;
 *) exit 9;;
esac
MOCK
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [[ $1 = inspect ]]; then
 live=$(cat "$MOCK_ROOT/running")
 if [[ $live = "$OLD" ]]; then
  printf '%s,%s\n' "$REPO_DIR-release-$live/tools/compose.town-preview.yaml" "$REPO_DIR/.presence-legacy.yaml"
 else
  printf '%s\n' "$REPO_DIR-release-$live/tools/compose.town-mounted-release.yaml"
 fi
 exit 0
fi
if [[ $1 = image ]]; then
 printf 'image %s\n' "$*" >> "$MOCK_ROOT/calls"; exit 0
fi
[[ $1 = compose ]]
printf '%s %s\n' "$TOWN_RELEASE" "$*" >> "$MOCK_ROOT/calls"
case " $* " in
 *" build "*) [[ "${MOCK_FAIL_BUILD:-off}" != on ]];;
 *" up "*)
  if [[ "$TOWN_RELEASE" = "$(cat "$MOCK_ROOT/target")" && "${MOCK_FAIL_UP:-off}" = on ]]; then exit 1; fi
  printf '%s\n' "$TOWN_RELEASE" > "$MOCK_ROOT/running";;
 *" config "*|*" stop "*) ;;
 *) exit 9;;
esac
MOCK
cat > "$tmp/bin/curl" <<'MOCK'
#!/usr/bin/env bash
set -eu
printf 'curl %s\n' "$*" >> "$MOCK_ROOT/calls"
printf 'town-preview %s' "$(cat "$MOCK_ROOT/running")"
MOCK
printf '#!/usr/bin/env bash\nexit 0\n' > "$tmp/bin/flock"
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH"
reset() {
 printf '%s\n' "$OLD" > "$REPO_DIR/.deployed-sha"
 printf '%s\n' "$OLD" > "$REPO_DIR/.deployed-sha.prev"
 printf '%s\n' "$OLD" > "$REPO_DIR/.pull-deploy/release-sha"
 printf '%s\n' "$OLD" > "$tmp/running"
 printf '%s\n' "$NEW" > "$tmp/target"
 : > "$tmp/calls"
}
run() { bash "$script"; }
reset
if TOWN_ALLOW_MOUNTED_RELEASE=off run; then echo 'FAIL: unapproved migration'; exit 1; fi
! grep -q ' build ' "$tmp/calls"
[[ $(cat "$tmp/running") = "$OLD" ]]
echo 'PASS unapproved migration never builds or switches'
reset
if TOWN_ALLOW_MOUNTED_RELEASE=on MOCK_FAIL_BUILD=on run; then echo 'FAIL: build failure'; exit 1; fi
[[ $(cat "$tmp/running") = "$OLD" ]]
! grep -q ' stop ' "$tmp/calls"
echo 'PASS failed build leaves live writer running'
reset
if TOWN_ALLOW_MOUNTED_RELEASE=on MOCK_FAIL_UP=on run; then echo 'FAIL: rollback status'; exit 1; fi
[[ $(cat "$tmp/running") = "$OLD" && $(cat "$REPO_DIR/.deployed-sha") = "$OLD" ]]
grep -q "$OLD.*compose.town-preview.yaml.*up" "$tmp/calls"
grep -q "$NEW.*compose.town-mounted-release.yaml.*stop presence" "$tmp/calls"
echo 'PASS candidate startup failure restores legacy config and ledger'
reset
TOWN_ALLOW_MOUNTED_RELEASE=on run
[[ $(cat "$tmp/running") = "$NEW" && $(cat "$REPO_DIR/.deployed-sha") = "$NEW" ]]
[[ $(cat "$REPO_DIR/.deployed-sha.prev") = "$OLD" ]]
grep -q '/releasez' "$tmp/calls"
! grep "$NEW.*compose.town-mounted-release.yaml" "$tmp/calls" | grep -q 'presence-legacy.yaml'
echo 'PASS mounted migration uses only mounted config and dual health'
printf '%s\n' "$THIRD" > "$tmp/target"
run
[[ $(cat "$tmp/running") = "$THIRD" ]]
grep -q "unwritten-town-mounted-presence:$NEW" "$tmp/calls"
echo 'PASS mounted update retains mounted rollback image'
printf '%s\n' "$OLD" > "$tmp/target"
run
[[ $(cat "$tmp/running") = "$OLD" && $(cat "$REPO_DIR/.deployed-sha") = "$OLD" ]]
grep -q "$OLD.*presence-legacy.yaml.*up" "$tmp/calls"
echo 'PASS explicit legacy rollback uses preserved override'
echo '6/6 deployment orchestration checks (mock external commands)'
