import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {originalDepthPortal,isOriginalDepthPortal} from '../../src/client/engine/world/original-depth-portals';
import {loadOriginalR30Corridors} from '../../src/client/engine/world/original-r30-corridors';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {originalR30WireFoot} from '../../src/client/engine/network/original-r30-wire-foot';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {undergroundTransferConnections} from '../../tools/voxel-tavern/town-blockout/underground-world-transfer-policy';
import {r30LinkPoint,r30LinkPassage} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const ramps=undergroundTransferConnections.filter(c=>c.id.includes('/ramp-'));
test('eight ordinary portal offers use exact server thresholds and reject skips or unready domains',()=>{
 assert.equal(ramps.length,8);
 for(const l of ramps){
  const o={domain:l.fromDomain,foot:l.departure,grounded:true,locked:false,admitted:()=>true,sourceReady:()=>true};
  const p=originalDepthPortal(o)!;assert(p);assert.equal(p.toDomain,l.toDomain);assert.deepEqual(p.targetFoot,l.landing);assert.equal(p.radius,.45);assert(isOriginalDepthPortal(p));
  assert(!isOriginalDepthPortal({...p,targetFoot:{...p.targetFoot,height:p.targetFoot.height!+1}}));
  assert(!originalDepthPortal({...o,grounded:false}));assert(!originalDepthPortal({...o,locked:true}));assert(!originalDepthPortal({...o,admitted:d=>d!==l.toDomain}));assert(!originalDepthPortal({...o,sourceReady:()=>false}));
  assert(!originalDepthPortal({...o,foot:{...o.foot,height:o.foot.height+.46}}));
 }
 assert(!ramps.some(p=>p.fromDomain==='underground/mine-2'&&p.toDomain==='underground/warrior-city'));
});
test('fixed old corridor bytes mount in the real loader; walk both original slopes and exact receiving feet',async()=>{
 const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
 const c=await loadOriginalR30Corridors({fetchBytes:get});
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),containers={currentGeneration:0,async load(k:LoadKey){const b=await readFile('public'+k.uri.split('?')[0]);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};},acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',fetchSidecarBytes:get,yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(c);
 let samples=0,frames=0,metres=0,rimRejectedByCentre=0;
 for(const r of c.links){
  const lease=await loader.stageWorkset([r.chunkId]);
  try{
   assert(lease.ready());const l=r.parameters;
   for(let i=0;i<=Math.ceil(l.length*4);i++)for(const lane of [-1,0,1]){
    const p=r30LinkPoint(l,Math.min(i/4,l.length),lane)!;const hit=support.query({...p,domainId:r.domainId,heightH:p.height+.04,maxDrop:.08});
    assert(hit&&Math.abs(hit.topH-p.height)<.001);assert(r30LinkPassage(l,p.east,p.north,.27,1.8));assert(!support.bodyBlocked({...p,domainId:r.domainId,standH:p.height,radius:.27,bodyHeight:1.8}));samples++;
   }
   for(const reverse of [false,true]){
    const start=r30LinkPoint(l,reverse?l.length-.25:.25)!,end=r30LinkPoint(l,reverse?.25:l.length-.25)!;
    const sim=new LocalWalkSim(start,support);sim.setDomainId(r.domainId);
    for(let i=0;i<Math.ceil(l.length/(WALK_METRES_PER_SECOND/60))+100;i++){
     const p=sim.pose,de=end.east-p.east,dn=end.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{right:de/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     assert(q.grounded&&sim.blockedCount===0);
     const certified=r30LinkPassage(l,q.east,q.north,.27,1.8)!;
     if(Math.abs(q.height-certified.floor)>.040)rimRejectedByCentre++;
     const wire=originalR30WireFoot(r.domainId,q,support);
     assert(wire.original&&wire.foot,'same exact mounted corridor floor');
     assert(Math.abs(Math.round(wire.foot.height*100)/100-certified.floor)<=.0051);
     assert.equal(wire.foot.east,q.east);assert.equal(wire.foot.north,q.north);
     frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
    }
    assert(Math.hypot(sim.pose.east-end.east,sim.pose.north-end.north)<.001);
    const p=originalDepthPortal({domain:r.domainId,foot:sim.pose,grounded:true,locked:false,admitted:()=>true,sourceReady:a=>lease.query({domainId:r.domainId,...a.sourceAnchor,height:a.sourceAnchor.height!})});
    assert(p&&p.toDomain===(reverse?ramps.find(a=>a.id===l.id+'/ramp-exit-start')!.toDomain:ramps.find(a=>a.id===l.id+'/ramp-exit-end')!.toDomain));
   }
  }finally{lease.release();}
  assert.equal(support.diagnostics.analyticSurfaces,0);
  assert.deepEqual(originalR30WireFoot(r.domainId,r.parameters.start,support),{original:true});
 }
 assert(rimRejectedByCentre>3800,'production walking previously emitted >4 cm above the server centre');
 console.log('U original corridors '+JSON.stringify({samples,frames,metres,rimRejectedByCentre,blocked:0}));
});
