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
wait_healthy(){
 for i in {1..120}; do
   read -r active state < <(docker inspect -f '{{.State.Running}} {{.State.Health.Status}}' "$cid")
   [[ $state != healthy ]] || break
   if [[ $active != true || $state == unhealthy || $i == 120 ]]; then docker logs --tail 30 "$cid"; exit 1; fi
   sleep 2
 done
 [[ $(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$cid") == "$sha" ]]
}
for mode in off on; do
 cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE="$mode" "$iid")
 wait_healthy
 docker exec "$cid" node -e 'if(process.versions.node!=="22.22.0"||process.getuid()===0) process.exit(1);console.log(process.version,process.getuid())'
 docker exec "$cid" node tools/verify-v4-package.mjs --image
 docker exec "$cid" node tools/verify-ice-palace-package-mode.mjs --disabled
 docker exec "$cid" node --import tsx tools/verify-c-scoped-native-package-mode.mjs --disabled
 if [[ $mode == off ]]; then docker exec "$cid" node --import tsx tools/verify-native-space-candidates.mjs; docker exec "$cid" node tools/verify-native-underground-candidates.mjs; docker exec "$cid" node --import tsx tools/verify-x01-d19-runtime-closure.mjs; fi
 printf 'PASS mode=%s SHA=%s image=%s\n' "$mode" "$sha" "$iid"
 clean; cid=
done

# Native puzzle is an explicit isolated-preview opt-in, never an ordinary
# release flag. A misconfigured public/formal image must fail before serving.
cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE=on -e UW4_NATIVE_ICE_PUZZLE_CANDIDATE=on "$iid")
for i in {1..30}; do
 [[ $(docker inspect -f '{{.State.Running}}' "$cid") == true ]] || break
 sleep 1
done
[[ $(docker inspect -f '{{.State.Running}}' "$cid") == false ]]
[[ $(docker inspect -f '{{.State.ExitCode}}' "$cid") != 0 ]]
denial=$(docker logs "$cid" 2>&1)
[[ "$denial" == *'Native ice puzzle requires isolated mounted preview'* ]]
printf 'PASS ice puzzle formal opt-in rejected SHA=%s image=%s\n' "$sha" "$iid"
clean; cid=
# Verify only the new isolated-mode route/config pins; do not repeat all 250
# default-mode HTTP checks or treat this as a gameplay receipt.
cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE=on -e UW4_PREVIEW_GUEST_COOKIE=on -e UW4_NATIVE_ICE_PUZZLE_CANDIDATE=on -e UW4_NATIVE_D07_CANDIDATE=on -e UW4_NATIVE_D07_SERVICE_CANDIDATE=on -e UW4_NATIVE_D09_EXPEDITION_CANDIDATE=on -e UW4_NATIVE_D09_FLEET_CANDIDATE=on -e UW4_NATIVE_D19_THRESHOLD_CANDIDATE=on -e UW4_NATIVE_D19_DYNAMIC_CANDIDATE=on "$iid")
wait_healthy
docker exec "$cid" node tools/verify-ice-palace-package-mode.mjs --enabled
docker exec "$cid" node --import tsx --input-type=module -e 'import assert from "node:assert/strict";import {D19_THRESHOLD_VISUAL,D19_THRESHOLD_VARIANT,D19_THRESHOLD_SUPPORT} from "./src/shared/world-v4/space/d19-threshold-source.ts";for(const path of [D19_THRESHOLD_VISUAL.uri,...[D19_THRESHOLD_VARIANT,D19_THRESHOLD_SUPPORT].map(x=>"/__uw4/native-d07-source/"+x.path)])for(const method of ["HEAD","GET"])assert.equal((await fetch("http://127.0.0.1:8090"+path,{method,signal:AbortSignal.timeout(10000)})).status,404,"unselected D19 source exposed "+path);console.log("PASS D19 selected-only resources closed before selection");'
# The historical X01 mission scene uses the same exact expedition hull
# (x01-mission-scene.ts, x01-landing-kit-pins.ts); it remains available after
# the D19 cabin owner retires. The other twelve dynamic-only source paths
# must stay private before selection. This is not a departure/mount grant.
docker exec "$cid" node --import tsx --input-type=module -e '
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {D19_LANDING_SOURCE_PINS,D19_LANDING_GEAR_PIN} from "./src/shared/world-v4/space/d19-landing-source.ts";
import {D19_BERTH_ROUTE_PIN,D19_BERTH_MOTION_PINS} from "./src/shared/world-v4/space/d09-expedition-support.ts";
import {x01LandingKitPins} from "./src/shared/world-v4/space/x01-landing-kit-pins.ts";
const pins=new Map();
for(const [path,bytes,sha256] of [...D19_LANDING_SOURCE_PINS,[D19_LANDING_GEAR_PIN.uri,D19_LANDING_GEAR_PIN.bytes,D19_LANDING_GEAR_PIN.sha256],...[D19_BERTH_ROUTE_PIN,...D19_BERTH_MOTION_PINS].map(p=>[p.path,p.bytes,p.sha256])]){
 const prior=pins.get(path);if(prior)assert.deepEqual(prior,{bytes,sha256});pins.set(path,{bytes,sha256});
}
assert.equal(pins.size,13);
const shared=[...pins.keys()].filter(path=>x01LandingKitPins.some(p=>p.uri===path));
assert.deepEqual(shared,["/models/world-v4/space/d19-landing-kit/expedition.glb"]);
const get=(path,method)=>fetch("http://127.0.0.1:8090"+path,{method,redirect:"error",signal:AbortSignal.timeout(10000)});
let privateChecks=0;
for(const [source,pin] of pins){
 const path=source.startsWith("/models/")?source:"/__uw4/native-d07-source/"+source;
 if(source===shared[0]){
  const publicPin=x01LandingKitPins.find(p=>p.uri===source);
  assert.equal(publicPin.role,"expedition");assert.equal(publicPin.bytes,pin.bytes);assert.equal(publicPin.sha256,pin.sha256);
  for(const method of ["HEAD","GET"]){
   const r=await get(path,method);assert.equal(r.status,200,"historical X01 mission V must remain available");
   assert.equal(Number(r.headers.get("content-length")),pin.bytes);
   if(method==="GET"){const b=Buffer.from(await r.arrayBuffer());assert.equal(b.length,pin.bytes);assert.equal(createHash("sha256").update(b).digest("hex"),pin.sha256);}
  }
 }else for(const method of ["HEAD","GET"]){assert.equal((await get(path,method)).status,404,"unselected D19 dynamic source exposed "+path);privateChecks++;}
}
assert.equal(privateChecks,24);
console.log(JSON.stringify({scope:"unselected D19 HTTP only; no gameplay authority",privatePaths:12,privateChecks,exactHistoricalMissionV:shared[0]}));
'
printf 'PASS ice puzzle isolated preview SHA=%s image=%s\n' "$sha" "$iid"
clean; cid=

