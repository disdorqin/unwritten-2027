import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {needsOriginalUpperShaftIntake,secondShaftDomain} from '../../../src/client/engine/world/original-second-shaft';
import {loadOriginalFirstBed,originalFirstBedChunk} from '../../../src/client/engine/world/original-first-bed-intake';
import {loadOriginalLowerReturn,lowerReturnChunks} from '../../../src/client/engine/world/original-lower-return-intake';
import {firstMineDownFoot,secondMineRegisteredFeet} from '../../../src/shared/underground-second-mine-presence-domain';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import type {ProtectedArrival} from '../../../src/client/engine/network/legacy-transport-bridge';

const mine='underground/mine',lower=secondShaftDomain,entry=secondMineRegisteredFeet.entry;
const up:ProtectedArrival={sourceDomain:lower,sourceRevision:1,targetDomain:mine,foot:{...firstMineDownFoot,yaw:0},receipt:{kind:'lift',tripId:1}};

test('cold lower-berth preflight warms its upper source before an offer, never remote unrelated rooms',()=>{
 assert(needsOriginalUpperShaftIntake(lower,1,entry,true,undefined));
 const protectedDuringCover=(a:ProtectedArrival)=>needsOriginalUpperShaftIntake(lower,1,entry,false,a);
 assert(protectedDuringCover(up));
 assert(!needsOriginalUpperShaftIntake(lower,1,secondMineRegisteredFeet.nearPier,true,undefined));
 assert(!needsOriginalUpperShaftIntake(lower,1,entry,false,undefined));
 assert(!needsOriginalUpperShaftIntake(mine,1,firstMineDownFoot,true,up));
 assert(!protectedDuringCover({...up,sourceRevision:2}));
 assert(!protectedDuringCover({...up,receipt:{kind:'ferry',tripId:1}}));
 assert(!protectedDuringCover({...up,sourceDomain:'underground/palace'}));
});

test('the enabled cold-return intake prepares the exact original upper V/S, never a second floor or a portal',async()=>{
 const get=async (uri:string)=>{
  const path=uri.split('?')[0]!;
  // The formal server maps this endpoint to the pinned original policy.
  const file=path.endsWith('/room-policy.json')?'assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json':'public'+path;
  return Uint8Array.from(await readFile(file)).buffer;
 };
 const signal=new AbortController().signal,idx=new SupportIndex();
 assert.equal(idx.query({domainId:mine,...firstMineDownFoot,heightH:-90.9,maxDrop:.25}),null);
 const bed=await loadOriginalFirstBed(signal,get);
 const upper=await loadOriginalLowerReturn(signal,bed.sourceGridSurfaces.get(originalFirstBedChunk)!,get,()=>undefined);
 const release=[...bed.sourceGridSurfaces.values(),...upper.sourceGridSurfaces.values()].map(s=>idx.registerSurface(s));
 try{
  const p=idx.query({domainId:mine,...firstMineDownFoot,heightH:-90.9,maxDrop:.25});
  assert.equal(p?.chunkId,lowerReturnChunks[0]);assert.equal(p?.topH,-91);
  assert.equal(idx.bodyBlocked({domainId:mine,...firstMineDownFoot,standH:-91,supportHeight:-91,radius:.27}),false);
  assert(!upper.registry.chunks.some(c=>c.domainId!==mine));
  assert.equal(idx.query({domainId:lower,...firstMineDownFoot,heightH:-90.9,maxDrop:.25}),null);
 }finally{release.forEach(r=>r());}
});
