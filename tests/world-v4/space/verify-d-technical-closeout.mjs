/** Final five-line technical intake index: verify existing real evidence
 * identities, never rerun unchanged full flights or activate permissions. */
import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
const D='f4b950ad775aa6ea344c955b19d8d05ffc83c7b5',C='097d1bbc4a68a30032d5e17a9dab931d422c5a91',AB='cd57638c935c2177b8af5a4ad0ef1467fa4d30cf',B='assets-source/world-v4/review-d6-pre/';
const git=args=>execFileSync('git',args,{maxBuffer:80*1024*1024}),blob=(ref,p)=>git(['show',ref+':'+p]),sha=b=>createHash('sha256').update(b).digest('hex'),read=(ref,p)=>JSON.parse(blob(ref,p));
const files={};
function r(n){const b=blob(D,B+n);files[B+n]=sha(b);return JSON.parse(b);}
const entry=r('d-firstpiece-entry-contract.json'),sky=r('d06-entry-closure-receipt.json'),tower=r('d06-original-tower-entry-receipt.json'),station=r('d10-original-entry-chain-receipt.json'),base=r('d10-stable-station-base.json'),groups=r('d10-stable-station-groups.json'),portals=r('d10-stable-station-portals.json'),core=r('d10-stable-station-core.json'),boundary=r('d10-stable-station-boundary.json');
const originalSources={},crlfPaths=[];
for(const [p,h]of Object.entries(entry.sourceHashes)){
 const b=blob(D,p),digest=sha(b);
 if(digest!==h){assert(p.endsWith('.json'));assert.equal(sha(Buffer.from(b.toString('utf8').replace(/\r?\n/g,'\r\n'))),h,p);crlfPaths.push(p);}
 originalSources[p]=digest;
}
assert.equal(sky.placementCount,174);assert.equal(sky.requiredWholeChunks.length,8);assert.equal(entry.sky.placementCount,174);assert.equal(entry.sky.old112PieceIsInsufficient,true);
assert.equal(tower.lockedOriginalGatePreserved,true);assert.equal(Object.keys(groups).length,39);assert.equal(portals.length,19);
assert(station.occupiedRideRejected&&station.prematureExitRejected);
assert(base.protected.canonical.oldGatePermissionsUnchanged&&base.protected.canonical.originalFiveCabinsUnchanged);
assert.equal(entry.mountAllowed,false);assert.equal(entry.authority,null);assert.equal(base.mountAllowed,false);
const donor=r('d02-fixed-donor-closure-v2.json'),donorS=r('d02-fixed-donor-v2-provider-receipt.json'),furniture=r('d02-furniture-continuous-sweep-receipt.json');
assert.equal(donor.selectionDigest,donorS.selectionDigest);assert.equal(donor.doors.length,6);assert.equal(furniture.rows.length,6);assert(donorS.zeroResidual&&donorS.rows.every(x=>x.closedCenter&&x.openBlocked.length===0));
const flight=r('d19-expedition-berth-voyage-receipt.json'),perf=r('d19-frame-cache-receipt.json'),interlocks=r('d19-expedition-interlocks-receipt.json'),walk=r('d19-x01-ramp-walk-ab-receipt.json'),battle=r('d22-combat-events-receipt.json'),mission=r('d22-mission-berth-receipt.json'),equivalence=r('d20-combat-equivalence-receipt.json');
assert(flight.sameExactBerth&&flight.stats.denied===0&&perf.bitExact&&battle.allEightDeterministic&&mission.sharedTick&&equivalence.bitExact);
const lockPath='assets-source/world-v4/research/space-terrain-lab/c17-ring-route-lock.json',lock=read(C,lockPath),cR7Path='assets-source/world-v4/research/space-terrain-lab/c17-r7-browser-lod-receipt.json',cR7=read(C,cR7Path),dTerrain=r('d18-c17-composed-route-receipt.json');
for(const [n,h]of [['d18-ring-route-receipt.json',lock.routeSha256],['d18-ring-scene-receipt.json',lock.sceneSha256]])assert.equal(sha(blob(lock.referenceD,B+n)),h);
assert.equal(lock.rows.length,6);for(const a of lock.rows){const b=dTerrain.rows.find(b=>a.site===b.site);assert(b);assert.equal(a.route.sourceDigest,b.sourceDigest);assert.equal(a.route.meshHash,b.meshHash);assert.equal(a.scene.sourceDigest,b.sourceDigest);assert.equal(a.scene.meshHash,b.meshHash);}
assert.equal(cR7.tests.fail,0);
for(const n of ['d06-stable-sky-package-receipt.json','d05-sky-frame-receipt.json','d07-joint-pressure-receipt.json','d08-cargo-single-lease-receipt.json','d09-four-ship-receipt.json','d10-stable-station-expedition.json','d13-stable-selection-base.json','d19-station-transit-envelope-receipt.json','d19-expedition-berth-provider-receipt.json'])r(n);
for(const p of ['flight.ts','system.ts','expedition-interlocks.ts','mission-berth.ts','mission-session.ts','combat.ts','berth-transit.ts','gear-motion.ts','ramp-motion.ts','hull-transit.ts','terrain-bridge.ts','vendor/inertialref/NOTICE','vendor/inertialref/LICENSE','vendor/inertialref/UPSTREAM.json']){
 const f='tools/asset-pipeline/import-source/sky-space-core/'+p;files[f]=sha(blob(D,f));
}
const out={schema:'uw.d.technical-closeout-candidate.v1',sourceD:D,observedAB:AB,observedC:C,candidateOnly:true,mountAllowed:false,authority:null,files,originalEntrySourceHashes:originalSources,normalizedCRLFPaths:crlfPaths,donor:{revision:donor.revision,selectionDigest:donor.selectionDigest,geometryCommit:donor.geometryCommit,independentCPrevious:donor.independentCReceiptOriginalCommit,awaitNewCReview:true},sky:{wholeChunks:sky.requiredWholeChunks,placements:sky.placementCount,originalReturnMetres:tower.metres,originalGatePreserved:true},station:{rooms:Object.keys(groups).length,portals:portals.length,corePlacements:core.placementIds.length,originalReturnMetres:station.metres,originalFiveCabins:true,selectionDigest:base.selectionDigest},x01:{tick:flight.tick,freeChecks:flight.freeChecks,rejected:flight.stats.denied,walkFrames:walk.frames,interlockPositive:interlocks.positive,interlockNegative:interlocks.negative,sharedTick:mission.sharedTick},combat:{cases:equivalence.cases,bitExact:equivalence.bitExact,structuredEvents:battle.rows.reduce((a,b)=>a+b.facts,0)},terrain:{C,lockSha256:sha(blob(C,lockPath)),r7ReceiptSha256:sha(blob(C,cR7Path)),matchedSites:6,stitchedGapM:cR7.stitchedGapM,scope:'C R7 reported actual worker; D verifies locked source identities, does not rerun browser'},scope:'Existing frozen assets and candidate APIs; no live mounting, no full ship live walking, no actual combat-flight authority, no true device FPS. AB must recheck selected leases, actual occupancy/pressure, entry and return, unique authority and rollback.'};
out.selectionDigest=sha(Buffer.from(JSON.stringify(out)));
console.log('D_TECHNICAL_CLOSEOUT '+JSON.stringify(out));