# Native C source variants are review-only unless one exact isolated visitor
# is explicitly selected. Synthetic fixture identifier, never a real guest.
c_fixture_visitor=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE=on -e UW4_NATIVE_C_APERTURE_CANDIDATE=river -e UW4_NATIVE_C_APERTURE_VISITOR="$c_fixture_visitor" "$iid")
for i in {1..30}; do
 [[ $(docker inspect -f '{{.State.Running}}' "$cid") == true ]] || break
 sleep 1
done
[[ $(docker inspect -f '{{.State.Running}}' "$cid") == false ]]
[[ $(docker inspect -f '{{.State.ExitCode}}' "$cid") != 0 ]]
denial=$(docker logs "$cid" 2>&1)
[[ "$denial" == *'Native C aperture requires exact isolated mounted preview visitor'* ]]
clean; cid=
for c_group in river city; do
 cid=$(docker run -d --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m -e UW4_MOUNTED_RELEASE=on -e UW4_PREVIEW_GUEST_COOKIE=on -e UW4_NATIVE_C_APERTURE_CANDIDATE="$c_group" -e UW4_NATIVE_C_APERTURE_VISITOR="$c_fixture_visitor" "$iid")
 wait_healthy
 docker exec "$cid" node --import tsx tools/verify-c-scoped-native-package-mode.mjs "--$c_group"
 printf 'PASS isolated C group=%s SHA=%s image=%s\n' "$c_group" "$sha" "$iid"
 clean; cid=
done
