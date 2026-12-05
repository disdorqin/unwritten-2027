import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {fileURLToPath,pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),base=path.join(root,'assets-source/world-v4/underground/c6-pre'),read=n=>JSON.parse(fs.readFileSync(path.join(base,n+'.json'))),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const registry=read('registry-candidate'),probe=read('support-route-probe'),walk=read('walk-replay'),latest=read('walk-replay-3a6cb1329'),ramps=read('ramp-provider-handoff'),ab=read('ab-provider-replay'),donor=read('donor-fixed-receipt'),domains=read('domain-origin-diff');
const pinned='3a6cb13298a1783c75a0ff8ee4f727d5c9f3d1d0',dir=path.join(root,'.evidence/c6-fix-test-pinned',pinned);
const blob=(ref,p)=>execFileSync('git',['show',ref+':'+p],{cwd:root,maxBuffer:64*1024*1024});
for(const x of latest.sources){const b=blob(pinned,x.path);assert.equal(sha(b),x.sha256);const f=path.join(dir,x.path);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b)}
fs.writeFileSync(path.join(dir,'package.json'),'{"type":"module"}');
const {SupportIndex,createTriangleSurfaceProvider}=await import(pathToFileURL(path.join(dir,'src/client/engine/physics/support.ts')).href);
test('only one new static joint instance; accepted R5 selection and old dynamic identity preserved',()=>{
 const prior=JSON.parse(blob('d10b57491','assets-source/world-v4/underground/c6-pre/registry-candidate.json'));assert.equal(registry.mountAllowed,false);
 assert.deepEqual(registry.world,prior.world);assert.deepEqual(registry.dynamic,prior.dynamic);
 assert.equal(registry.stats.instances-prior.stats.instances,1);assert.equal(registry.stats.floors-prior.stats.floors,1);assert.equal(registry.stats.blockers,prior.stats.blockers);
 const before=new Map(prior.registryPayload.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i]))),after=registry.registryPayload.chunks.flatMap(c=>c.instances);
 assert.ok(after.filter(i=>before.has(i.instanceId)).every(i=>JSON.stringify(i)===JSON.stringify(before.get(i.instanceId))));
 const newRows=after.filter(i=>!before.has(i.instanceId));assert.equal(newRows.length,1);assert.ok(newRows[0].assetId.includes('river-seam'));
 const g=probe.groups.find(g=>g.group==='mine-2');assert.equal(g.samples,13223);assert.equal(g.supported,13223);assert.equal(g.unsupported,0);
});
test('310 contacts fully clustered; no wall/furniture exemptions',()=>{
 assert.equal(probe.contacts.length,310);assert.deepEqual(walk.counts,{'166.67mm-tread':28,'35mm-porch':282});assert.equal(walk.clusters.reduce((n,x)=>n+x.points.length,0),310);
 assert.ok(probe.contacts.every(x=>x.blockers.length===1&&x.blockers[0].walkable&&!x.blockers[0].dynamic));
 for(const w of [walk,latest]){assert.equal(w.summary.passed,37);assert.equal(w.summary.routes,37);assert.equal(w.summary.nonflatReached,504);assert.equal(w.summary.nonflatSegments,504);assert.ok(w.fixtures.every(f=>f.pairReplay.pass&&f.fullReplay.pass));assert.ok(w.negative.every(f=>!f.replay.pass&&f.startSupport&&f.endSupport));assert.equal(w.highNegative.ceilingRejected,true);assert.equal(w.wallNegative.blocked,true)}
});
test('latest public step contact still denies actual high slab, solid wall, gate',()=>{
 for(const f of latest.fixtures){const i=new SupportIndex();f.colliders.forEach(c=>i.insert(c));assert.equal(i.bodyBlocked({east:f.sourceContact.point[0],north:f.sourceContact.point[1],radius:.27,standH:f.sourceContact.standH,bodyHeight:1.8}),true)}
 const n=latest.highNegative,i=new SupportIndex();i.insert(n.lower);i.insert(n.upper);assert.equal(i.bodyBlocked({east:n.point[0],north:n.point[1],radius:.27,standH:n.upper.bottomH-1.2,supportHeight:n.lower.topH}),true);
 const w=latest.wallNegative,j=new SupportIndex();j.insert(w.collider);assert.equal(j.bodyBlocked({east:w.point[0],north:w.point[1],radius:.27,standH:w.collider.bottomH,supportHeight:w.collider.bottomH}),true);
 for(const g of latest.negative){const ix=new SupportIndex();ix.insert(g.collider);const c=g.collider.polygon.reduce((s,p)=>[s[0]+p[0]/4,s[1]+p[1]/4],[0,0]);assert.equal(ix.bodyBlocked({east:c[0],north:c[1],radius:.27,standH:g.collider.bottomH,supportHeight:g.collider.bottomH}),true)}
});
test('original ramp parameters, exact source support/normal and new AB provider all precise samples',()=>{
 assert.deepEqual(ramps.links.map(l=>l.parameters.length),[134,120]);assert.equal(ramps.links[1].parameters.end.height,-187.6);assert.equal(ramps.links.reduce((n,l)=>n+l.proof.floorRays,0),3054);
 for(const l of ramps.links){assert.equal(l.mountAllowed,false);assert.equal(l.sourceLateralToR4LocalE,-1);assert.equal(l.proof.misses,0);assert.ok(l.proof.maxFloorError<.001);assert.ok(l.proof.minMeshClearance>=3.15);assert.ok(l.negativeCases.every(n=>n.actual===n.expected));
 const vertices=l.segments.flatMap(s=>s.worldFloorPolygon),triangles=l.segments.flatMap((_,i)=>[[4*i,4*i+1,4*i+2],[4*i,4*i+2,4*i+3]]),ix=new SupportIndex(),dispose=ix.registerSurface(createTriangleSurfaceProvider({id:l.id,domainId:l.domainId,vertices,triangles}));
 for(const p of l.legacyContractSamples){const q={east:p.world[0],north:p.world[1],heightH:p.floor+.02,maxDrop:.05,domainId:l.domainId},h=ix.query(q);assert.ok(h);assert.ok(Math.abs(h.topH-p.floor)<1e-5);assert.equal(ix.query({...q,domainId:'town'}),null)}
 dispose();const p=l.legacyContractSamples[0];assert.equal(ix.query({east:p.world[0],north:p.world[1],heightH:p.floor+.02,maxDrop:.05,domainId:l.domainId}),null);
 }
 assert.equal(ab.referenceAB,pinned);assert.equal(ab.links.reduce((n,l)=>n+l.rawMeshSamples.miss,0),3);assert.ok(ab.links.every(l=>l.exactPlaneSamples.miss.length===0&&l.downhill.pass&&l.uphill.pass&&!l.closedGate.pass&&!l.unloadedWalk.pass));
});
test('D fixed receipt no source change, scale conversion once, six leaves remain closed',()=>{
 assert.equal(donor.sourceCommit,'347130b692850a2eddbf96604f6b12193d0b8faf');assert.equal(donor.verifiedFiles.length,48);assert.equal(donor.counts.lods,17);assert.equal(donor.scaleRepairs.length,43);
 assert.equal(donor.doors.length,6);assert.ok(donor.doors.every(d=>d.enabled===false));assert.equal(donor.homes.reduce((n,h)=>n+h.publicScopedInsertQueryRemoveSamples,0),54);
 assert.equal(sha(blob(donor.DReceiptCommit,donor.DReceiptPath)),donor.DReceiptSha256);
 for(const h of registry.donor.homes)for(const c of h.components)assert.deepEqual(c.worldTransform.scale,[c.transform.scale[0],c.transform.scale[2],c.transform.scale[1]]);
});
test('latest public compiler and S-only lease consume actual C data, remaining conflicts explicit',()=>{
 const v=read('ab-shared-replay');assert.equal(v.referenceAB,'bcc1ed2d3aad8150ca7c542cc9fae365deeab692');assert.equal(v.mountAllowed,false);
 for(const x of v.sources)assert.equal(sha(blob(v.referenceAB,x.path)),x.sha256);
 assert.equal(v.compiler.chunks,94);assert.equal(v.compiler.uniqueAssets,782);assert.equal(v.compiler.instances,3513);assert.equal(v.compiler.sharedReferences,468);
 assert.ok(v.compiler.cases.revisionConflictRejected&&v.compiler.cases.rootEscapeRejected);
 assert.equal(v.compiler.cases.dependencyOnlyConflictRejected,false);assert.equal(v.compiler.cases.ownerOnlyConflictRejected,false);
 assert.equal(v.sOnly.actualColliders,105);assert.equal(v.sOnly.actualFloorSamples,54);assert.equal(v.sOnly.visualFetches,0);assert.equal(v.sOnly.allReleased,true);assert.equal(v.sOnly.doorStateBound,false);
});
test('old world checkpoints retained; only proposed wire origin shifts; no grants',()=>{
 assert.equal(domains.policy.realSavedDataInspected,false);assert.equal(domains.oldFeet.length,34);assert.ok(domains.oldFeet.every(x=>x.oldAdmittedByBounds&&x.newAdmittedByBounds&&x.proof.persistentWorldFootUnchanged));
 assert.equal(domains.oldFeet.filter(x=>x.proof.requiresWireReencode).length,27);assert.deepEqual(domains.decisions.filter(d=>d.sameOriginCanFit).map(d=>d.domainId),['underground/warrior-city']);
 assert.ok(domains.decisions.every(d=>d.approved===false));assert.ok(domains.closedSideWingRefs.every(d=>d.closed));assert.ok(domains.deniedCrossDomainEdges.every(d=>d.transferAllowed===false));
 assert.ok(registry.domainPartitions.every(d=>d.persistentWorldCheckpointRewriteRequired===false&&d.approved===false));
});
