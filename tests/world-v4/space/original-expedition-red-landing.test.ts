import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadOriginalExpeditionRedLanding,originalRedLandingChunk} from '../../../src/client/engine/world/original-expedition-red-landing';
import {createGoalARegionScene,supportAtRegion} from '../../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
const fetchBytes=async(uri:string)=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer;
test('the original red landing client selection reproduces canonical 2m source, anchors and seams',async()=>{
 const r=await loadOriginalExpeditionRedLanding({fetchBytes}),s=r.sourceGridSurfaces.get(originalRedLandingChunk)!;
 const old=createGoalARegionScene('alien-red-landing',2);
 try{
  assert.equal(r.registry.chunks[0].instances.length,2);assert.equal(r.visualDependencies.size,2);
  const loader=new DomainLoader({app:{root:new Entity('red-landing-check')} as unknown as Application,support:new SupportIndex(),containers:{} as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models'});
  loader.indexVerifiedSelection(r);
  assert.equal(loader.getSlot(originalRedLandingChunk)?.state,'indexed','approved bytes pass the real loader V/S pin checks without granting a domain');
  assert.equal(loader.getPortals(r.registry.domainId).length,0);
  for(const e of [0,63.99,64,64.01,127.25,191.99,212.3,320,511.9,512])for(const n of [0,63.99,64,64.01,128,199.99,210,367.5,511,512]){
   const q=s.sample(e,n),a=supportAtRegion(old,e,n)!;
   assert.equal(q?.heightH,a.height,`E${e} / N${n}`);assert.deepEqual(q?.normal,[a.normalEast,a.normalNorth,a.normalUp]);
  }
  for(const e of [64,80]){const h=s.sample(e,64)!.heightH;assert.equal(s.walkSupport?.({east:e,north:64,standH:h,radius:.28,maxStep:.2}),h);}
  assert.equal(s.sample(-.001,64),null);assert.equal(s.sample(512.001,64),null);
 }finally{old.dispose();}
});
test('unreviewed support bytes do not admit the client selection',async()=>{
 await assert.rejects(loadOriginalExpeditionRedLanding({async fetchBytes(uri){const b=await fetchBytes(uri);new Uint8Array(b)[0]^=1;return b;}}),/asset pin mismatch/);
});
