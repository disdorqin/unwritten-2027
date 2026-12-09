import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {test} from 'node:test';import {fileURLToPath,pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),base=path.join(root,'assets-source/world-v4/underground/c6-pre'),read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const r=read(path.join(base,'registry-candidate.json')),a=read(path.join(base,'activities.json')),probe=read(path.join(base,'support-route-probe.json')),side=read(path.join(base,'sidecar-index.json'));
const pin=path.join(root,'.evidence/c6-pre-ab-pinned',r.referenceAB);
for(const x of r.pinnedAB){const dest=path.join(pin,x.path),blob=execFileSync('git',['show',r.referenceAB+':'+x.path],{cwd:root});assert.equal(sha(blob),x.sha256);fs.mkdirSync(path.dirname(dest),{recursive:true});if(!fs.existsSync(dest))fs.writeFileSync(dest,blob);assert.equal(sha(fs.readFileSync(dest)),x.sha256)}
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}\n');
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/collision-sidecar.ts')).href);
const {validateWorld}=await import(pathToFileURL(path.join(pin,'src/shared/world-v4/validate.ts')).href);
const {SupportIndex}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/support.ts')).href);
const file=u=>path.join(root,'public',u.slice(1)),chunks=r.registryPayload.chunks;
test('pinned C6 closed review envelope and complete 94-chunk schema',()=>{
 assert.equal(r.referenceAB,'1f451eec550a0904c66c263244d8f0677b934ca1');assert.equal(r.mountAllowed,false);assert.equal(r.candidateOnly,true);assert.equal(r.schemaVersion,undefined);assert.equal(r.chunks,undefined);
 const rep=validateWorld(r.world,chunks);assert.equal(rep.ok,true);assert.deepEqual(rep.warnings,[]);
 assert.equal(chunks.length,94);assert.equal(new Set(chunks.map(c=>c.chunkId)).size,94);
 assert.equal(chunks.flatMap(c=>c.instances).length,3513);assert.equal(new Set(chunks.flatMap(c=>c.instances.map(i=>i.instanceId))).size,3513);
});
test('five existing domains partition 94 exactly; crystal seams denied',()=>{
 assert.equal(r.domainPartitions.length,5);assert.equal(r.crossDomainEdges.length,2);
 const ids=r.domainPartitions.flatMap(x=>x.chunkIds);assert.equal(ids.length,94);assert.equal(new Set(ids).size,94);
 for(const d of r.domainPartitions){assert.equal(d.approved,false);assert.ok(d.proposedSize.every(x=>x<=655.35));assert.deepEqual(d.chunkIds,chunks.filter(c=>c.domainId===d.domainId).map(c=>c.chunkId))}
 const crystal=r.domainPartitions.find(d=>d.domainId==='underground/crystal');assert.equal(crystal.chunkIds.length,1);assert.ok(r.crossDomainEdges.every(e=>e.transferAllowed===false));
 const mine=r.regions.find(g=>g.group==='mine');assert.ok(mine.activeDomainWorkingSets.total.chunks.every(k=>!crystal.chunkIds.includes(k)));
});
test('all actual v2 boxes use pinned reader and unique placement identity',()=>{
 const ids=new Set(),defs=new Map();let floors=0,blocks=0;
 for(const c of chunks){const assets=new Map(c.assets.map(a=>[a.assetId,a]));for(const i of c.instances){const a=assets.get(i.assetId),raw=read(file(a.collision.uri));
 assert.equal(raw.schemaVersion,2);assert.deepEqual(raw.frame,{space:'instance-local',axes:'THREE'});assert.ok(!i.stateBinding);
 const x=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform);assert.equal(x.truncated,false);assert.equal(a.collision.supportRequired,x.floors.length>0);
 for(const q of [...x.floors,...x.blockers]){assert.ok(!ids.has(q.id));ids.add(q.id);assert.equal(q.polygon.length,4)}
 floors+=x.floors.length;blocks+=x.blockers.length;const s=JSON.stringify(a);if(defs.has(a.assetId))assert.equal(defs.get(a.assetId),s);else defs.set(a.assetId,s);
 }}assert.equal(floors,956);assert.equal(blocks,7914);assert.equal(ids.size,8870);assert.equal(defs.size,782);assert.equal(side.assets.length,782);
});
test('negative contract cases fail closed; pure blocker retained',()=>{
 const raw={schemaVersion:2,assetId:'uw.test',source:'negative test only',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[{min:[0,0,0],max:[1,1,1]}]};
 assert.throws(()=>parseCollisionSidecar(raw,'uw.wrong'));assert.throws(()=>parseCollisionSidecar({...raw,frame:{space:'invalid',axes:'THREE'}},raw.assetId));
 const s=parseCollisionSidecar(raw,raw.assetId),t={position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]};
 assert.throws(()=>toSupportColliders(s,'tilt',{...t,rotation:[.1,0,0,Math.sqrt(.99)]}));assert.throws(()=>toSupportColliders(s,'scale',{...t,scale:[1,0,1]}));assert.throws(()=>toSupportColliders(s,'missing'));
 const one=toSupportColliders(s,'one',t),two=toSupportColliders(s,'two',{...t,position:[2,0,0]});assert.equal(one.floors.length,0);assert.equal(one.blockers.length,1);assert.notEqual(one.blockers[0].id,two.blockers[0].id);
 const truncated=toSupportColliders(parseCollisionSidecar({...raw,colliders:Array(4097).fill(raw.colliders[0])},raw.assetId),'cap',t);assert.equal(truncated.truncated,true);
});
test('all selected files and V/S worksets hash and size verified',()=>{
 const refs=new Map(r.resourceDependencies.map(x=>[x.uri,x]));assert.equal(refs.size,r.resourceDependencies.length);
 for(const q of refs.values()){const b=fs.readFileSync(file(q.uri));assert.equal(b.length,q.bytes);assert.equal(sha(b),q.sha256)}
 for(const g of r.regions)for(const k of ['current','predicted','total'])for(const ws of [g[k],g.activeDomainWorkingSets[k]]){
  const selected=g.rooms.filter(c=>ws.chunks.includes(c.chunkId));for(const v of ['V','S']){const keys=new Set(selected.flatMap(c=>c[v]));assert.equal(keys.size,ws[v+'Files']);assert.equal([...keys].reduce((n,k)=>n+refs.get(k).bytes,0),ws[v+'Bytes'])}}
});
test('D donor support transformed once; exact slope held outside registry',()=>{
 assert.equal(r.donor.mountAllowed,false);assert.equal(r.donor.assets.length,15);assert.equal(r.donor.homes.reduce((n,h)=>n+h.floors,0),54);assert.equal(r.donor.homes.reduce((n,h)=>n+h.blockers,0),51);
 for(const h of r.donor.homes){assert.equal(h.mountAllowed,false);assert.equal(h.requiresIndependentSupportProvider,true);assert.deepEqual(h.outerTransformOnly.scale,[1,1,1]);const s=parseCollisionSidecar(read(file(h.sidecar)),h.assetId);assert.equal(s.frame.space,'instance-local');const q=toSupportColliders(s,h.assetId,h.outerTransformOnly);assert.equal(q.floors.length,h.floors);assert.equal(q.blockers.length,h.blockers)}
 assert.equal(r.ramps.length,2);assert.ok(r.ramps.every(x=>x.mountAllowed===false&&x.support.length>0));assert.ok(!chunks.some(c=>c.domainId.includes('/link/')));
});
test('all dynamic and original activities remain unbound with no new event',()=>{
 assert.equal(a.mountAllowed,false);assert.equal(a.activities.length,25);assert.equal(a.dynamicBindings.length,46);assert.equal(a.donorDoorBindings.length,6);assert.equal(new Set(a.dynamicBindings.map(x=>x.instanceId)).size,46);
 assert.ok(a.activities.every(x=>x.enabled===false&&x.mountAllowed===false));assert.ok(a.dynamicBindings.every(x=>x.enabled===false&&x.authority==='unbound'));assert.ok(a.donorDoorBindings.every(x=>x.enabled===false));
 for(const k of ['cart','turnout','ship-gate','local-door'])assert.equal(a.activities.find(x=>x.id===k).wire.kind,null);
});
test('three incremental detail groups preserve bounds, route and closed leaf',()=>{
 assert.equal(r.details.length,4);assert.equal(r.details.filter(x=>!x.detailPack.includes('river-seam')).reduce((n,x)=>n+x.localProof.rayAudit.rays,0),34590);const seam=r.details.find(x=>x.detailPack.includes('river-seam'));assert.equal(seam.localProof.rayAudit.rays,9810);assert.equal(seam.localProof.rayAudit.jointRays,375);assert.ok(seam.localProof.rayAudit.jointMaxHeightDeviation<=.002);assert.equal(r.details.reduce((n,x)=>n+x.localProof.stairRays,0),216);
 for(const k of ['warehouse','upper-wall','ship']){const dir=path.join(base,'details',k),p=read(path.join(dir,'comparison.json'));assert.deepEqual(p.before.cameraEyeLocal,p.after.cameraEyeLocal);assert.deepEqual(p.before.cameraTargetLocal,p.after.cameraTargetLocal);for(const stage of ['before','after'])assert.equal(sha(fs.readFileSync(path.join(dir,stage+'.png'))),p[stage].sha256);assert.equal(sha(fs.readFileSync(path.join(dir,'comparison.png'))),p.sha256)}
});
test('minimal original corridor uses actual AB support; known misses not hidden',()=>{
 const m=read(path.join(base,'minimal-entry.json'));assert.equal(m.mountAllowed,false);assert.equal(m.actualABSupportSamples,108);const ix=new SupportIndex(),c=m.registryPayload.chunks[0],assets=new Map(c.assets.map(a=>[a.assetId,a]));
 for(const i of c.instances){const a=assets.get(i.assetId),x=toSupportColliders(parseCollisionSidecar(read(file(a.collision.uri)),a.assetId),i.instanceId,i.transform);for(const b of [...x.floors,...x.blockers])ix.insert(b)}
 for(const p of m.routeWorld){assert.ok(ix.query({east:p[0],north:p[1],heightH:p[2]+.01,maxDrop:.03}));assert.equal(ix.bodyBlocked({east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8}),false)}
 assert.equal(probe.groups.reduce((n,g)=>n+g.samples,0),51507);assert.equal(probe.groups.reduce((n,g)=>n+g.unsupported,0),0);assert.equal(probe.groups.reduce((n,g)=>n+g.blocked,0),310);assert.equal(probe.groups.find(g=>g.group==='crystal').supported,324);
});
