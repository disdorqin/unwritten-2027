/** Actual fixed AB room/layer consumer on original placed D sidecar boxes.
 * Diagnostic tags only: no change to selected sidecar, domain or permission. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import crypto from 'node:crypto';
const base='assets-source/world-v4/underground/c6-pre',ref='fb73264e8ae0e297b3fe50337d66d9ed42459059',pin=path.resolve('.evidence/c6-shared-pinned',ref),old='75a6f8c7e',short=ref.slice(0,9);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),reg=read(base+'/registry-candidate.json');
const pairs=[['walk-replay-'+old+'-all.json','walk-replay-'+short+'-all.json'],['support-route-probe-'+old+'.json','support-route-probe-'+short+'.json'],['ab-shared-replay-'+old+'.json','ab-shared-replay-'+short+'.json']];
const comparisons=pairs.map(([a,b])=>{
 const aa=read(base+'/'+a),bb=read(base+'/'+b);assert.equal(bb.referenceAB,ref);
 for(const source of bb.sources??[]){const bytes=execFileSync('git',['show',ref+':'+source.path]);assert.equal(sha(bytes),source.sha256);}
 const {referenceAB:ar,sources:as,...x}=aa,{referenceAB:br,sources:bs,...y}=bb;assert.deepEqual(y,x);
 return {previous:a,replayed:b,replayedSha256:sha(fs.readFileSync(base+'/'+b)),sameResultIgnoringReferenceAndSourceHashes:true,sources:bb.sources??[],summary:bb.summary??(bb.groups?bb.groups.map(g=>({group:g.group,samples:g.samples,supported:g.supported,blocked:g.blocked,unsupported:g.unsupported})):bb.compiler)};
});
const paths=['src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts'];
for(const p of paths)assert.ok(fs.readFileSync(path.join(pin,p)).equals(execFileSync('git',['show',ref+':'+p])));
const {SupportResourceRegistry}=await import(pathToFileURL(path.join(pin,paths[0])).href),{SupportIndex}=await import(pathToFileURL(path.join(pin,paths[1])).href),{parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,paths[2])).href);
const middle=c=>c.polygon.reduce((a,b)=>[a[0]+b[0]/4,a[1]+b[1]/4],[0,0]),homes=[];
for(const h of reg.donor.homes){
 const raw=read('public'+h.sidecar),lower=raw.floors.findIndex(b=>Math.abs(b.max[1])<1e-6),upper=raw.floors.findIndex(b=>Math.abs(b.max[1]-3)<1e-6&&(b.max[0]-b.min[0])>1&&(b.max[2]-b.min[2])>1),wall=raw.colliders.findIndex(b=>Math.abs(b.min[1])<1e-6&&b.max[1]>2.1);
 assert.ok(lower>=0&&upper>=0&&wall>=0);
 const room0='diagnostic/'+h.id+'/ground',room1='diagnostic/'+h.id+'/upper',tag=(x,roomId,layerId)=>({...x,roomId,layerId});
 const fixture={...raw,floors:[tag(raw.floors[lower],room0,'L0'),tag(raw.floors[upper],room1,'L1')],colliders:[tag(raw.colliders[wall],room0,'L0')]};
 for(const bad of ['',3,null])assert.throws(()=>parseCollisionSidecar({...fixture,floors:[{...fixture.floors[0],roomId:bad}]},h.assetId));
 const ix=new SupportIndex(),service=new SupportResourceRegistry(ix,async()=>fixture),domainId='underground/warrior-city',lease=await service.acquire({assetId:h.assetId,revision:'scope-fixture-'+sha(JSON.stringify(fixture)).slice(0,16),uri:h.sidecar,domainId,chunkId:'uw.c.diagnostic.scope',instanceId:h.id,transform:h.outerTransformOnly});
 assert.equal(lease.colliderIds.length,3);
 const [lo,hi,wallBox]=lease.colliderIds.map(id=>ix.findByCanonical(id));assert.ok(lo&&hi&&wallBox);
 const oldPlaced=toSupportColliders(parseCollisionSidecar(raw,h.assetId),h.id,h.outerTransformOnly);
 for(const [x,y] of [[lo,oldPlaced.floors[lower]],[hi,oldPlaced.floors[upper]],[wallBox,oldPlaced.blockers[wall]]]){assert.equal(x.topH,y.topH);assert.equal(x.bottomH,y.bottomH);assert.deepEqual(x.polygon,y.polygon);}
 const p=middle(hi),q={east:p[0],north:p[1],heightH:hi.topH+.01,maxDrop:4,domainId};
 assert.equal(ix.query({...q,roomId:room0,layerId:'L0'})?.colliderId,lo.id);assert.equal(ix.query({...q,roomId:room1,layerId:'L1'})?.colliderId,hi.id);
 assert.equal(ix.query({...q,roomId:room0,layerId:'L1'}),null);assert.equal(ix.query({...q,roomId:'unknown',layerId:'L0'}),null);assert.equal(ix.query({...q,domainId:'underground/mine',roomId:room0,layerId:'L0'}),null);
 const w=middle(wallBox),bq={east:w[0],north:w[1],standH:wallBox.bottomH,radius:.05,bodyHeight:1.8,domainId};
 assert.equal(ix.bodyBlocked({...bq,roomId:room0,layerId:'L0'}),true);assert.equal(ix.bodyBlocked({...bq,roomId:room1,layerId:'L1'}),false);
 assert.ok(lease.release());assert.equal(ix.size,0);assert.equal(service.activeLeaseCount,0);assert.equal(ix.query(q),null);
 // Deliberate backward compatibility, not room authority: untagged real floor remains queryable by an unknown room.
 const legacy=new SupportIndex();legacy.insert({...oldPlaced.floors[lower],domainId});
 const compat=legacy.query({...q,roomId:'unknown',layerId:'unknown'});assert.ok(compat);
 homes.push({id:h.id,sourceSidecar:h.sidecar,sourceSha256:sha(fs.readFileSync('public'+h.sidecar)),floorIndices:[lower,upper],wallIndex:wall,lowerH:lo.topH,upperH:hi.topH,point:p,wallPoint:w,taggedIds:[lo.id,hi.id,wallBox.id],samePlacedGeometry:true,lowerAndUpperIsolated:true,wrongRoomLayerDomainRejected:true,matchedWallBlocks:true,mismatchedWallIgnored:true,invalidScopeRejected:true,released:true,legacyUnscopedStillQueryable:true});
}
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,comparisons,homes,scope:'Two actual stacked floor pairs and wall boxes, transient explicit diagnostic room/layer tags through real S-only parser/lease. No approved room map or authorization; legacy unscoped compatibility remains.'}));
