import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {readVerifiedD09Expedition} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {readVerifiedD07Candidate,d07NativeApproachCandidate} from '../../../src/client/engine/world/d07-native-approach-candidate';
import {d07NativeServiceCandidate} from '../../../src/client/engine/world/d07-native-service-candidate';
import {d09NativeExpeditionSelection,d09NativeExpeditionChunk,createD09ExpeditionPresentation} from '../../../src/client/engine/world/d09-native-expedition-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n.split('?')[0]:n)).buffer;
test('D09 near native selection stages 22 exact placements separately and does not double-own service seam',async()=>{
 const [v,h,s,a,base]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD09Candidate(read),readVerifiedD07ServiceRoute(read),readVerifiedD07Candidate(read),loadOriginalWeiyangRooms({fetchBytes:read})]);
 const service=d07NativeServiceCandidate(d07NativeApproachCandidate(base,a,()=>({left:0,right:0})),s,()=>0);
 let root:{setLocalPosition():void;setLocalRotation():void}|undefined={setLocalPosition(){},setLocalRotation(){}};
 const motion=createD09ExpeditionPresentation(()=>root,7),selected=d09NativeExpeditionSelection(v,h,s,motion.step);
 assert.equal(selected.registry.chunks[0]?.instances.length,22);assert.equal(selected.sourceGridSurfaces.size,1);
 const index=new SupportIndex(),r1=index.registerSurface(service.sourceGridSurfaces.get('original-weiyang-ring-lower')!),r2=index.registerSurface(selected.sourceGridSurfaces.get(d09NativeExpeditionChunk)!);
 const foot=(e:number,n:number,h=-6)=>({east:e,north:n,standH:h,radius:.28,maxStep:.22,domainId:'weiyang-hub'});
 try{
  for(const q of [foot(260.2,422),foot(260.4,422),foot(274,430)]){const h=index.queryAuthoredWalk(q);assert(typeof h==='number'&&Math.abs(h+6)<1e-9);}
  const hatchH=index.queryAuthoredWalk(foot(274,436.63,-5.92));assert(typeof hatchH==='number');const body={...foot(274,436.63,hatchH),bodyHeight:1.8};assert(index.bodyBlocked(body));
  const wire={domain:'weiyang-hub',domainRevision:7,phase:'open',revision:21,ship:'expedition',step:20,offer:null,actuating:false};
  assert(!motion.apply({...wire,ship:'escort'}));assert(motion.apply(wire));assert(!index.bodyBlocked(body));
  root=undefined;assert(index.bodyBlocked(body));
 }finally{r2();r1();}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
