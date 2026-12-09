/** Actual PlayCanvas 2.24.3 parser + AB ContainerRegistry, NullGraphicsDevice.
 * Local file transport only. Does not launch a browser, allocate GPU resources,
 * touch a live application or assert rendering/driver performance.
 */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='e27bf2600969478284f836ed1b270f9c739dfa95',ab=path.resolve('../window-b'),F='src/client/engine/assets/registry.ts',B='assets-source/world-v4/review-d6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=execFileSync('git',['show',AB+':'+F]);assert.equal(fs.readFileSync(path.join(ab,F),'utf8').replace(/\r\n/g,'\n'),bytes.toString('utf8'));
const pc=await import(pathToFileURL(path.join(ab,'node_modules/playcanvas/build/playcanvas/src/index.js')).href);
assert.equal(pc.version,'2.24.3');
const {ContainerRegistry}=await import(pathToFileURL(path.join(ab,F)).href);
const compiler=read(B+'d12-d19-variant-ab-compiler-receipt.json'),ridge=read(B+'d18-x02-ridge-ab-compiler-receipt.json'),defs=[...compiler.definitions.filter(x=>x.visual.lods[0].uri.endsWith('.gltf')),ridge.definition];
assert.equal(defs.length,4);
const allowed=new Map(defs.map(x=>[x.visual.lods[0].uri,fs.readFileSync('public'+x.visual.lods[0].uri)])),fetches=new Map();
for(const a of defs){const uri=a.visual.lods[0].uri;assert.equal(sha(allowed.get(uri)),({...compiler.sourceHashes,...ridge.sourceHashes})['public'+uri]);}
const originalFetch=pc.Asset.fetchArrayBuffer;
// Test transport only: exact immutable source bytes through the official
// container handler/parser. No resource/mesh/scene stubbing.
pc.Asset.fetchArrayBuffer=(url,callback)=>{
 const u=url.split('?')[0],data=allowed.get(u);
 fetches.set(u,(fetches.get(u)??0)+1);
 queueMicrotask(()=>data?callback(null,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)):callback('unlisted asset '+url));
};
const canvas={id:'d12-d19-null-candidate',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0};}};
const device=new pc.NullGraphicsDevice(canvas);
let app;
try{
 app=new pc.Application(canvas,{graphicsDevice:device,devtools:false});
 const registry=new ContainerRegistry(app,0,0),baseline=app.assets.list().length,rows=[];
 for(const a of defs){
  const uri=a.visual.lods[0].uri,src=allowed.get(uri),key={assetId:a.assetId,revision:a.revision,uri,contentHash:sha(src),byteLength:src.length};
  const before=fetches.get(uri)??0;
  const [entry,alias]=await Promise.all([registry.load(key),registry.load(key)]);
  assert.equal(entry,alias);assert.equal(fetches.get(uri)-before,1);assert.equal(registry.loadedCount,1);assert(registry.acquire(key));
  const e=entry.instantiate(a.assetId);app.root.addChild(e);
  const renders=e.findComponents('render'),meshes=renders.flatMap(r=>r.meshInstances);
  assert(meshes.length>0);
  const triangleCount=meshes.reduce((sum,mi)=>sum+mi.mesh.primitive.reduce((n,p)=>n+(p.type===pc.PRIMITIVE_TRIANGLES?p.count/3:0),0),0);
  const source=JSON.parse(src.toString('utf8')),expected=source.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+source.accessors[p.indices].count/3,0);
  assert.equal(triangleCount,expected);
  assert.deepEqual(registry.residencyDiagnostics,{loadedContainers:1,pendingLoads:0,leasedContainers:1,leaseReferences:1,liveInstances:1,encodedResourceBytes:src.length,unknownSizeContainers:0});
  assert.equal(registry.unload(key),false);
  registry.disposeInstance(entry,e);assert(registry.release(key));assert.equal(registry.loadedCount,0);assert.equal(registry.pendingCount,0);assert.equal(app.assets.list().length,baseline);
  const second=await registry.load(key);assert.notEqual(second,entry);assert(registry.acquire(key));const secondEntity=second.instantiate(a.assetId+'-reload');app.root.addChild(secondEntity);
  registry.disposeInstance(second,secondEntity);assert(registry.release(key));assert.equal(registry.loadedCount,0);assert.equal(app.assets.list().length,baseline);
  rows.push({assetId:a.assetId,uri,sha256:key.contentHash,bytes:src.length,renderComponents:renders.length,meshInstances:meshes.length,triangleCount,expectedTriangles:expected,coalesced:true,pinnedUnloadDenied:true,reload:true,fetches:fetches.get(uri)-before,zeroResidual:true});
 }
 const stale=registry.currentGeneration;registry.nextGeneration();await assert.rejects(registry.load({assetId:'stale',uri:defs[0].visual.lods[0].uri},{generation:stale}));
 await assert.rejects(registry.load({assetId:'missing',uri:'/unlisted-d-candidate.gltf'}));
 assert.equal(registry.pendingCount,0);assert.equal(registry.loadedCount,0);assert.equal(app.assets.list().length,baseline);
 registry.clear();assert.equal(app.assets.list().length,baseline);
 assert(Object.values(registry.residencyDiagnostics).every(x=>x===0));
 console.log('D_FOUR_NULL_CONTAINER '+JSON.stringify({AB,abRegistrySha256:sha(bytes),engineVersion:pc.version,backend:device.deviceType,rows,baselineAssets:baseline,residencyDiagnostics:registry.residencyDiagnostics,staleDenied:true,missingDenied:true,zeroResidual:true,candidateOnly:true,mountAllowed:false,liveHost:false,gpuRendered:false,transport:'exact local source bytes; actual PlayCanvas container parsing, instantiation and AB lifetime',scope:'NullGraphicsDevice only; no browser/GPU pixels or driver claim'}));
}finally{pc.Asset.fetchArrayBuffer=originalFetch;if(app)app.destroy();else device.destroy();}
