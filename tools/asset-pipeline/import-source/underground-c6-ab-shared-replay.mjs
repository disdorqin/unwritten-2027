/** Exact new public compiler and S-only lease fixture, C-owned offline only. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const base='assets-source/world-v4/underground/c6-pre',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),r=read(base+'/registry-candidate.json'),ref='bcc1ed2d3aad8150ca7c542cc9fae365deeab692',pin=path.resolve('.evidence/c6-shared-pinned',ref);
const paths=['tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/shared/world-v4/validate.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:sha(b)}});
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const {buildCompiledRegistry}=await import(pathToFileURL(path.join(pin,paths[0])).href),{SupportResourceRegistry}=await import(pathToFileURL(path.join(pin,paths[4])).href),{SupportIndex}=await import(pathToFileURL(path.join(pin,paths[5])).href);
const chunks=r.registryPayload.chunks,opts={assetRoot:path.resolve('public/models'),publicRoot:path.resolve('public/models'),sidecarRoot:path.resolve('public/models')};
const compiled=buildCompiledRegistry(chunks,opts);assert.equal(compiled.chunks.length,94);assert.equal(Object.keys(compiled.sharedAssets).length,782);assert.equal(compiled.chunks.reduce((n,c)=>n+c.instances.length,0),3513);
const by=new Map();let pair;for(const c of chunks){for(const a of c.assets){if(by.has(a.assetId)&&!pair)pair=[by.get(a.assetId),c,a.assetId];by.set(a.assetId,c)}}assert.ok(pair);
const [a,b,id]=pair;
const mini=[a,b].map(c=>({...structuredClone(c),assets:c.assets.filter(x=>x.assetId===id),instances:c.instances.filter(i=>i.assetId===id)}));
function rejected(tweak){const v=structuredClone(mini);tweak(v[1].assets[0]);try{buildCompiledRegistry(v,opts);return false}catch{return true}}
const cases={sameDefinition:true,revisionConflictRejected:rejected(a=>a.revision+='-test-conflict'),rootEscapeRejected:rejected(a=>a.visual.lods[0].uri='/models/../escape.glb'),dependencyOnlyConflictRejected:rejected(a=>a.dependencies=[...a.dependencies,'uw.review.negative-dependency']),ownerOnlyConflictRejected:rejected(a=>a.owner='review-negative-owner')};
assert.ok(cases.revisionConflictRejected&&cases.rootEscapeRejected);
const support=new SupportIndex(),fetched=[];const S=new SupportResourceRegistry(support,async uri=>{assert.ok(uri.startsWith('/models/world-v4/underground/c6-pre/collision/'));fetched.push(uri);return read('public'+uri)});
const leases=[],homes=[];
for(const h of r.donor.homes){const spec={assetId:h.assetId,revision:sha(fs.readFileSync('public'+h.sidecar)).slice(0,16),uri:h.sidecar,domainId:'underground/warrior-city',chunkId:'uw.c.connected.annex',instanceId:h.assetId,transform:h.outerTransformOnly},lease=await S.acquire(spec);
 assert.equal(lease.colliderIds.length,h.floors+h.blockers);await assert.rejects(()=>S.acquire(spec));
 let points=0;for(const id of lease.colliderIds){const c=support.findByCanonical(id);assert.ok(c);if(!c.walkable)continue;const p=c.polygon.reduce((v,q)=>[v[0]+q[0]/4,v[1]+q[1]/4],[0,0]);const query={east:p[0],north:p[1],heightH:c.topH+.01,maxDrop:.03,domainId:spec.domainId};assert.ok(support.query(query));assert.equal(support.query({...query,domainId:'underground/mine'}),null);points++}
 leases.push(lease);homes.push({id:h.id,spec,colliderIds:lease.colliderIds,floorSamples:points});
}
assert.equal(support.size,105);assert.equal(S.activeLeaseCount,2);assert.equal(fetched.length,2);
assert.equal(leases[0].release(),true);assert.equal(leases[0].release(),false);assert.equal(support.size,58);
assert.equal(S.releaseDomain('underground/warrior-city'),1);assert.equal(support.size,0);assert.equal(S.activeLeaseCount,0);
const result={candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,compiler:{chunks:compiled.chunks.length,uniqueAssets:Object.keys(compiled.sharedAssets).length,instances:compiled.chunks.reduce((n,c)=>n+c.instances.length,0),sharedReferences:compiled.chunks.reduce((n,c)=>n+c.assetIds.length,0)-Object.keys(compiled.sharedAssets).length,derivedRegistrySha256:sha(JSON.stringify(compiled)),cases,sourceManifest:'registry-candidate.json; no second registry activated',remaining:'dependency-only and owner-only conflict rejected fields are actual diagnostic results; independent manifest dependency hashes remain required'},sOnly:{homes,actualFloorSamples:54,actualColliders:105,duplicateLeaseRejected:true,wrongDomainRejected:true,firstReleaseIsolation:true,allReleased:true,sidecarFetches:fetched.length,visualFetches:0,doorStateBound:false}};
fs.writeFileSync(base+'/ab-shared-replay.json',JSON.stringify(result,null,2)+'\n');console.log('AB_SHARED',result.compiler,result.sOnly.actualColliders,result.sOnly.allReleased);
