import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {resolve} from 'node:path';
// Diagnostic only. No API to generate a permit, live seat or departure.
const assetRoot=resolve(process.env.F4_ASSET_ROOT??'.');
const read=(p,pin)=>{const file=resolve(assetRoot,p),b=readFileSync(file);assert.equal(createHash('sha256').update(b).digest('hex'),pin,file);return b};
const r=(n,p)=>JSON.parse(read('assets-source/world-v4/review-d6-pre/'+n+'.json',p));
const hull=r('d19-threshold-v2-hull-envelope-receipt','e1ebee2cb8a5c4aa43e46dcb790bed424bed0ca6ee3bd90b8ab1eb8910f30961'),g=r('d19-x01-threshold-v2-geometry-receipt','d8ec4edac7c8a051054f297fc2586d02d4721e3686e1998c29262768b088a2e9'),c=r('d19-x01-cockpit-ground-receipt','815e5a8c25aae96c26f9841346f8ec26b933b4f3b6f497b3329a25852a0b3075'),v=r('d19-threshold-v2-berth-voyage-receipt','2953f82c938df8dacbbd72f7e7636ede2a7ca7d243e17cdb7c2c9f7702e9051a'),controller=r('d19-x01-threshold-v2-controller-receipt','4ef655451365468553e8f4db6921411e4c20a13d82de50904d036bf2295a6bbc');
const f=r('d19-x01-threshold-v2-feet',g.feetSha256),asset=JSON.parse(read('assets-source/world-v4/space/d19-threshold-v2/variant.json',hull.variantSha256));
for(const p of [hull,g,c,v,controller,asset]){assert.equal(p.candidateOnly,true);assert.equal(p.mountAllowed,false);}
assert.equal(asset.sha256,g.thresholdSha256);assert.equal(asset.sidecarSha256,g.thresholdSidecarSha256);read('public'+asset.uri,asset.sha256);read(asset.sidecar,asset.sidecarSha256);
assert(hull.radialMarginM>0&&hull.aabbMarginM>0&&g.visualSupportTriangleMatch&&g.watertight&&!g.failures.length);
assert(v.authorityFixtureOnly&&!v.groundWalkingLive&&v.sameExactBerth&&v.actualFootReplaySha256===g.feetSha256);
assert(controller.out.pass&&controller.back.pass&&!controller.out.blocked&&!controller.back.blocked&&controller.final.grounded);
assert.equal(f.out.length+f.back.length,g.poses);
const near=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]))<.15;
assert(near(f.out[0],c.routeENH[0])&&near(f.out.at(-1),c.routeENH.at(-1))&&near(f.back.at(-1),f.out[0]));
console.log(JSON.stringify({assetRoot,candidateOnly:true,mountAllowed:false,liveSeat:false,poses:g.poses,cockpitAdjacentGroundENH:f.out[0],outsideRampGroundENH:f.out.at(-1),returnGroundENH:f.back.at(-1),radialMarginM:hull.radialMarginM,aabbMarginM:hull.aabbMarginM}));
