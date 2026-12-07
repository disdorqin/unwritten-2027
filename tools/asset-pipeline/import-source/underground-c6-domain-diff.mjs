/** Read-only old domain/wire/permission comparison. No real guest files read or written. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const base='assets-source/world-v4/underground',out=base+'/c6-pre',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),r=read(out+'/registry-candidate.json'),s=read(base+'/r4/legacy-survey.json'),ss=read(base+'/r4/legacy-side-survey.json'),ref='3a6cb13298a1783c75a0ff8ee4f727d5c9f3d1d0',pin=path.resolve('.evidence/c6-domain-pinned',ref);
const paths=['src/presence/world-domain-registry.ts','src/presence/protocol.ts','src/presence/anonymous-guest-ledger.ts','src/presence/server.ts','src/presence/world-domain-transfer-router.ts','src/shared/underground-zodiac-sites.ts','tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts','tools/voxel-tavern/town-blockout/town-c-r30-deep-assembly.ts','src/presence/mounted-crystal-runtime.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p],{maxBuffer:32*1024*1024}),f=path.join(pin,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {path:p,sha256:crypto.createHash('sha256').update(b).digest('hex')}});
fs.writeFileSync(path.join(pin,'package.json'),'{"type":"module"}');
const R=await import(pathToFileURL(path.join(pin,paths[0])).href),W=await import(pathToFileURL(path.join(pin,paths[1])).href),registry=R.validatePresenceWorldDomains(R.defaultPresenceWorldDomains);
const point=a=>({east:a[0],north:a[1],height:a[2]}),arr=p=>[p.east,p.north,p.height],dims=d=>[d.width,d.depth,d.height],coord=(d,p)=>arr(R.worldFootToPresenceLocal(d,point(p))??{east:NaN,north:NaN,height:NaN}),bounded=(d,p)=>!!R.worldFootToPresenceLocal(d,point(p)),near=(a,b,eps)=>assert.ok(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<=eps);
const oldFeet=[];
const add=(id,domain,p,source)=>oldFeet.push({id,domain,world:Array.isArray(p)?p:arr(p),source});
add('first-shaft-landing','underground/mine',s.first.landing,'legacy-survey.first');
add('first-mine-down','underground/mine',s.firstMineDownFoot,'legacy-survey.firstMineDownFoot');
for(const k of ['world','call','previous'])add('return-'+k,'underground/mine',s.returnStation[k],'legacy-survey.returnStation');
for(const [k,p] of Object.entries(s.secondMineRegisteredFeet))add('second-mine-'+k,'underground/mine-2',p,'legacy-survey.secondMineRegisteredFeet');
for(const [layer,feet] of Object.entries(s.worldFeet)){const domain={minus140:'underground/mine-2',minus165:'underground/warrior-city',minus190:'underground/palace'}[layer];for(const [k,p] of Object.entries(feet))add(layer+'-'+k,domain,p,'legacy-survey.worldFeet')}
for(const k of ['entry','exit'])add('crystal-'+k,'underground/crystal',s.crystal[k],'legacy-survey.crystal');
add('mine-crystal-threshold','underground/mine',s.crystal.threshold,'legacy-survey.crystal.threshold');add('crystal-threshold','underground/crystal',s.crystal.threshold,'legacy-survey.crystal.threshold');
for(const l of s.links){for(const k of ['start','end'])add(l.id+'-'+k,'underground/link/'+l.id,l[k],'legacy-survey.links')}
const first=p=>{const {landing,yaw,localPool}=s.first,c=Math.cos(yaw),n=Math.sin(yaw),x=p[0]-localPool[0],z=p[2]-localPool[2];return [landing.east+c*x+n*z,landing.north+n*x-c*z,landing.height+p[1]-localPool[1]]};
const frame=(f,p)=>{const {yaw,worldOffset:o}=f,c=Math.cos(yaw),n=Math.sin(yaw);return [o.east+c*p[0]-n*p[1],o.north+n*p[0]+c*p[1],o.height+p[2]]};
const fCity=s.frames.find(x=>x.id==='minus165').frame,fPalace=s.frames.find(x=>x.id==='minus190').frame;
add('old-pickaxe','underground/mine',first(ss.oldAnchors.minePickaxe.approach),'legacy-side-survey old XYZ');
add('old-recovery','underground/mine',first(ss.oldAnchors.mine.campRecovery.position),'legacy-side-survey old XYZ');
for(const x of ss.oldAnchors.workfaces)add(x.id,'underground/mine',first(x.foot),'legacy-side-survey old workface XYZ');
add('old-forge','underground/warrior-city',frame(fCity,[ss.oldAnchors.forge.east,ss.oldAnchors.forge.north,ss.oldAnchors.forge.height+165]),'legacy-side-survey original city absolute height datum');
add('old-guardian','underground/palace',frame(fPalace,arr({east:ss.oldAnchors.palace.guardianReserve.east,north:ss.oldAnchors.palace.guardianReserve.north,height:ss.oldAnchors.palace.guardianReserve.height})),'legacy-side-survey palace local');
add('old-navigation','underground/palace',frame(fPalace,arr(ss.oldAnchors.vault.foot)),'legacy-side-survey palace local');
const decisions=[];
for(const d of r.domainPartitions){const old=registry.get(d.domainId);assert.deepEqual(arr(old.origin),d.existingOrigin);assert.deepEqual(dims(old),d.existingSize);
 const b=d.globalCandidateBounds,negativeAxes=d.existingOrigin.map((v,i)=>({axis:['E','N','H'][i],shortfall:Math.max(0,v-b.min[i])})).filter(x=>x.shortfall>0);
 const retainOrigin=d.existingOrigin.slice(),extent=b.max.map((v,i)=>Math.ceil(Math.max(d.existingSize[i],v-retainOrigin[i]+1))),sameOriginCanFit=!negativeAxes.length&&extent.every(x=>x<=R.maxPresenceCoordinateMetres);
 const candidate={id:d.domainId,origin:point(d.proposedOrigin),width:d.proposedSize[0],depth:d.proposedSize[1],height:d.proposedSize[2]};
 assert.ok(R.validatePresenceWorldDomains([candidate]));
 const rooms=r.regions.flatMap(g=>g.rooms).filter(x=>x.domainId===d.domainId),points=rooms.flatMap(c=>c.routes.flatMap(q=>q.worldPoints)),outside=points.filter(p=>!bounded(old,p));
 const chunks=r.registryPayload.chunks.filter(x=>x.domainId===d.domainId),outsideChunks=chunks.filter(c=>!bounded(old,c.bounds.min)||!bounded(old,c.bounds.max)).map(c=>({id:c.chunkId,bounds:c.bounds,lowerAxes:d.existingOrigin.map((x,i)=>x>c.bounds.min[i]?['E','N','H'][i]:null).filter(Boolean)}));
 decisions.push({domainId:d.domainId,existing:{origin:retainOrigin,size:d.existingSize},candidateWorldBounds:b,negativeAxes,sameOriginCanFit,requiredPositiveExtentIfSameOrigin:extent,oldOutsideChunkCount:outsideChunks.length,oldOutsideChunks:outsideChunks,routeWaypointCount:points.length,oldOutOfBoundsWaypoints:outside.length,firstOutsideWaypoints:outside.slice(0,5),proposedReviewOnly:{origin:d.proposedOrigin,size:d.proposedSize},preferred:sameOriginCanFit?'retain origin and existing wire encoding; extent-only proposal after permission review':'HOLD: old unsigned wire local has negative coordinates; do not shift origin until versioned client/server cutover and old foot proof approved; consider relocating expansion or separately authorized domain only if total-control chooses',approved:false});
}
// Proposals expand AABBs, never grant membership. Quantify old/new
// overlapping registrations for total-control review; preserve old IDs.
const interval=d=>({min:arr(d.origin??{east:0,north:0,height:0}),max:arr(d.origin??{east:0,north:0,height:0}).map((x,i)=>x+dims(d)[i]*arr(d.scale??{east:1,north:1,height:1})[i])});
const intersect=(a,b)=>a.min.map((v,i)=>Math.min(a.max[i],b.max[i])-Math.max(v,b.min[i]));
const overlaps=[];
for(const d of decisions){const old=registry.get(d.domainId),p=d.proposedReviewOnly,candidate={id:d.domainId,origin:point(p.origin),width:p.size[0],depth:p.size[1],height:p.size[2]};for(const other of registry.values()){if(other.id===d.domainId)continue;const before=intersect(interval(old),interval(other)),after=intersect(interval(candidate),interval(other));if(after.every(x=>x>0))overlaps.push({candidateDomain:d.domainId,existingOtherDomain:other.id,oldOverlap:before.every(x=>x>0)?before:null,proposedOverlap:after,permission:'none; retain active domain and original owner'});}}
const tests=[];
for(const x of oldFeet){const old=registry.get(x.domain);assert.ok(old);const local=R.worldFootToPresenceLocal(old,point(x.world)),d=r.domainPartitions.find(d=>d.domainId===x.domain),next=d?{id:x.domain,origin:point(d.proposedOrigin),width:d.proposedSize[0],depth:d.proposedSize[1],height:d.proposedSize[2]}:old;
 const newLocal=R.worldFootToPresenceLocal(next,point(x.world));let proof=null;
 if(local){assert.ok(newLocal);const enc=(p)=>{const cm=arr(p).map(v=>Math.round(v*100));assert.ok(cm.every(v=>Number.isInteger(v)&&v>=0&&v<=65535));const b=W.writeSnapshot([{id:1,east:cm[0],north:cm[1],height:cm[2],yaw:0,seq:1}]);const q=W.readRecord(b.subarray(1));assert.ok(q);assert.deepEqual([q.east,q.north,q.height],cm);return {cm,hex:b.toString('hex'),worldLocalRounded:point(cm.map(v=>v/100))}};
  const before=enc(local),after=enc(newLocal),oldBack=R.presenceLocalFootToWorld(old,before.worldLocalRounded),newBack=R.presenceLocalFootToWorld(next,after.worldLocalRounded);assert.ok(oldBack&&newBack);near(arr(oldBack),x.world,.005001);near(arr(newBack),x.world,.005001);
  const stale=R.presenceLocalFootToWorld(next,before.worldLocalRounded);
  proof={old:before,new:after,oldRoundTripWorld:arr(oldBack),newRoundTripWorld:arr(newBack),staleOldWireInterpretedInNewFrame:stale?arr(stale):null,requiresWireReencode:before.hex!==after.hex,checkpointFixture:{domain:x.domain,revision:7,foot:{...point(x.world),yaw:0}},persistentWorldFootUnchanged:true};
 }
 tests.push({...x,oldAdmittedByBounds:!!local,newAdmittedByBounds:!!newLocal,proof,permission:'geometry / wire proof only; no transfer or quest grant'});
}
const oldAnchorSource={survey:base+'/r4/legacy-survey.json',sideSurvey:base+'/r4/legacy-side-survey.json',firstMineFrame:s.first,crystalFrame:s.crystal,layerFrames:s.frames,oldAnchors:ss.oldAnchors,zodiac:s.zodiac,returnStation:s.returnStation,links:s.links.map(({samples,...l})=>l)};
assert.ok(r.crossDomainEdges.every(x=>x.transferAllowed===false));assert.ok(r.regions.every(x=>x.closedWall===true));
const result={candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,decisions,overlaps,oldFeet:tests,oldAnchorSource,policy:{persistentCheckpoint:'GuestCheckpoint.foot is WORLD ENH metre plus yaw, not old local centimetres; server encodes on restore. Never rewrite real ledger merely because registry origin changes.',wire:'uint16 centimetres; changed origin changes wire bytes. No mixed old/new client session until version negotiation; stale old bytes are invalid or displaced. Preserve domain/revision/ride/authority.',rollback:'No migration performed. Before any future switch freeze admissions, snapshot old registry/protocol and guest ledger, retain old world checkpoint, test matching version restore/return and rollback in isolation. Do not change persisted principal, permissions, rewards, ride or revision.',protected:'Four closed side-wing wall alternatives, two cross-crystal seams denied, original shaft/return, pump/ferry, forge, stars, guardian, vault and original links remain authoritative. Bounds alone grant nothing.',realSavedDataInspected:false},closedSideWingRefs:r.regions.map(x=>({group:x.group,closed:x.closedWall,source:x.conditionalSideWing})),deniedCrossDomainEdges:r.crossDomainEdges,originalActivityRef:out+'/activities.json'};
fs.writeFileSync(out+'/domain-origin-diff.json',JSON.stringify(result,null,2)+'\n');console.log('DOMAIN',decisions.map(d=>[d.domainId,d.sameOriginCanFit,d.negativeAxes,d.oldOutsideChunkCount,d.oldOutOfBoundsWaypoints]));console.log('OLD_FEET',tests.length,'valid',tests.filter(t=>t.oldAdmittedByBounds).length,'invalid',tests.filter(t=>!t.oldAdmittedByBounds).map(t=>t.id),'wireChanged',tests.filter(t=>t.proof?.requiresWireReencode).length);
