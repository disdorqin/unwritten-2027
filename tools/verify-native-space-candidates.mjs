// Byte/selection check only. Does not mount a candidate or grant travel.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isolatedCeremonyQaStart} from '../src/server/v4-isolated-ceremony-qa.ts';
import {verifyClosedD09Sources} from './verify-closed-d09-sources.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {d09OriginalAOPin,d09MobileAOPin} from '../src/shared/world-v4/space/d09-mobile-visual.ts';
import {readVerifiedD07Candidate} from '../src/shared/world-v4/space/d07-verified-candidate.ts';
import {readVerifiedD07ServiceRoute} from '../src/shared/world-v4/space/d07-service-route-support.ts';
import {readVerifiedD09Expedition} from '../src/shared/world-v4/space/d09-expedition-support.ts';
import {readVerifiedD09Candidate,d09Ships} from '../src/shared/world-v4/space/d09-hatch-geometry.ts';
const read=async p=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
// Newly restored source core is inside public/models, and its pin inside
// src/shared. Assert the exact image bytes rather than relying on COPY alone.
const digest=b=>createHash('sha256').update(b).digest('hex');
const pinBytes=await readFile('src/shared/original-ice-palace-core-pin.json');
assert.equal(pinBytes.length,2451);assert.equal(digest(pinBytes),'e94245f1b250290b5190390a287a688cae882a299f636e31713193e44bdae348');
const palace=JSON.parse(pinBytes.toString('utf8')),core='/models/world-v4/legacy/original-ice-palace-core-r1/core';
assert.equal(palace.schemaVersion,1);assert.equal(palace.assetId,'uw.town.original-ice-palace-core-r1.asset');
assert.equal(palace.chunkId,'original-ice-palace-core-r1');assert.equal(palace.visual.uri,core+'.glb');assert.equal(palace.support.uri,core+'-collision.json');
const [palaceV,palaceS]=await Promise.all([palace.visual,palace.support].map(async pin=>{
 const b=await readFile('public'+pin.uri);assert.equal(b.length,pin.bytes);assert.equal(digest(b),pin.sha256);return b;
}));
assert.equal(palaceV.readUInt32LE(0),0x46546c67);assert.equal(palaceV.readUInt32LE(4),2);assert.equal(palaceV.readUInt32LE(8),palaceV.length);
const jsonBytes=palaceV.readUInt32LE(12);assert(jsonBytes>0&&jsonBytes+20<=palaceV.length&&palaceV.readUInt32LE(16)===0x4e4f534a);
const gltf=JSON.parse(palaceV.subarray(20,20+jsonBytes).toString('utf8'));
assert.equal(gltf.meshes.length,palace.namedMeshes.length);
assert(![...(gltf.images??[]),...(gltf.buffers??[])].some(x=>x.uri),'unexpected external palace GLB dependency');
for(const d of Object.keys(palace.doors))assert(gltf.nodes.some(n=>n.name==='Ice palace '+d+' door'),'missing original palace visual door '+d);
const collision=JSON.parse(palaceS.toString('utf8'));
assert.equal(collision.schemaVersion,2);assert.equal(collision.assetId,palace.assetId);assert.deepEqual(collision.frame,{space:'world',axes:'ENH'});
assert.equal(collision.floors.length,palace.floors);assert.equal(collision.colliders.length,palace.blockers);assert.equal(collision.surfaces.length,palace.ramps);
assert.deepEqual(collision.colliders.slice(palace.staticBlockers),Object.values(palace.doors));
const validBox=b=>Array.isArray(b.min)&&Array.isArray(b.max)&&b.min.length===3&&b.max.length===3&&b.min.every((v,i)=>Number.isFinite(v)&&Number.isFinite(b.max[i])&&v<=b.max[i]);
assert([...collision.floors,...collision.colliders].every(validBox),'invalid original palace support bounds');
// The module must also exist inside the image. Release gate runs without the
// rehearsal clock: absent/off is unchanged and a stray timestamp fails closed.
assert(process.env.UW4_LOCAL_CEREMONY_QA===undefined||process.env.UW4_LOCAL_CEREMONY_QA==='off','release package gate forbids ceremony QA clock');
assert.equal(process.env.UW4_LOCAL_CEREMONY_QA_START_AT,undefined,'release package gate forbids ceremony QA timestamp');
assert.equal(await isolatedCeremonyQaStart({}),undefined);
assert.equal(await isolatedCeremonyQaStart({UW4_LOCAL_CEREMONY_QA:'off'}),undefined);
await assert.rejects(isolatedCeremonyQaStart({UW4_LOCAL_CEREMONY_QA_START_AT:'1798106400000'}),/explicit local rehearsal flag/);
await assert.rejects(isolatedCeremonyQaStart({UW4_LOCAL_CEREMONY_QA:'on',PRESENCE_HOST:'0.0.0.0'}),/isolated mounted secure localhost preview/);

const d07=await readVerifiedD07Candidate(read),d09=await readVerifiedD09Candidate(read),service=await readVerifiedD07ServiceRoute(read);
const expedition=await readVerifiedD09Expedition(read);assert.equal(expedition.placements.length,22);assert.equal(expedition.meshPins.length,20);
assert.equal(d07.service.length,2);assert.equal(service.placements,32);assert.equal(d09Ships.length,4);
assert(d07.parts.left.length&&d07.parts.right.length&&d09.leaf.length&&d09.mount.length);
const closedShips=await verifyClosedD09Sources();
for(const p of [d09OriginalAOPin,d09MobileAOPin]){const b=await read(p.uri);assert.equal(b.byteLength,p.bytes);assert.equal(createHash('sha256').update(Buffer.from(b)).digest('hex'),p.sha256);}
console.log(JSON.stringify({d07:{parts:Object.keys(d07.parts).length,service:d07.service.length},d09:{ships:d09Ships.length,expeditionPlacements:expedition.placements.length,exactMeshPins:expedition.meshPins.length,closedShips,mobileAOPin:d09MobileAOPin.sha256},service:{placements:service.placements,visual:service.visual,sidecars:service.sidecars},icePalace:{visualBytes:palaceV.length,supportBytes:palaceS.length,floors:palace.floors,blockers:palace.blockers,staticBlockers:palace.staticBlockers,closedDoors:Object.keys(palace.doors).length,externalDependencies:0,scope:'exact original core bytes, not gameplay'},ceremonyQa:{modulePackaged:true,defaultClockUnchanged:true,flaggedReleaseRejected:true},scope:'exact candidate-only V/S package, no mounted gameplay or production grant'}));
