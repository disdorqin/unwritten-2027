import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),dir='assets-source/world-v4/sky/d04-academy-leaves',AB='3e7240865b4d22e98dca2e177e7461d2a2aff27c';
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(dir+'/variant.json'),old=read(v.exclusiveWith),chunk=read(v.replacement);
assert(v.candidateOnly&&!v.mountAllowed);assert.equal(sha(v.exclusiveWith),v.sourceChunkSha256);
assert.equal(chunk.chunkId,old.chunkId);assert.equal(chunk.instances.length,old.instances.length+1);
const cache=path.join(root,'.evidence/d04-ab-contract',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){
 const b=execFileSync('git',['show',AB+':'+f]),p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts');
const {parseCollisionSidecar,toSupportColliders}=await imp('src/client/engine/physics/collision-sidecar.ts');
const {buildCompiledRegistry}=await imp('tools/asset-pipeline/export-legacy/compile-legacy-world.mjs');
const opts={assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root};
const normalize=i=>({...i,transform:{...i.transform,rotation:[i.transform.rotation[0],-i.transform.rotation[2],i.transform.rotation[1],i.transform.rotation[3]],scale:[i.transform.scale[0],i.transform.scale[2],i.transform.scale[1]]}});
const c={...chunk,instances:chunk.instances.map(normalize)};
const compiled=buildCompiledRegistry([c],opts);assert.equal(compiled.chunks.length,1);
assert.throws(()=>buildCompiledRegistry([old,chunk],opts),/duplicate chunk/);
const select=read('assets-source/world-v4/review-d-r3/selection.json'),ids=new Set();
for(const e of Object.values(select.packages).flat()){
 const a=read(e.path===v.exclusiveWith?v.replacement:e.path);assert(!ids.has(a.chunkId),a.chunkId);ids.add(a.chunkId);
}
let checked=0;
for(const a of v.assets){
 const def=chunk.assets.find(x=>x.assetId===a.assetId);assert(def);
 assert.equal(sha('public'+def.visual.lods[0].uri),a.source.sha256);
 const raw=read(a.collisionUri);assert.equal(raw.floors.length,0);
 const i=c.instances.find(x=>x.assetId===a.assetId);
 const s=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform,{domainId:'sky'});
 assert.equal(s.blockers.length,raw.colliders.length);assert.equal(s.floors.length,0);checked+=s.blockers.length;
}
function at(left,right){
 const index=new SupportIndex();
 for(const a of v.assets){
  const raw=read(a.collisionUri),i=c.instances.find(x=>x.assetId===a.assetId);
  const side=a.source.side,angle=Math.PI+(side==='left'?left:side==='right'?-right:0);
  const t={...i.transform,rotation:[0,0,Math.sin(angle/2),Math.cos(angle/2)]};
  const s=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,t,{domainId:'sky'});
  for(const b of s.blockers)index.insert({...b,domainId:'sky',instanceId:i.instanceId});
 }
 return index;
}
const body=(index,east,north,domainId='sky')=>index.bodyBlocked({east,north,standH:750.1,radius:.28,bodyHeight:1.8,domainId});
const closed=at(0,0),open=at(Math.PI/2,Math.PI/2);
for(const e of [223.72,224,224.28]){assert(body(closed,e,96.3768));assert(!body(closed,e,96.3768,'town'));}
for(let n=94.7;n<=98;n+=.05)for(const e of [223.72,224,224.28])assert(!body(open,e,n),'open lane blocked');
const mid=at(Math.PI/4,0);assert(body(mid,225.13-.6*Math.cos(Math.PI/4),96.3768-.6*Math.sin(Math.PI/4)));assert(!body(mid,224,99));
assert.equal(closed.query({east:224,north:96.3768,heightH:755,maxDrop:10,domainId:'sky'}),null);
console.log('D04_PROVIDER '+JSON.stringify({AB,selectedChunks:ids.size,instances:chunk.instances.length,assetCount:chunk.assets.length,compiled:compiled.chunks.length,colliders:checked,duplicateRejected:true,closedBlocked:true,openLaneClear:true,sweepOccupiedRejected:true,wrongDomainClear:true,noPhantomSupport:true,variantSha256:sha(v.replacement)}));
