import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadOriginalGa21Expedition,originalGa21ExpeditionDomains} from '../../../src/client/engine/world/original-expedition-red-landing';
import {createGoalARegionScene,supportAtRegion} from '../../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
const fetchBytes=async(uri:string)=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer;
for(const domain of originalGa21ExpeditionDomains.filter(d=>d!=='alien-red-landing'))test(domain+' uses original room support, placement origin and read-only registry',async()=>{
 const r=await loadOriginalGa21Expedition(domain,{fetchBytes}),c=r.registry.chunks[0],s=r.sourceGridSurfaces.get(c.chunkId)!;
 const old=createGoalARegionScene(domain,2);
 try{
  const {east:E,north:N}=old.domain.sampleOrigin;
  for(const instance of c.instances)assert.deepEqual(instance.transform.position,[E,N,0]);
  assert.deepEqual(c.bounds.min,[E,N,0]);assert.deepEqual(c.bounds.max,[E+512,N+512,512]);
  for(const e of [0,63.99,64,64.01,127.25,191.99,212.3,320,511.9,512])for(const n of [0,63.99,64,64.01,128,199.99,210,367.5,511,512]){
   const q=s.sample(E+e,N+n),a=supportAtRegion(old,E+e-E,N+n-N)!;
   assert.ok(q&&Math.abs(q.heightH-a.height)<1e-10,`E${e}/N${n}`);assert.deepEqual(q?.normal,[a.normalEast,a.normalNorth,a.normalUp]);
  }
  for(const e of [64,80]){const h=s.sample(E+e,N+64)!.heightH;assert.equal(s.walkSupport?.({east:E+e,north:N+64,standH:h,radius:.28,maxStep:.2}),h);}
  assert.equal(s.sample(E-.001,N+64),null);assert.equal(s.sample(E+512.001,N+64),null);
  const loader=new DomainLoader({app:{root:new Entity(domain+'-check')} as unknown as Application,support:new SupportIndex(),containers:{} as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models'});
  loader.indexVerifiedSelection(r);assert.equal(loader.getSlot(c.chunkId)?.state,'indexed');assert.deepEqual(loader.getPortals(domain),[]);
 }finally{old.dispose();}
});
