/** Targeted combined-domain replay, using same pinned AB support. Old source
 * floor witnesses are limited to measured seam tiles, not a new runtime. */
import fs from 'node:fs';import crypto from 'node:crypto';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export async function createReplay(pin,ref){
 const latest='63e53468833c2226c466122c28125e59633ad543',paths=['src/client/engine/player/walk-sim.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support.ts','src/client/engine/physics/support-resource-registry.ts','src/client/engine/physics/source-bsp.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs'];
 const sources=paths.map(p=>{const h=sha(fs.readFileSync(path.join(pin,p)));assert.equal(h,sha(execFileSync('git',['show',ref+':'+p])));assert.equal(h,sha(execFileSync('git',['show',latest+':'+p])));return {path:p,sha256:h};});
 const {LocalWalkSim,WALK_METRES_PER_SECOND}=await import(pathToFileURL(path.join(pin,paths[0])).href),{parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,paths[1])).href);
 const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
 return (ix,o)=>{const p=o.group==='palace'?'c08-palace-seam':'c08-seam',g=read(base+p+'-revision.json').groups.find(g=>g.group===o.group),s=read(base+p+'-source.json').groups.find(g=>g.id===o.group),domainId=o.chunk.domainId,oldFrame=g.oldFrame,t={position:oldFrame.translation,rotation:[0,0,Math.sin(Math.atan2(oldFrame.rotation[1][0],oldFrame.rotation[0][0])/2),Math.cos(Math.atan2(oldFrame.rotation[1][0],oldFrame.rotation[0][0])/2)],scale:[1,1,1]};
 const toBox=(a,b)=>({min:[a[0],a[2],-b[1]],max:[b[0],b[2],-a[1]]}),floors=o.group==='palace'?s.retainedFloors.map(x=>toBox(x.bounds.min,[x.bounds.max[0],x.bounds.max[1],-2.4])):[o.group==='river'?toBox([48,134,-.32],[55,146.04,0]):toBox([0,-30,-.981],[180,30,0])];
 const id='c12-old-floor-witness-'+o.group,side={schemaVersion:2,assetId:id,source:'bounded detached old canonical floor',frame:{space:'instance-local',axes:'THREE'},floors,colliders:[]},c=toSupportColliders(parseCollisionSidecar(side,id),id,t,{domainId});for(const f of c.floors)ix.insert(f);
 try{const pts=o.worldRoute,[e,n,h]=pts[0],sim=new LocalWalkSim({east:e,north:n,height:h},ix);sim.setDomainId(domainId);let frames=0,dist=0,maxHeightError=0;
 for(let k=1;k<pts.length;k++){const goal=pts[k],d0=Math.hypot(goal[0]-sim.pose.east,goal[1]-sim.pose.north);dist+=Math.hypot(...goal.map((x,i)=>x-pts[k-1][i]));let limit=Math.ceil(d0/(WALK_METRES_PER_SECOND/60))+80,stuck=0;
 for(let j=0;j<limit;j++){const a=sim.pose,d=Math.hypot(goal[0]-a.east,goal[1]-a.north);if(d<.005)break;const rate=Math.min(1,d/(WALK_METRES_PER_SECOND/60));sim.update(1/60,{...blank,right:(goal[0]-a.east)/d*rate,forward:(goal[1]-a.north)/d*rate});frames++;maxHeightError=Math.max(maxHeightError,Math.abs(sim.pose.height-goal[2]));stuck=Math.hypot(sim.pose.east-a.east,sim.pose.north-a.north)<1e-7?stuck+1:0;if(stuck>=12)break;}
 assert(Math.hypot(sim.pose.east-goal[0],sim.pose.north-goal[1])<.005&&maxHeightError<=.05,JSON.stringify({group:o.group,goal,final:sim.pose,blocked:sim.blockedCount}));}
 assert(sim.pose.grounded&&sim.blockedCount===0);return {group:o.group,pass:true,frames,distanceM:dist,blocked:sim.blockedCount,maxHeightError,sourceFloorWitnessCount:floors.length,referenceAB:ref,latestByteIdentical:latest,sources,scope:'all C candidate S in this domain plus bounded original floor witnesses; not actual original host or full old geometry'};
 }finally{for(const f of c.floors)ix.remove(f.id);}
 };
}
