/** Actual AB LocalWalkSim over the full authored cockpit-to-ground route.
 * The independent full-GLB ray check must consume the resulting feet before
 * this is accepted as a geometry witness. No host or production permission. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='e734555a20fc3426bfb82815996746738001f7c1',B='assets-source/world-v4/review-d6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),ab=path.resolve('../window-b');
const files=['src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/player/walk-sim.ts','src/client/engine/physics/source-bsp.ts','src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const abHashes={};
for(const f of files){const bytes=execFileSync('git',['show',AB+':'+f]);assert.equal(fs.readFileSync(path.join(ab,f),'utf8').replace(/\r\n/g,'\n'),bytes.toString('utf8'));abHashes[f]=createHash('sha256').update(bytes).digest('hex');}
const imp=f=>import(pathToFileURL(path.join(ab,f)).href);
const {SupportIndex,createWorldTriangleSurfaceProvider}=await imp(files[0]),{SupportResourceRegistry}=await imp(files[2]),{LocalWalkSim,WALK_METRES_PER_SECOND,BODY_RADIUS}=await imp(files[3]);
const ix=new SupportIndex(),reg=new SupportResourceRegistry(ix,async u=>read(u)),domainId='candidate-x01',releases=[],leases=[];
const R=read(B+'registry-candidate.json'),packet=read(B+'d10-stable-station-expedition.json'),kit=read(B+'d19-kit-candidate-x01.json').rows.find(r=>r.role==='expedition'),variant=read('assets-source/world-v4/space/d19-landing-kit/variant.json'),hatch=read(B+'d-firstpiece-entry-contract.json').station.expeditionHatch,hv=read('assets-source/world-v4/space/d09-hatch-mount/variant.json'),ground=read(B+'d19-x01-cockpit-ground-receipt.json'),root=kit.gearPlacementENH,origin=R.placements['port-expedition-exterior'].compiledTransform.position;
const pose=t=>({...t,position:t.position.map((x,i)=>x-origin[i]+root[i])}),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((x,i)=>x-b[i]),transform=(v,t)=>{const p=v.map((x,i)=>x*t.scale[i]),q=t.rotation.slice(0,3),w=t.rotation[3],a=cross(q,p),b=cross(q,a);return p.map((x,i)=>x+2*w*a[i]+2*b[i]+t.position[i]);};
const sources={},supportRows=[];
function surface(id,triangles){if(!triangles.length)return;releases.push(ix.registerSurface(createWorldTriangleSurfaceProvider({id,domainId,meshes:[{name:id,trianglesWorldENH:triangles}],surfaceMeshNames:[id]})));supportRows.push({id,triangles:triangles.length});}
function checked(p,h){assert.equal(sha(p),h,p);sources[p]=h;}
const low=[63.4,45.9,21.9],high=[65.5,69.2,26.15];
function near(t){return [0,1,2].every(i=>Math.max(...t.map(p=>p[i]))>=low[i]&&Math.min(...t.map(p=>p[i]))<=high[i]);}
function walkable(t){const n=cross(sub(t[1],t[0]),sub(t[2],t[0])),l=Math.hypot(...n);return l>1e-10&&Math.abs(n[2])/l>=Math.cos(Math.PI/6);}
for(const id of packet.near.placementIds){
 const p=R.placements[id];if(!p||id.startsWith('port-dock-')||id.endsWith('-exterior')||id.endsWith('-engine-bank')||id.endsWith('cabin-17')||id.endsWith('cabin-13'))continue;
 const a=R.assetDefinitions[p.assetId],s=R.sidecarIndex[p.assetId],raw=read(a.collision.uri),g=raw.lowSupport??raw.supportTriangles;if(!g?.triangles?.length)continue;
 checked(s.source.path,s.source.sha256);const uri=raw.geometryUri??raw.mesh;checked('public'+uri,g.sourceSha256??raw.sourceSha256);
 const t=pose(p.compiledTransform),tris=g.triangles.map(f=>f.map(i=>transform(g.verticesENH[i],t))).filter(x=>near(x)&&walkable(x));
 surface(id,tris);
}
const supplement=read(B+'d19-x01-contact-supplement.json');
assert(supplement.candidateOnly&&supplement.mountAllowed===false);
for(const row of supplement.rows){
 const p=R.placements[row.placementId];assert.equal(p.assetId,row.assetId);
 checked('public'+row.sourceUri,row.sourceSha256);checked(row.sourceSidecar,row.sourceSidecarSha256);
 const t=pose(p.compiledTransform);surface(row.placementId+':exact-step-contact',row.trianglesLocalENH.map(f=>f.map(v=>transform(v,t))));
}
const terrain=[];
for(const p of Object.values(R.placements)){
 if(!p.assetId.startsWith('uw.alien.x01-red-canyon-mining.terrain-'))continue;
 const a=R.assetDefinitions[p.assetId],t=p.compiledTransform.position,s=read(a.collision.uri),spacing=s.spacingMetres;
 if(t[0]>66||t[0]+64<62||t[1]>70||t[1]+64<44)continue;
 checked('public'+a.visual.lods[0].uri,s.nearSha256);checked(a.collision.uri,R.sidecarIndex[p.assetId].source.sha256);
 assert.deepEqual(p.compiledTransform.scale,[1,1,1]);assert.deepEqual(p.compiledTransform.rotation,[0,0,0,1]);
 const pt=(e,n)=>[t[0]+e*spacing,t[1]+n*spacing,t[2]+s.heightsEN[e][n]];
 for(let e=0;e<32;e++)for(let n=0;n<32;n++){const a=pt(e,n),b=pt(e+1,n),c=pt(e+1,n+1),d=pt(e,n+1);if(c[0]<62||a[0]>66||c[1]<44||a[1]>70)continue;terrain.push([a,b,c],[a,c,d]);}
}
surface('authored-chart',terrain);
async function acquire(assetId,revision,uri,id,t){const l=await reg.acquire({assetId,revision,uri,domainId,chunkId:'x01-offline-walk',instanceId:id,transform:t});return l;}
const threshold=read('assets-source/world-v4/space/d19-threshold-v2/variant.json');assert(threshold.candidateOnly&&!threshold.mountAllowed);checked('public'+threshold.uri,threshold.sha256);checked(threshold.sidecar,threshold.sidecarSha256);leases.push(await acquire(threshold.assetId,threshold.sha256.slice(0,16),threshold.sidecar,'threshold-v2',{position:root,rotation:[0,0,0,1],scale:[1,1,1]}));
const a=variant.assetDefinitions.find(a=>a.assetId===kit.rampAsset);
checked('public'+a.uri,a.sha256);leases.push(await acquire(a.assetId,a.revision,a.sidecar,'ramp',kit.rampTransformENH));
const m=hv.mountAsset,change=read(B+'d10-stable-station-base.json').changes.find(x=>x.id==='port-expedition-d09-hinge-mount');
checked('public'+m.uri,m.sha256);leases.push(await acquire(m.assetId,m.sha256.slice(0,16),m.sidecar,'hatch-mount',pose(change.transform)));
checked('public'+hv.sourceLeaf.uri,hv.sourceLeaf.sha256);
let leaf=await acquire(hv.newLeafAssetId,hv.sourceLeaf.sha256.slice(0,16),hv.leafSidecar,'hatch',pose(hatch.closedAssemblyPose));
// Keep cockpit, hatch and ramp anchors. A small lateral interior route
// correction avoids the original cabin-14 trim at the diagonal footprint.
const pathPoints=ground.routeENH.map((p,i)=>i>=2&&i<=4?[p[0]-.24,p[1],p[2]]:p);
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false},dt=1/150,maxMove=WALK_METRES_PER_SECOND*dt;
function start(p){const h=ix.query({east:p[0],north:p[1],heightH:p[2]+.21,maxDrop:.42,domainId});assert(h,JSON.stringify(p));const s=new LocalWalkSim({east:p[0],north:p[1],height:h.topH},ix);s.setDomainId(domainId);return s;}
function walk(s,points){
 const feet=[[s.pose.east,s.pose.north,s.pose.height]],stats={frames:0,blocked:0,maxStep:0,maxFootError:0,pass:true};
 const blocked=s.blockedCount;
 for(const [k,p] of points.entries()){
  for(let i=0;i<1000;i++){
   const q=s.pose,de=p[0]-q.east,dn=p[1]-q.north,L=Math.hypot(de,dn);if(L<.00001)break;
   const scale=Math.sqrt(Math.min(1,L/maxMove));
   const t=s.update(dt,{...blank,right:de/L*scale,forward:dn/L*scale});stats.frames++;
   if(Math.hypot(t.east-q.east,t.north-q.north)<1e-8){stats.pass=false;stats.blocker={segment:k,from:q,goal:p,ids:ix.bodyBlockingColliders({east:q.east+de/L*Math.min(L,maxMove),north:q.north+dn/L*Math.min(L,maxMove),radius:BODY_RADIUS,standH:q.height,supportHeight:q.height,domainId}).map(x=>x.id)};break;}
   const h=ix.query({east:t.east,north:t.north,heightH:t.height+.21,maxDrop:.65,domainId});assert(h,'actual centre support missing');stats.maxFootError=Math.max(stats.maxFootError,Math.abs(t.height-h.topH));stats.maxStep=Math.max(stats.maxStep,Math.abs(t.height-q.height));assert(t.grounded);
   feet.push([t.east,t.north,t.height]);
  }
  if(!stats.pass||Math.hypot(s.pose.east-p[0],s.pose.north-p[1])>.00002){stats.pass=false;break;}
 }
 stats.blocked=s.blockedCount-blocked;return {stats,feet,final:s.pose};
}
const closed=walk(start(pathPoints[0]),pathPoints.slice(1));assert(!closed.stats.pass&&closed.stats.blocker?.ids.some(x=>leaf.colliderIds.includes(x)),JSON.stringify(closed.stats));
assert(leaf.release());leaf=await acquire(hv.newLeafAssetId,hv.sourceLeaf.sha256.slice(0,16),hv.leafSidecar,'hatch',pose(hatch.openAssemblyPoseCandidate));
const sim=start(pathPoints[0]),out=walk(sim,pathPoints.slice(1)),back=out.stats.pass?walk(sim,pathPoints.slice(0,-1).reverse()):null;
console.log('D19_FULL_WALK_SUMMARY '+JSON.stringify({AB,abHashes,sourceHashes:sources,supportRows,closed:closed.stats,out:out.stats,back:back?.stats,final:sim.pose,scope:'actual AB LocalWalkSim, source-exact supplemental contact triangles, threshold v2, ramp and hatch S; source full mesh ray validation required',candidateOnly:true,mountAllowed:false}));
assert(out.stats.pass&&back?.stats.pass,JSON.stringify({out:out.stats,back:back?.stats}));
assert(out.stats.blocked===0&&back.stats.blocked===0&&Math.hypot(sim.pose.east-pathPoints[0][0],sim.pose.north-pathPoints[0][1])<.00002);
for(const l of [...leases,leaf])assert(l.release());for(const r of releases)r();assert.equal(ix.size,0);assert.equal(reg.activeLeaseCount,0);
console.log('D19_FULL_WALK_FEET '+JSON.stringify({out:out.feet.map(v=>v.map(x=>+x.toFixed(7))),back:back.feet.map(v=>v.map(x=>+x.toFixed(7))),zeroResidual:true}));
