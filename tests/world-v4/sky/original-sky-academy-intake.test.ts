import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createOriginalSkyAcademyStatic} from '../../../src/server/original-sky-academy-static';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {originalSkyAcademySelection,originalSkyAnnexNeighbourhoodSelection} from '../../../src/client/engine/world/original-sky-academy-intake';
import type {CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {originalSkyAnnexLinkPieces} from '../../../src/shared/original-sky-annex-link-pins';
import {parseCollisionSidecar} from '../../../src/client/engine/physics/collision-sidecar';

test('registers the complete original closed academy against the regular pinned loader contract',()=>{
 const {registry,visualDependencies}=originalSkyAcademySelection();
 assert.equal(registry.domainId,'sky');
 const ids=registry.chunks.map(c=>c.chunkId);
 assert.equal(new Set(ids).size,4);
 assert(!ids.some(id=>originalSkyAnnexLinkPieces.some(p=>p.chunkId===id)),'no chunk ownership collision');
 const assets=registry.chunks.flatMap(c=>c.assets??[]);
 const instances=registry.chunks.flatMap(c=>c.instances);
 assert.equal(assets.length,15);assert.equal(instances.length,66);
 assert.equal(new Set(instances.map(i=>i.instanceId)).size,66);
 assert.equal(visualDependencies.size,15);
 assert(!instances.some(i=>i.assetId==='uw.sky.annex.terrain-0-0'),'incoming original tile already has support');
 for(const a of assets){
  assert((a.collision.byteLength??0)>0&&a.collision.sha256);
  assert.equal(a.collision.supportRequired,a.assetId==='uw.sky.academy.decks'||a.assetId.startsWith('uw.sky.annex.terrain-'));
  for(const v of a.visual.lods){
   const bytes=readFileSync('public'+v.uri);
   assert.equal(bytes.length,v.byteLength);
   assert.equal(createHash('sha256').update(bytes).digest('hex'),v.sha256);
   assert.deepEqual(visualDependencies.get(v.uri),[{uri:v.uri,bytes:v.byteLength,sha256:v.sha256}]);
  }
 }
 const academy=registry.chunks.find(c=>c.chunkId==='original-sky-academy-closed-r1')!;
 assert(academy.instances.some(i=>i.assetId==='uw.sky.academy.door-left'));
 assert(academy.instances.some(i=>i.assetId==='uw.sky.academy.door-right'));
 assert(registry.chunks.every(c=>!Object.hasOwn(c,'portals')),'geometry never grants travel');
});

test('mounts both modeled annex islands with their residential bridge ports and authored LOD pins',()=>{
 const {registry,visualDependencies}=originalSkyAnnexNeighbourhoodSelection();
 const island=registry.chunks.filter(c=>c.chunkId.startsWith('sky-v4-'));
 assert.equal(island.length,10,'both expansion islands and both residential bridges mount as one selection');
 assert.equal(island.reduce((n,c)=>n+c.instances.length,0),159);
 assert(island.some(c=>c.chunkId==='sky-v4-bridge-residential-ecology'));
 assert(island.some(c=>c.chunkId==='sky-v4-bridge-residential-craft'));
 assert.equal(visualDependencies.size,114);
 for(const id of ['uw.sky.dwelling.25.d-r5-aligned','uw.sky.dwelling.89.d-r5-aligned']){
  const asset=registry.sharedAssets?.[id];assert(asset,id);
  assert.deepEqual(asset.visual.lods.map(l=>l.level),[0,1],'authored house LOD is consumed by the selected runtime');
 }
 // The source package marks house interiors as reviewed candidates, not
 // runtime permissions. Keep portal/interaction authority out of Selection;
 // the greenhouse's physical opening remains traversable geometry only.
 const source=JSON.parse(readFileSync('assets-source/world-v4/sky/functional-islands-v1/index.json','utf8'));
 assert.equal(source.houses.length,2);
 assert(source.houses.every((house:{interiorRouteStatus:string})=>house.interiorRouteStatus==='D r5 verified candidate; no runtime permission'));
 assert.equal(source.interactions,undefined);
 assert.equal(source.roomPortalCandidates.length,1);
 assert(island.every(c=>!Object.hasOwn(c,'portals')&&!Object.hasOwn(c,'interactions')),
  'approved model geometry cannot silently grant a door, portal or gameplay interaction');
});

for(const neighborhood of [false,true])test('isolated sky router serves exactly '+(neighborhood?213:30)+' reviewed V/S routes',async()=>{
 const serve=createOriginalSkyAcademyStatic(process.cwd(),neighborhood);
 const server=createServer((req,res)=>{
  const uri=new URL(req.url??'/','http://127.0.0.1').pathname;
  if(!serve(req,res,uri))res.writeHead(404).end();
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();assert(address&&typeof address==='object');
 const base='http://127.0.0.1:'+address.port;
 const registry:CompiledRegistry=(neighborhood?originalSkyAnnexNeighbourhoodSelection():originalSkyAcademySelection()).registry;
 const assets=new Map([...Object.values(registry.sharedAssets??{}),...registry.chunks.flatMap(c=>c.assets??[])].map(a=>[a.assetId,a]));
 try{
  assert.equal(assets.size,neighborhood?99:15);
  for(const a of assets.values()){
   for(const info of [{uri:a.collision.uri,bytes:a.collision.byteLength,sha:a.collision.sha256,mime:'application/json'},
     ...a.visual.lods.map(v=>({uri:v.uri,bytes:v.byteLength,sha:v.sha256,mime:'model/gltf-binary'}))]){
    const response=await fetch(base+info.uri);assert.equal(response.status,200,info.uri);
    assert.equal(response.headers.get('content-type'),info.mime);
    const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,info.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha);
    if(info.mime==='application/json')parseCollisionSidecar(JSON.parse(bytes.toString('utf8')),a.assetId);
    const checked=await fetch(base+info.uri,{method:'HEAD',headers:{'if-none-match':'"'+info.sha+'"'}});
    assert.equal(checked.status,304);assert.equal((await checked.arrayBuffer()).byteLength,0);
   }
  }
  const oldNeighbor=await fetch(base+'/models/world-v4/sky/residential-island-main-link-v2/terrain-0-0.glb');
  assert.equal(oldNeighbor.status,404,'this router never overrides the pre-existing receiving tile');
  const fixture=registry.chunks[0]!.assets![0]!.collision.uri;
  await assert.rejects(()=>serve.supportBytes(registry.chunks[0]!.assets![0]!.visual.lods[0]!.uri));
  assert((await serve.supportBytes(fixture)).byteLength>0);
 }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});

test('formal sky intake indexes one shared bridge prototype atomically in both feature modes',async()=>{
 const [{Entity},{DomainLoader},{SupportIndex},{ChunkStreamPlanner},{loadOriginalSkyCore},{composeOriginalSkyIntake}]=await Promise.all([
  import('playcanvas'),import('../../../src/client/engine/world/domain-loader'),import('../../../src/client/engine/physics/support'),
  import('../../../src/client/engine/world/streaming'),import('../../../src/client/engine/world/original-sky-core-intake'),
  import('../../../src/client/engine/world/original-sky-east-link')]);
 const core=await loadOriginalSkyCore({fetchBytes:async()=>Uint8Array.from(readFileSync('assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json')).buffer});
 const neighborhood=originalSkyAnnexNeighbourhoodSelection(),piece=originalSkyAnnexLinkPieces[1];
 const canonical=neighborhood.registry.sharedAssets![piece.id]!;
 const old=JSON.parse(readFileSync(piece.support.source,'utf8'));
 const next=JSON.parse(Buffer.from(await createOriginalSkyAcademyStatic(process.cwd(),true).supportBytes(canonical.collision.uri)).toString('utf8'));
 // Identical ENH geometry, including the guard rails and deck coverage
 // (the triangle order and surface label are not physical differences).
 assert.deepEqual(next.frame,old.frame);assert.deepEqual(next.floors,old.floors);assert.deepEqual(next.colliders,old.colliders);
 assert.deepEqual(next.surfaces[0].vertices,old.surfaces[0].vertices);
 const tris=(s:any)=>s.surfaces[0].triangles.map((t:number[])=>t.slice().sort().join(',')).sort();
 assert.deepEqual(tris(next),tris(old));
 for(const enabled of [false,true]){
  const app={root:new Entity('sky-registration')} as unknown as import('playcanvas').Application;
  const loader=new DomainLoader({app,support:new SupportIndex(),containers:{} as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',yieldFrame:async()=>{}});
  const selection=composeOriginalSkyIntake(core,enabled?neighborhood:undefined);
  loader.indexVerifiedSelection(selection);
  const c=loader.getSlot(piece.chunkId)?.chunk;
  assert(c?.instances.some(i=>i.instanceId===piece.instanceId),'original short bridge instance is retained');
  assert.equal(c?.assets.find(a=>a.assetId===piece.id)?.collision.uri,enabled?canonical.collision.uri:piece.support.uri);
  assert.equal(!!loader.getSlot('original-sky-residential-0-0'),enabled);
  assert.equal(!!loader.getSlot('sky-v4-bridge-residential-ecology'),enabled);
  assert(loader.getSlot('original-sky-core-r1'));
  assert(loader.getSlot('original-sky-annex-receiving-floor-r1'));
 }
});

test('functional-island GLB geometry is Y-up; ENH bounds do not request a second visual rotation',()=>{
 const selection=originalSkyAnnexNeighbourhoodSelection(),manifest=JSON.parse(readFileSync('assets-source/world-v4/sky/functional-islands-v1/mount-pins-r1.json','utf8'));
 for(const asset of manifest.assets){
  const lod=asset.visual.lods.find((l:any)=>l.level===0),raw=readFileSync('public'+lod.uri);
  assert.equal(createHash('sha256').update(raw).digest('hex'),lod.sha256);
  const doc=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)).toString('utf8'));
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  // This pinned package uses only positive axis-aligned node scales/translations.
  function visit(i:number,s=[1,1,1],t=[0,0,0]){
   const n=doc.nodes[i],m=n.matrix;
   if(m)assert([1,2,3,4,6,7,8,9,11].every(k=>m[k]===0)&&m[15]===1);
   else assert.deepEqual(n.rotation??[0,0,0,1],[0,0,0,1]);
   const ns=m?[m[0],m[5],m[10]]:n.scale??[1,1,1],nt=m?m.slice(12,15):n.translation??[0,0,0];
   assert(ns.every((a:number)=>a>0));const ss=s.map((x,k)=>x*ns[k]),tt=t.map((x,k)=>x+s[k]!*nt[k]);
   if(n.mesh!==undefined)for(const p of doc.meshes[n.mesh].primitives){
    const a=doc.accessors[p.attributes.POSITION];
    for(let k=0;k<3;k++){lo[k]=Math.min(lo[k]!,tt[k]!+ss[k]!*a.min[k]);hi[k]=Math.max(hi[k]!,tt[k]!+ss[k]!*a.max[k]);}
   }
   for(const child of n.children??[])visit(child,ss,tt);
  }
  for(const i of doc.scenes[doc.scene??0].nodes)visit(i);
  const min=[lo[0],-hi[2]!,lo[1]],max=[hi[0],-lo[2]!,hi[1]];
  assert(min.every((x,k)=>Math.abs(x!-asset.visual.bounds.min[k])<.001),asset.assetId+' min');
  assert(max.every((x,k)=>Math.abs(x!-asset.visual.bounds.max[k])<.001),asset.assetId+' max');
  assert.equal(selection.registry.sharedAssets?.[asset.assetId]?.visual.basis,undefined,asset.assetId+' is already Y-up');
 }
 assert.equal(manifest.assets.length,49);
});
