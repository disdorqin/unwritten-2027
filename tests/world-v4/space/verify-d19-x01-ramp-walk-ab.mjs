/** Targeted offline readback of actual AB LocalWalkSim, exact authored
 * terrain and apron S, actual ramp and rail S. Not full ship blocker or host. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const AB='05abb22f0',B='assets-source/world-v4/review-d6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const cache=path.join(process.cwd(),'.evidence/d19-x01-walk-ab',AB);
for(const f of ['src/shared/world-v4/schema.ts','src/shared/world-v4/coordinates.ts','src/shared/world-v4/validate.ts','src/client/engine/physics/support.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','src/client/engine/player/walk-sim.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,execFileSync('git',['-C','../window-b','show',AB+':'+f]));
}
const imp=f=>import(pathToFileURL(path.join(cache,f)).href);
const {SupportIndex,createWorldTriangleSurfaceProvider}=await imp('src/client/engine/physics/support.ts'),{SupportResourceRegistry}=await imp('src/client/engine/physics/support-resource-registry.ts'),{LocalWalkSim}=await imp('src/client/engine/player/walk-sim.ts');
const index=new SupportIndex(),reg=new SupportResourceRegistry(index,async u=>read(u)),domainId='candidate-x01';
const v=read('assets-source/world-v4/space/d19-landing-kit/variant.json'),r=read(B+'d19-kit-candidate-x01.json').rows.find(r=>r.role==='expedition'),a=v.assetDefinitions.find(a=>a.assetId===r.rampAsset);
assert(r.rampCertified&&sha('public'+a.uri)===a.sha256);
const l=await reg.acquire({assetId:a.assetId,revision:a.revision,uri:a.sidecar,domainId,chunkId:'x01-ramp-test',instanceId:'ramp',transform:r.rampTransformENH});
const registry=read(B+'registry-candidate.json'),terrain=[];let tiles=0;
for(const p of Object.values(registry.placements)){
 if(!p.assetId.startsWith('uw.alien.x01-red-canyon-mining.terrain-'))continue;
 const a=registry.assetDefinitions[p.assetId],t=p.compiledTransform.position,s=read(a.collision.uri),spacing=s.spacingMetres;
 if(t[0]>66||t[0]+64<62||t[1]>56||t[1]+64<44)continue;
 assert.equal(sha('public'+a.visual.lods[0].uri),s.nearSha256);assert.deepEqual(p.compiledTransform.scale,[1,1,1]);assert.deepEqual(p.compiledTransform.rotation,[0,0,0,1]);tiles++;
 const pt=(e,n)=>[t[0]+e*spacing,t[1]+n*spacing,t[2]+s.heightsEN[e][n]];
 for(let e=0;e<32;e++)for(let n=0;n<32;n++){
  const a=pt(e,n),b=pt(e+1,n),c=pt(e+1,n+1),d=pt(e,n+1);
  if(c[0]<62||a[0]>66||c[1]<44||a[1]>56)continue;
  terrain.push([a,b,c],[a,c,d]);
 }
}
const apron=read('assets-source/world-v4/space/fleet-r3/aft-dock-apron.support.json');
assert.equal(sha('public'+apron.mesh),apron.sourceSha256);
const s=apron.supportTriangles,top=s.triangles.map(t=>t.map(i=>s.verticesENH[i])).filter(t=>t.every(p=>p[2]>.04)).map(t=>t.map(p=>p.map((v,i)=>v+r.gearPlacementENH[i])));
const release=index.registerSurface(createWorldTriangleSurfaceProvider({id:'source-apron',domainId,meshes:[{name:'apron',trianglesWorldENH:top}],surfaceMeshNames:['apron']}));
const releaseTerrain=index.registerSurface(createWorldTriangleSurfaceProvider({id:'source-chart',domainId,meshes:[{name:'chart',trianglesWorldENH:terrain}],surfaceMeshNames:['chart']}));
const input=forward=>({forward,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
const [e,n,h]=r.rampTransformENH.position,[,len,drop]=r.rampTransformENH.scale,startN=n+len+.4,endN=n-.5;
const start=index.query({east:e,north:startN,heightH:h+drop+.2,maxDrop:.4,domainId});assert(start);
const sim=new LocalWalkSim({east:e,north:startN,height:start.topH},index);sim.setDomainId(domainId);
let frames=0,maxStep=0,maxFootError=0;const legs=[];
for(const [target,dir] of [[endN,-1],[startN,1]]){
 const begin=sim.blockedCount,from=sim.pose.north;let steps=0;
 while(dir*(target-sim.pose.north)>.051&&steps++<400){
  const before=sim.pose,after=sim.update(1/150,input(dir));frames++;
  const trueSupport=index.query({east:after.east,north:after.north,heightH:after.height+.2,maxDrop:.6,domainId});
  assert(trueSupport,'no support');
  maxStep=Math.max(maxStep,Math.abs(after.height-before.height));maxFootError=Math.max(maxFootError,Math.abs(after.height-trueSupport.topH));
 }
 legs.push({from,target,pose:sim.pose,frames:steps,blocked:sim.blockedCount-begin,reached:Math.abs(sim.pose.north-target)<=.051});
 if(!legs.at(-1).reached)break;
}
assert(legs.length===2&&legs.every(l=>l.reached&&l.blocked===0&&l.pose.grounded));
assert(maxStep<=.18&&maxFootError<=.25);
const mid=n+len/2,midH=h+drop/2,edge=new LocalWalkSim({east:e,north:mid,height:midH},index);edge.setDomainId(domainId);
for(let i=0;i<40;i++)edge.update(1/150,{...input(0),right:1});
assert(edge.blockedCount>0&&edge.pose.east-e<.65);
const wrong=new LocalWalkSim({east:e,north:mid,height:midH},index);wrong.setDomainId('wrong-domain');wrong.update(1/150,input(1));assert.equal(wrong.pose.north,mid);assert.equal(wrong.blockedCount,1);
release();releaseTerrain();l.release();assert.equal(index.size,0);assert.equal(reg.activeLeaseCount,0);
const removed=new LocalWalkSim({east:e,north:mid,height:midH},index);removed.setDomainId(domainId);removed.update(1/150,input(1));assert.equal(removed.pose.north,mid);assert.equal(removed.blockedCount,1);
console.log('D19_AB_RAMP_WALK '+JSON.stringify({AB,tiles,terrainTriangles:terrain.length,apronTriangles:top.length,frames,legs,maxStep,maxFootError,allReached:true,railBlockedFrames:edge.blockedCount,wrongDomainBlocked:true,removedLeaseBlocked:true,zeroResidual:true,candidateOnly:true,mountAllowed:false,scope:'actual local locomotion, exact source apron+chart support and v2 ramp guards, no whole-ship blockers or host'}));
