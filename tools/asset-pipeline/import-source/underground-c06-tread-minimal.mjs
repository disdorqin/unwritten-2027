/** Minimal actual source fixture for AB: a rotated legal stair contact can
 * block before the five axis-aligned floor probes see the next tread. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
const p='assets-source/world-v4/underground/c6-pre/',read=f=>JSON.parse(fs.readFileSync(f,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),r=read(p+'registry-candidate.json'),rec=read(p+'c06-donor-controller.json'),ref=rec.referenceAB,pin=path.resolve('.evidence/c6-shared-pinned',ref);
const imp=f=>import(pathToFileURL(path.join(pin,f)).href),{SupportIndex}=await imp('src/client/engine/physics/support.ts'),{LocalWalkSim,STEP_HEIGHT,BODY_RADIUS}=await imp('src/client/engine/player/walk-sim.ts'),{parseCollisionSidecar,toSupportColliders}=await imp('src/client/engine/physics/collision-sidecar.ts');
const rows=[],domainId='underground/warrior-city';
for(const q of rec.rows){
 const h=r.donor.homes.find(h=>h.id===q.house),raw=read('public'+h.sidecar),s=toSupportColliders(parseCollisionSidecar(raw,h.assetId),h.id+'-fixed',h.outerTransformOnly,{domainId}),floor=s.floors[0],tread=s.floors[9],ix=new SupportIndex();
 ix.insert(floor);ix.insert(tread);assert(tread.walkable);assert(tread.topH-floor.topH<STEP_HEIGHT);
 const start=q.full.final,goal=q.full.goal,sim=new LocalWalkSim(start,ix);sim.setDomainId(domainId);
 const [east,north]=q.full.diagnostic.next,probes=[[0,0],[-BODY_RADIUS,0],[BODY_RADIUS,0],[0,-BODY_RADIUS],[0,BODY_RADIUS]].map(([de,dn])=>({east:east+de,north:north+dn,hit:ix.query({east:east+de,north:north+dn,heightH:start.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId})}));
 assert(probes.every(p=>p.hit?.topH===floor.topH));
 const blocks=ix.bodyBlockingColliders({east,north,standH:floor.topH,supportHeight:floor.topH,radius:BODY_RADIUS,bodyHeight:1.8,domainId});assert.equal(blocks.length,1);assert.equal(blocks[0].id,tread.id);
 let best=Infinity,nearest;for(let i=0;i<tread.polygon.length;i++){const a=tread.polygon[i],b=tread.polygon[(i+1)%tread.polygon.length],d=[b[0]-a[0],b[1]-a[1]],t=Math.min(1,Math.max(0,((east-a[0])*d[0]+(north-a[1])*d[1])/(d[0]**2+d[1]**2))),v=a.map((x,k)=>x+d[k]*t),len=Math.hypot(v[0]-east,v[1]-north);if(len<best){best=len;nearest=v;}}
 assert(best<BODY_RADIUS);const toward=[(nearest[0]-east)/best,(nearest[1]-north)/best],test=[east+toward[0]*(best+.0001),north+toward[1]*(best+.0001)],inside=ix.query({east:test[0],north:test[1],heightH:start.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId});assert.equal(inside?.topH,tread.topH);
 const d=Math.hypot(goal[0]-start.east,goal[1]-start.north);for(let i=0;i<12;i++)sim.update(1/60,{forward:(goal[1]-start.north)/d,right:(goal[0]-start.east)/d,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
 assert.equal(sim.blockedCount,12);assert.equal(sim.pose.east,start.east);assert.equal(sim.pose.north,start.north);
 rows.push({house:h.id,sourceUri:h.sidecar,sourceSha256:sha(fs.readFileSync('public'+h.sidecar)),outerTransformOnly:h.outerTransformOnly,floor,tread,start,goal,next:[east,north],probes,nearestTreadDistance:best,nearestTreadPoint:nearest,actualNearbyTreadProbe:{point:test,hit:inside},blockedFrames:sim.blockedCount,result:sim.pose,stepHeight:STEP_HEIGHT,radius:BODY_RADIUS});
}
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,rows,rootCause:'actual circular body overlap with rotated walkable riser occurs before cardinal probes select it; pair-only replay reproduces 12/12 blocked frames. A true contact-supported step remedy belongs to AB, not C asset expansion.',scope:'no AB changes, no authorization; preserve unrelated upper decks and walls as blockers'}));
