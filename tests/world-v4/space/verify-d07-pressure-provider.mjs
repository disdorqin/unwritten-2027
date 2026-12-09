/* Pinned actual AB compiler/S-only public provider, no pressure authority. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const AB='54178627425229c6444fe9b8b09f5b9f4681b4eb',root=process.cwd(),B='assets-source/world-v4/space/';
const read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const v=read(B+'d07-pressure-leaves/variant.json'),old=read(v.exclusiveWith),chunk=read(v.replacement),source=read(B+'weiyang-expedition-r3/index.json');
assert(v.candidateOnly&&!v.mountAllowed&&sha(v.exclusiveWith)===v.sourceChunkSha256);
assert.equal(old.chunkId,chunk.chunkId);assert.equal(old.instances.length,chunk.instances.length);
const cache=path.join(root,'.evidence/d07-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs']){
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['show',AB+':'+f]));
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex}=await imp('src/client/engine/physics/support.ts');
const {SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts');
const {buildCompiledRegistry}=await imp('tools/asset-pipeline/export-legacy/compile-legacy-world.mjs');
const opts={assetRoot:root,publicRoot:root+'/public/models',sidecarRoot:root};
const compiled=buildCompiledRegistry([chunk],opts);
assert.equal(compiled.chunks.length,1);
assert.throws(()=>buildCompiledRegistry([old,chunk],opts),/duplicate chunk/);
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async uri=>read(uri));
const inn=v.pressurePolicy.inner,out=v.pressurePolicy.outer,all=[...inn,...out];
for(const a of v.assetRevisions){assert.equal(sha('public'+a.uri),a.source.sha256);assert(a.instances.every(id=>all.includes(id)));}
function frame(t){
 const yaw=2*Math.atan2(t.rotation[1],t.rotation[3])+Math.PI/2;
 return {position:[256-t.position[1],344+t.position[0],t.position[2]],rotation:[0,0,Math.sin(yaw/2),Math.cos(yaw/2)],scale:[t.scale[0],t.scale[2],t.scale[1]]};
}
const leases=new Map();
async function at(id,alpha){
 const i=chunk.instances.find(x=>x.instanceId===id),a=chunk.assets.find(a=>a.assetId===i.assetId);
 assert(i&&a);
 const old=leases.get(id);if(old)assert(old.release());
 const p=i.transform.position,open=source.openLeafPoses[id].position;
 const t={...i.transform,position:p.map((x,j)=>x+(open[j]-x)*alpha)};
 const l=await reg.acquire({assetId:a.assetId,revision:a.revision,uri:a.collision.uri,instanceId:id,chunkId:chunk.chunkId,domainId:'weiyang-hub',transform:frame(t)});
 leases.set(id,l);return l;
}
const body=(e,n,domainId='weiyang-hub')=>index.bodyBlocked({east:e,north:n,standH:-6,radius:.28,bodyHeight:1.8,domainId});
for(const id of all)await at(id,0);
const closed=()=>[409.24,419.34].every(n=>[-.28,0,.28].every(e=>body(256+e,n)));
assert(closed());let clear=0,blocked=0;
for(const [openPair,otherPair,n,opposite] of [[inn,out,409.24,419.34],[out,inn,419.34,409.24]]){
 for(const id of openPair)await at(id,1);
 for(const id of otherPair)await at(id,0);
 for(const e of [-.28,0,.28]){assert(body(256+e,opposite));blocked++;assert(!body(256+e,n));clear++;}
 for(let x=n-.8;x<n+.8;x+=.02){assert(!body(256,x));clear++;}
 assert(!body(256,opposite,'sky'));
 // Open leaf itself is still solid; do not simply remove blockers.
 assert(body(256+3.02,n));assert(body(256-3.02,n));
 for(const id of openPair)await at(id,0);
 assert(closed());
}
await at(inn[0],.5);
assert(body(256+1.975,409.24)); // occupied sweep denial witness, not state mutation
assert(!body(256,409.24,'sky'));
assert.equal(index.query({east:256,north:409.24,heightH:0,maxDrop:10,domainId:'weiyang-hub'}),null);
let colliders=0;for(const l of leases.values()){colliders+=l.colliderIds.length;assert(l.release());}
assert.equal(index.size,0);
console.log('D07_PRESSURE_PROVIDER '+JSON.stringify({AB,compiledChunks:compiled.chunks.length,instances:chunk.instances.length,assetCount:chunk.assets.length,colliders,clear,blocked,duplicateRejected:true,bothClosedRestore:true,occupiedSweepBlocked:true,openLeavesSolid:true,zeroResidual:true}));
