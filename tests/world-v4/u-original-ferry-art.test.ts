import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {originalFerrySelection,originalFerryPin,syncOriginalFerryArt} from '../../src/client/engine/world/original-ferry-selection';
import {originalFerryRoot,originalFerryChunk} from '../../src/client/engine/world/original-ferry-interaction';
import {secondMineToLocal} from '../../src/shared/underground-second-mine-presence-domain';
test('pinned original ferry mounts as one moving V owner, never an S or landing grant',async()=>{
 const bytes=await readFile('public'+originalFerryPin.uri);
 assert.equal(bytes.length,originalFerryPin.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),originalFerryPin.sha256);
 const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 assert.equal(j.images.length,3);assert.equal(j.meshes.length,4);
 assert(j.nodes.some((n:any)=>n.name==='single-pole-ferry/pole-pivot'));
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex();
 const containers={currentGeneration:0,async load(k:LoadKey){assert.equal(k.contentHash,originalFerryPin.sha256);assert.equal(k.byteLength,bytes.length);
  return {key:loadKeyOf(k),instantiate:(name:string)=>{const e=new Entity(name);e.addChild(new Entity('single-pole-ferry/pole-pivot'));return e}};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(originalFerrySelection());const lease=await loader.stageWorkset([originalFerryChunk]);
 try{
  assert(lease.ready());const roots=loader.getSlot(originalFerryChunk)?.mounted?.roots;assert(roots?.length===1);const boat=roots![0]!;
  assert.equal(boat.name,originalFerryRoot);assert.equal(support.diagnostics.analyticSurfaces,0);assert.equal(support.size,0);
  assert.equal(syncOriginalFerryArt(roots,undefined),undefined);assert.equal(boat.enabled,false);
  const v={revision:4,state:'traveling-to-far',progress:.5,owned:true,exitReady:false} as const;
  const visual=syncOriginalFerryArt(roots,v)!;assert(boat.enabled);
  const p=secondMineToLocal(visual);assert(Math.abs(p.north-137)<1e-7);assert(Math.abs(p.height+.18)<1e-7);
  assert.equal(lease.query({domainId:'underground/mine-2',...visual}),false);
  assert.equal(syncOriginalFerryArt(roots,{...v,owned:false}),undefined);assert(boat.enabled);
 }finally{lease.release();}
 assert.equal(root.children.length,0);
});
