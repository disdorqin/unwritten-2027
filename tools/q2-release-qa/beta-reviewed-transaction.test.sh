#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); t=$(mktemp -d);trap 'rm -rf -- "$t"' EXIT
export TOWN_PREVIEW_LOCK_FILE="$t/legacy.lock" PATH="$t/bin:$PATH" F6_T="$t"
mkdir -p "$t/bin" "$t/state";chmod 700 "$t/state"; touch "$TOWN_PREVIEW_LOCK_FILE"
sha=e8d108d4322c60c048986902933c8264cdb795d1
cat >"$t/bin/git" <<'MOCK'
#!/usr/bin/env bash
[[ "$*" == "ls-remote --exit-code --refs https://github.com/disdorqin/unwritten-2027.git refs/heads/town-v4-beta-release" ]] || exit 80
cat "$F6_T/ref"
MOCK
cat >"$t/adapter" <<'MOCK'
#!/usr/bin/env bash
set -eu
echo "$1" >> "$F6_T/log"
case "$1" in capture-live) cat "$F6_T/live" >"$3/previous";; verify-staged) [[ ${FAIL:-} != pre ]]; if [[ ${FAIL:-} == moved ]]; then echo moved >"$F6_T/ref"; fi;; switch) echo new >"$F6_T/live";; verify-public) [[ ${FAIL:-} != post && ${FAIL:-} != broken ]];; rollback) [[ ${FAIL:-} != broken ]]; cat "$3/previous" >"$F6_T/live";; verify-restored) [[ $(cat "$F6_T/live") == old ]];; esac
MOCK
chmod 700 "$t/bin/git" "$t/adapter"
prepare(){ printf '%s\trefs/heads/town-v4-beta-release\n' "$sha" >"$t/ref";echo old >"$t/live";: >"$t/log"; }
invoke(){ local rc=0; bash "$here/beta-reviewed-transaction.sh" "$sha" "$t/adapter" "$t/state" >/dev/null 2>&1 || rc=$?;[[ $rc == "$1" ]] || { echo "wanted $1 got $rc" >&2;exit 1; }; }
prepare; echo bad >"$t/ref"; invoke 66; [[ ! -s "$t/log" ]]
prepare; (exec 8<>"$TOWN_PREVIEW_LOCK_FILE";flock 8;invoke 75); [[ ! -s "$t/log" ]]
prepare; FAIL=pre invoke 67;! grep -qx switch "$t/log"; [[ $(cat "$t/live") == old ]]
prepare; FAIL=moved invoke 66;! grep -qx switch "$t/log"; [[ $(cat "$t/live") == old ]]
prepare; FAIL=post invoke 68; [[ $(cat "$t/live") == old && ! -e "$t/state/pending" ]];grep -qx preserve-beta "$t/log"
prepare; invoke 0; [[ $(cat "$t/live") == new && ! -e "$t/state/pending" ]]
prepare; FAIL=broken invoke 69; [[ -f "$t/state/pending" ]];: > "$t/log";invoke 76; [[ ! -s "$t/log" ]]
echo '7 mock scenarios passed; no real Docker, traffic, or player data'
