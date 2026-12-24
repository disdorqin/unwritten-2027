import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {readVerifiedD07Candidate,d07NativeApproachCandidate} from '../../../src/client/engine/world/d07-native-approach-candidate';
import {d07NativeServiceCandidate,createD07ServicePresentation} from '../../../src/client/engine/world/d07-native-service-candidate';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {readD07ServicePacket,serviceLeafIds,d07ServiceGates} from '../../../src/shared/world-v4/space/d07-service-wire';
const read=async(name:string)=>Uint8Array.from(await readFile(name.startsWith('/models/')?'public'+name.split('?')[0]:name)).buffer;
test('native service uses exact 32 original placements, one support owner, exact external GLB pins and private revisioned movable roots',async()=>{
 const base=await loadOriginalWeiyangRooms({fetchBytes:read}),a=await readVerifiedD07Candidate(read),v=await readVerifiedD07ServiceRoute(read);
 const approach=d07NativeApproachCandidate(base,a,()=>({left:20,right:20}));
 const roots=new Map<string,{setLocalPosition():void;setLocalRotation():void}>(serviceLeafIds.map(id=>[id,{setLocalPosition(){},setLocalRotation(){}}]));
 const motion=createD07ServicePresentation(v,id=>roots.get(id),7);
 const selection=d07NativeServiceCandidate(approach,v,motion.step),id='original-weiyang-ring-lower';
 const lower=selection.registry.chunks.find(c=>c.chunkId===id)!,old=approach.registry.chunks.find(c=>c.chunkId===id)!;
 assert.equal(lower.instances.length,old.instances.length+32);assert.equal(selection.sourceGridSurfaces.size,approach.sourceGridSurfaces.size);
 assert.equal(v.visualDependencies.get('/models/world-v4/space/tls-v1/crate_a.glb')?.length,2);
 assert.deepEqual(selection.registry.chunks.filter(c=>c.chunkId!==id),approach.registry.chunks.filter(c=>c.chunkId!==id));
 const supports=selection.sourceGridSurfaces.get(id)!,index=new SupportIndex(),release=index.registerSurface(supports);
 const body=(north:number)=>({east:256,north,standH:-6,radius:.28,bodyHeight:1.8,domainId:'weiyang-hub'});
 try{
  assert.equal(index.queryAuthoredWalk({...body(422),maxStep:.03}),-6);assert(index.bodyBlocked(body(319.54)));
  const wire={domain:'weiyang-hub',domainRevision:7,revision:43,phase:'open',gate:'west',steps:Object.fromEntries(serviceLeafIds.map(k=>[k,d07ServiceGates.west.leaves.some(x=>x===k)?20:0])),offer:null,actuating:false};
  assert(readD07ServicePacket(wire));assert(motion.applyWire(wire));assert(!index.bodyBlocked(body(319.54)));assert(index.bodyBlocked(body(409.24)));
  assert(!motion.applyWire({...wire,domainRevision:8}));assert(!motion.applyWire({...wire,steps:{...wire.steps,'outfit-airlock-left':20}}));
  roots.delete(d07ServiceGates.west.leaves[1]);assert(index.bodyBlocked(body(319.54)));assert(!motion.applyWire(wire));
  roots.set(d07ServiceGates.west.leaves[1],{setLocalPosition(){},setLocalRotation(){}});assert(motion.applyWire(wire));assert(!index.bodyBlocked(body(319.54)));
 }finally{release();}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
