import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {loadOriginalFirstBed} from '../../src/client/engine/world/original-first-bed-intake';
import {firstWinchChunk} from '../../src/client/engine/world/original-first-winch-intake';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';

test('accepted cover controls original west collision and machinery; foreign, absent and retired rigs cannot act',async()=>{
 const http=await createWestCraterStatic('public/models'),bytes=async(uri:string)=>{const p=await http.read(uri.split('?')[0]);assert(p);return Uint8Array.from(p.bytes).buffer};
 const sel=await loadOriginalFirstBed(new AbortController().signal,bytes),w=sel.prepareWinch();
 const ground=new SupportIndex(),app={root:new Entity('scoped-well-test')} as unknown as Application;
 const loaded:string[]=[];
 // No browser renderer: decode the actual GLB scene graph, adapt only the light component.
 const containers={currentGeneration:0,async load(k:LoadKey){
  const b=Buffer.from(await bytes(k.uri));assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.push(k.uri);
  const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
  return {key:loadKeyOf(k),instantiate:(name:string)=>{
   const root=new Entity(name);
   const nodes:Entity[]=g.nodes.map((n:{name:string})=>new Entity(n.name));
   g.nodes.forEach((n:{children?:number[];extensions?:{KHR_lights_punctual?:{light:number}}},i:number)=>{
    for(const id of n.children??[])nodes[i]!.addChild(nodes[id]!);
    const light=n.extensions?.KHR_lights_punctual?.light;
    if(light!==undefined){const component={entity:nodes[i],intensity:g.extensions.KHR_lights_punctual.lights[light].intensity};Object.defineProperty(nodes[i],'light',{value:component});nodes[i]!.findComponents=(()=>[component]) as never;}
   });
   for(const id of g.scenes[g.scene??0].nodes)root.addChild(nodes[id]!);return root;
  }};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app,support:ground,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(w);assert.equal(w.anchors.length,1);assert(!w.live());
 const lease=await loader.stageWorkset([firstWinchChunk]);try{
  assert(lease.ready());assert.equal(new Set(loaded).size,3);const roots=loader.getSlot(firstWinchChunk)!.mounted!.roots;
  const q={east:-120,north:185,heightH:-23,maxDrop:4,domainId:'west'};
  const snapshot={domainId:'west' as const,domainRevision:1,revision:2,coverOpen:false,elapsedMs:0,now:0};
  assert.throws(()=>w.present([new Entity('unrelated-rig')],snapshot),/shaft node absent/);
  assert(!w.live());assert.equal(ground.query(q),null);w.present(roots,undefined);assert(!w.live());
  w.present(roots,snapshot);assert(w.live());assert(ground.query(q));w.present(roots,undefined);assert(!w.live());assert.equal(ground.query(q),null);w.present(roots,{...snapshot,coverOpen:true});assert.equal(ground.query(q),null);
  assert(w.rim({east:-123,north:185,height:-24.22},{east:-120,north:185}));
  w.present(undefined,undefined);assert(!w.live());assert.equal(ground.query(q),null);
 }finally{lease.release();}assert.equal(ground.diagnostics.analyticSurfaces,0);
});
