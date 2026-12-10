#!/usr/bin/env bash
# Coordinator only: no default adapter, no Docker commands, no auto-poller.
# Account/operator supplies installed, trusted adapter and protected state path.
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
umask 077
sha=${1:?approved sha}; adapter=${2:?trusted absolute adapter}; state=${3:?private state directory}
[[ $sha =~ ^[0-9a-f]{40}$ && $adapter == /* && -f $adapter && -x $adapter && ! -L $adapter && $state == /* && -d $state && ! -L $state ]] || exit 64
trusted(){ local owner mode;read -r owner mode < <(stat -Lc '%u %a' -- "$1"); [[ $owner == 0 || $owner == "$(id -u)" ]] && (( (8#$mode & 022) == 0 )); }
trusted "$adapter" && trusted "$(dirname -- "$adapter")" && trusted "$state" || { echo 'untrusted permissions' >&2;exit 65; }
[[ $(stat -Lc '%a' -- "$state") == 700 ]] || { echo 'private (0700) journal directory required' >&2;exit 65; }
lock=${TOWN_PREVIEW_LOCK_FILE:-/opt/apps/.unwritten-town-preview.lock}
[[ $lock == /* && -f $lock && ! -L $lock ]] || { echo 'existing legacy watcher lock required' >&2;exit 65; }
exec 9<>"$lock";flock -n 9 || { echo 'release lock busy; no changes' >&2;exit 75; }
[[ ! -e "$state/pending" ]] || { echo 'previous switch unresolved; preserve both ledgers and recover manually' >&2;exit 76; }
here=$(cd -- "$(dirname -- "$0")" && pwd)
check_ref(){ local actual; actual=$(node "$here/approved-beta-ref.mjs" "$sha") && [[ $actual == "$sha" ]]; }
check_ref || exit 66
evidence=$(mktemp -d -- "$state/attempt.XXXXXXXX")
# Adapter must persist and independently validate the recorded prior route/images/volumes,
# separate immutable backups, no competing watcher, candidate-only staging and public gates.
run(){ "$adapter" "$1" "$sha" "$evidence"; }
run capture-live && run verify-baseline && run stage-isolated && run verify-staged || { echo 'pre-switch gate failed; live route untouched by coordinator' >&2;exit 67; }
check_ref || { echo 'reviewed ref changed; no switch' >&2;exit 66; }
# Marker survives process death. Never automatically retry an uncertain partial switch.
printf '%s\n%s\n' "$sha" "$evidence" > "$evidence/pending-record"
ln -- "$evidence/pending-record" "$state/pending"
if run switch && run verify-public; then
 mv -- "$state/pending" "$evidence/verified"
 printf 'verified %s\n' "$sha";exit 0
fi
if run preserve-beta && run rollback && run verify-restored; then
 mv -- "$state/pending" "$evidence/rolled-back"
 echo 'candidate failed; previous baseline restored and verified' >&2;exit 68
fi
echo 'rollback uncertain; retained pending marker, no automatic retry' >&2;exit 69
