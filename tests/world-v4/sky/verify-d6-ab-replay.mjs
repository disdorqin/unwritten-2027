/* D6-pre follow-up against actual pinned AB code. Offline only.
 * No host boot, production registry, permissions or source asset changes. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),base='assets-source/world-v4/review-d6-pre/';
const AB='75a6f8c7e97d08de967cb73af24d3c52c13a39df';
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const r=read(base+'registry-candidate.json');
assert(r.candidateOnly&&!r.mountAllowed);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',AB);
const sources=['src/shared/world-v4/schema.ts','src/shared/world-v4/validate.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs'];
const sourceHashes={};
for(const f of sources){
 const b=execFileSync('git',['show',AB+':'+f],{maxBuffer:20*1024*1024});
 sourceHashes[f]=hash(b);const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {buildCompiledRegistry}=await imp(sources[7]);
const {SupportIndex,createTriangleSurfaceProvider,createWorldTriangleSurfaceProvider}=await imp(sources[3]);
const {SupportResourceRegistry}=await imp(sources[5]);
const chunks=r.registryPayload.chunks;
const options={assetRoot:root,publicRoot:path.join(root,'public/models'),sidecarRoot:root};
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
const compiled=buildCompiledRegistry(chunks,options);
const digest=hash(stable(compiled));
assert.equal(digest,hash(stable(buildCompiledRegistry(chunks,options))));
assert.equal(compiled.chunks.length,704);assert.equal(Object.keys(compiled.sharedAssets).length,806);
assert.equal(compiled.chunks.reduce((n,c)=>n+c.instances.length,0),2529);
assert.equal(chunks.reduce((n,c)=>n+c.assets.length,0)-Object.keys(compiled.sharedAssets).length,723);
for(const c of chunks)for(const a of c.assets)assert.deepEqual(a,r.assetDefinitions[a.assetId]);
// Actual AB negative cases. Record public omissions rather than patching AB.
const shared=chunks.flatMap((c,i)=>c.assets.map(a=>[i,a.assetId])).find(([i,id])=>chunks.slice(i+1).some(c=>c.assets.some(a=>a.assetId===id)&&c.assets.some(a=>a.assetId!==id&&!a.dependencies.length)));
assert(shared);
const [first,sharedId]=shared, second=chunks.findIndex((c,i)=>i>first&&c.assets.some(a=>a.assetId===sharedId)&&c.assets.some(a=>a.assetId!==sharedId&&!a.dependencies.length));
const testConflict=(field,value)=>{
 const pair=structuredClone([chunks[first],chunks[second]]);
 const a=pair[1].assets.find(x=>x.assetId===sharedId);
 a[field]=value;
 try{buildCompiledRegistry(pair,options);return {rejected:false};}catch(e){return {rejected:true,reason:e.message};}
};
const orig=chunks[second].assets.find(a=>a.assetId===sharedId);
const other=chunks[second].assets.find(a=>a.assetId!==sharedId&&!a.dependencies.length);
assert(other);const dep=other.assetId;
const conflicts={revision:testConflict('revision',orig.revision+'-conflict'),owner:testConflict('owner',orig.owner==='C'?'D':'C'),dependencies:testConflict('dependencies',orig.dependencies.includes(dep)?[]:[dep])};
assert(conflicts.revision.rejected);
console.log('COMPILE',JSON.stringify({digest,conflicts}));
const byId=new Map(chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i])));
const sub=(a,b)=>a.map((v,j)=>v-b[j]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=Math.hypot(...a);return a.map(v=>v/n);};
function place(v,t){
 const p=v.map((v,j)=>v*t.scale[j]),q=t.rotation.slice(0,3),w=t.rotation[3],c=cross(q,p),cc=cross(q,c);
 return p.map((v,j)=>v+2*w*c[j]+2*cc[j]+t.position[j]);
}
const sIndex=new SupportIndex();
let terrainTiles=0,terrainTriangles=0,terrainSamples=0,terrainBoundarySamples=0,deckAssets=new Set(),deckPlacements=0,deckTriangles=0,deckSamples=0,wrongDomainChecks=0,releaseChecks=0,maxError=0,minNormalDot=1;
const countsByDomain={};
const terrainBorders=new Map();
function check(provider,tri,domain){
 const mid=[0,1,2].map(j=>(tri[0][j]+tri[1][j]+tri[2][j])/3);
 const hit=sIndex.query({east:mid[0],north:mid[1],heightH:mid[2]+.01,maxDrop:.02,domainId:domain});
 assert(hit,provider.id+' missing interior support '+mid);
 maxError=Math.max(maxError,Math.abs(hit.topH-mid[2]));assert(Math.abs(hit.topH-mid[2])<1e-6);
 let normal=unit(cross(sub(tri[1],tri[0]),sub(tri[2],tri[0])));if(normal[2]<0)normal=normal.map(v=>-v);
 const dot=normal.reduce((n,v,j)=>n+v*hit.normal[j],0);minNormalDot=Math.min(minNormalDot,dot);assert(dot>1-1e-7);
 return mid;
}
for(const [id,p] of Object.entries(r.placements)){
 const sc=r.sidecarIndex[p.assetId],i=byId.get(id),t=i.transform;
 if(!['exact-triangulated-heightfield','real guard deck with exact triangle supports'].includes(sc.kind))continue;
 const b=fs.readFileSync(sc.source.path);assert.equal(hash(b),sc.source.sha256);
 const raw=JSON.parse(b),domain=i.domainId;
 let vertices=[],triangles=[];
 if(sc.kind==='exact-triangulated-heightfield'){
  assert.equal(raw.resolution,33);assert.equal(raw.spacingMetres,2);assert.equal(raw.diagonal,'(e,n)->(e+1,n+1)');
  assert.deepEqual(t.rotation,[0,0,0,1]);assert.deepEqual(t.scale,[1,1,1]);
  for(let e=0;e<33;e++)for(let n=0;n<33;n++)vertices.push(place([2*e,2*n,raw.heightsEN[e][n]],t));
  for(let e=0;e<32;e++)for(let n=0;n<32;n++){const k=e*33+n;triangles.push([k,k+33,k+34],[k,k+34,k+1]);}
  const provider=createTriangleSurfaceProvider({id,domainId:domain,vertices,triangles});
  const release=sIndex.registerSurface(provider);
  terrainTiles++;terrainTriangles+=triangles.length;
  countsByDomain[domain]=(countsByDomain[domain]??0)+1;
  // Both triangles at each fourth cell, plus every perimeter cell.
  for(let e=0;e<32;e++)for(let n=0;n<32;n++){
   if(e%4===0&&n%4===0||e===0||e===31||n===0||n===31){
    const k=2*(e*32+n);check(provider,triangles[k].map(j=>vertices[j]),domain);check(provider,triangles[k+1].map(j=>vertices[j]),domain);terrainSamples+=2;
   }
  }
  // Exact boundary samples also cross-check neighboring tile source heights.
  for(let e=0;e<33;e++)for(let n=0;n<33;n++){
   if(e!==0&&e!==32&&n!==0&&n!==32)continue;
   const [x,y,h]=vertices[e*33+n],k=domain+':'+x+':'+y;
   if(terrainBorders.has(k))assert.equal(terrainBorders.get(k),h);else terrainBorders.set(k,h);
   const hit=sIndex.query({east:x,north:y,heightH:h+.01,maxDrop:.02,domainId:domain});
   assert(hit&&Math.abs(hit.topH-h)<1e-6,id+' boundary '+k);terrainBoundarySamples++;
  }
  const [x,y,h]=vertices[16*33+16];
  assert.equal(sIndex.query({east:x,north:y,heightH:h+.01,maxDrop:.02,domainId:'wrong-domain'}),null);wrongDomainChecks++;
  release();release();assert.equal(sIndex.query({east:x,north:y,heightH:h+.01,maxDrop:.02,domainId:domain}),null);releaseChecks++;
 }else{
  // Only explicitly authored support triangles; guard geometry remains a separate blocker problem.
  assert(raw.trianglesENH.length);
  const mesh=raw.trianglesENH.map(tri=>tri.map(v=>place(v,t)));
  const provider=createWorldTriangleSurfaceProvider({id,domainId:domain,meshes:[{name:'deck',trianglesWorldENH:mesh}],surfaceMeshNames:['deck']});
  const release=sIndex.registerSurface(provider);deckAssets.add(p.assetId);deckPlacements++;deckTriangles+=mesh.length;
  let mid;for(const tri of mesh){mid=check(provider,tri,domain);deckSamples++;}
  const q={east:mid[0],north:mid[1],heightH:mid[2]+.01,maxDrop:.02,domainId:domain};
  assert.equal(sIndex.query({...q,domainId:'wrong-domain'}),null);wrongDomainChecks++;
  release();release();assert.equal(sIndex.query(q),null);releaseChecks++;
 }
}
assert.equal(terrainTiles,384);assert.equal(terrainTriangles,786432);
assert.equal(Object.keys(countsByDomain).length,6);assert(Object.values(countsByDomain).every(n=>n===64));
console.log('SURFACES',JSON.stringify({terrainTiles,terrainTriangles,terrainSamples,terrainBoundarySamples,deckAssets:deckAssets.size,deckPlacements,deckTriangles,deckSamples,wrongDomainChecks,releaseChecks,maxError,minNormalDot,countsByDomain}));
let fetches=0,leases=0,colliders=0,emptyLeases=0;
const sri=new SupportResourceRegistry(sIndex,async uri=>{fetches++;assert(uri.startsWith(base+'collision-v2/'));return read(uri);},806);
for(const c of chunks)for(const i of c.instances){
 const a=r.assetDefinitions[i.assetId],s=r.sidecarIndex[i.assetId];
 if(!s.v2Candidate)continue;
 const lease=await sri.acquire({assetId:a.assetId,revision:a.revision,uri:s.v2Candidate.uri,domainId:c.domainId,chunkId:c.chunkId,instanceId:i.instanceId,transform:i.transform});
 leases++;colliders+=lease.colliderIds.length;if(!lease.colliderIds.length)emptyLeases++;
 assert(lease.release());assert(!lease.release());
}
assert.equal(sIndex.size,0);assert.equal(sri.activeLeaseCount,0);assert.equal(leases,265);assert.equal(colliders,563);assert.equal(fetches,47);
const report={candidateOnly:true,mountAllowed:false,referenceAB:AB,referenceD:'bfe6d008e8aca18ebccbcde0fac63a36517b801e',registrySha256:hash(fs.readFileSync(base+'registry-candidate.json')),sourceHashes,compiler:{chunks:704,assets:806,instances:2529,sharedReferences:723,digest,deterministic:true,conflicts},surfaces:{terrainTiles,terrainTriangles,terrainSamples,terrainBoundarySamples,deckAssets:deckAssets.size,deckPlacements,deckTriangles,deckSamples,wrongDomainChecks,releaseChecks,maxError,minNormalDot,countsByDomain},sOnly:{leases,colliders,fetches,emptyLeases,activeAfterRelease:sri.activeLeaseCount,visualFetches:0},scope:'offline public API only; candidate terrain and deck support, no capsule/guard/mesh/BSP/door authority or host readiness; no registry mount'};
console.log('D6_AB_REPLAY_RECEIPT '+JSON.stringify(report));
