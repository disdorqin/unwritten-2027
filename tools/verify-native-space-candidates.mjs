// Byte/selection check only. Does not mount a candidate or grant travel.
import assert from 'node:assert/strict';
import {verifyClosedD09Sources} from './verify-closed-d09-sources.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {d09OriginalAOPin,d09MobileAOPin} from '../src/shared/world-v4/space/d09-mobile-visual.ts';
import {readVerifiedD07Candidate} from '../src/shared/world-v4/space/d07-verified-candidate.ts';
import {readVerifiedD07ServiceRoute} from '../src/shared/world-v4/space/d07-service-route-support.ts';
import {readVerifiedD09Expedition} from '../src/shared/world-v4/space/d09-expedition-support.ts';
import {readVerifiedD09Candidate,d09Ships} from '../src/shared/world-v4/space/d09-hatch-geometry.ts';
const read=async p=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
const d07=await readVerifiedD07Candidate(read),d09=await readVerifiedD09Candidate(read),service=await readVerifiedD07ServiceRoute(read);
const expedition=await readVerifiedD09Expedition(read);assert.equal(expedition.placements.length,22);assert.equal(expedition.meshPins.length,20);
assert.equal(d07.service.length,2);assert.equal(service.placements,32);assert.equal(d09Ships.length,4);
assert(d07.parts.left.length&&d07.parts.right.length&&d09.leaf.length&&d09.mount.length);
const closedShips=await verifyClosedD09Sources();
for(const p of [d09OriginalAOPin,d09MobileAOPin]){const b=await read(p.uri);assert.equal(b.byteLength,p.bytes);assert.equal(createHash('sha256').update(Buffer.from(b)).digest('hex'),p.sha256);}
console.log(JSON.stringify({d07:{parts:Object.keys(d07.parts).length,service:d07.service.length},d09:{ships:d09Ships.length,expeditionPlacements:expedition.placements.length,exactMeshPins:expedition.meshPins.length,closedShips,mobileAOPin:d09MobileAOPin.sha256},service:{placements:service.placements,visual:service.visual,sidecars:service.sidecars},scope:'exact candidate-only V/S package, no mounted gameplay or production grant'}));
