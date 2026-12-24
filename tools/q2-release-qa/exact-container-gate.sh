#!/usr/bin/env bash
# Run on an approved isolated Docker validation host, never production. No bind mounts or public ports.
set -euo pipefail
sha=${1:?pass full immutable candidate SHA}
ref=${UW4_APPROVED_REF:?pass exact approved refs/heads/... or refs/remotes/...}
base=${UW4_REQUIRED_BASE:?pass approved full base SHA}
root=$(git rev-parse --show-toplevel)
cd "$root"
node tools/verify-v4-source.mjs "$root" "$root" "$ref" "$sha" "$base" --checkout --context
expected_context=${UW4_ISOLATED_DOCKER_CONTEXT:?explicitly select a non-production validation context}
[[ $(docker context show) == "$expected_context" ]]
[[ $sha =~ ^[0-9a-f]{40}$ && $(git rev-parse --verify "$sha^{commit}") == "$sha" ]]
docker info >/dev/null
tag="unwritten-v4-qa:$sha"
git -c core.autocrlf=false -c core.eol=lf archive "$sha" | docker build --build-arg "TOWN_RELEASE=$sha" -f tools/Dockerfile.v4-candidate -t "$tag" -
iid=$(docker image inspect -f '{{.Id}}' "$tag")
cid=
clean(){ [[ -z $cid ]] || docker rm -f "$cid" >/dev/null; }
trap clean EXIT
for mode in off on; do
 cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE="$mode" "$iid")
 for i in {1..120}; do
   read -r active state < <(docker inspect -f '{{.State.Running}} {{.State.Health.Status}}' "$cid")
   [[ $state != healthy ]] || break
   if [[ $active != true || $state == unhealthy || $i == 120 ]]; then docker logs --tail 30 "$cid"; exit 1; fi
   sleep 2
 done
 [[ $(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$cid") == "$sha" ]]
 docker exec "$cid" node -e 'if(process.versions.node!=="22.22.0"||process.getuid()===0) process.exit(1);console.log(process.version,process.getuid())'
 docker exec "$cid" node tools/verify-v4-package.mjs --image
 if [[ $mode == off ]]; then docker exec "$cid" node --import tsx tools/verify-native-space-candidates.mjs; docker exec "$cid" node tools/verify-native-underground-candidates.mjs; fi
 printf 'PASS mode=%s SHA=%s image=%s\n' "$mode" "$sha" "$iid"
 clean; cid=
done
