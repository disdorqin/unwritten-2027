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
