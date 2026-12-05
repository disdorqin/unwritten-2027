/** Public AB provider consumer fixture; no new provider, host or permission. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import crypto from 'node:crypto';
const base='assets-source/world-v4/underground/c6-pre',r=JSON.parse(fs.readFileSync(base+'/ramp-provider-handoff.json')),baseline='3a6cb13298a1783c75a0ff8ee4f727d5c9f3d1d0',ref=execFileSync('git',['rev-parse',process.argv[2]??baseline],{encoding:'utf8'}).trim(),pin=path.resolve('.evidence/c6-walk-pinned',ref);
const {SupportIndex,createTriangleSurfaceProvider,createWorldTriangleSurfaceProvider}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/support.ts')).href),{LocalWalkSim}=await import(pathToFileURL(path.join(pin,'src/client/engine/player/walk-sim.ts')).href);
const sources=['src/client/engine/physics/support.ts','src/client/engine/player/walk-sim.ts'].map(p=>{const b=execFileSync('git',['show',ref+':'+p]);assert.ok(b.equals(fs.readFileSync(path.join(pin,p))));return {path:p,sha256:crypto.createHash('sha256').update(b).digest('hex')}});
const links=[];
function run(index,domain,start,end){const sim=new LocalWalkSim({east:start[0],north:start[1],height:start[2]},index);sim.setDomainId(domain);const delta=end.map((v,i)=>v-start[i]),len=Math.hypot(delta[0],delta[1]);let maxHeightError=0,frames=0;for(let i=0;i<Math.ceil(len/.125)+8;i++){const p=sim.pose,d=Math.hypot(end[0]-p.east,end[1]-p.north);if(d<.002)break;const s=Math.min(d/.125,1);sim.update(1/60,{forward:(end[1]-p.north)/d*s,right:(end[0]-p.east)/d*s,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++}const p=sim.pose;return {pass:Math.hypot(p.east-end[0],p.north-end[1])<.003&&Math.abs(p.height-end[2])<.08&&p.grounded,frames,pose:p,blockedFrames:sim.blockedCount}}
for(const l of r.links){
 const ix=new SupportIndex(),worldFloor=l.originalWorldMesh.find(x=>x.name==='depth-link-floor').trianglesWorldENH;
 const vertices=worldFloor.flat(),triangles=worldFloor.map((_,i)=>[3*i,3*i+1,3*i+2]);
 const meta={id:'uw.c.original-floor/'+l.id,domainId:l.domainId};
 const adapterInput={...meta,meshes:l.originalWorldMesh,surfaceMeshNames:['depth-link-floor']};
 const provider=createWorldTriangleSurfaceProvider?createWorldTriangleSurfaceProvider(adapterInput):createTriangleSurfaceProvider({...meta,vertices,triangles}),release=ix.registerSurface(provider);
 let adapterNegative=null;
 if(createWorldTriangleSurfaceProvider){for(const surfaceMeshNames of [[],['unknown'],['depth-link-floor','depth-link-floor']])assert.throws(()=>createWorldTriangleSurfaceProvider({...adapterInput,surfaceMeshNames}));assert.throws(()=>createWorldTriangleSurfaceProvider({...adapterInput,meshes:[...l.originalWorldMesh,l.originalWorldMesh.find(m=>m.name==='depth-link-floor')]}));adapterNegative={emptyRejected:true,unknownRejected:true,duplicateNameRejected:true,duplicateMeshRejected:true};}
 let pass=0,miss=0,maxError=0,maxNormalError=0;const misses=[];
 for(const s of l.legacyContractSamples){const h=ix.query({east:s.world[0],north:s.world[1],heightH:s.floor+.02,maxDrop:.05,domainId:l.domainId});if(!h){miss++;misses.push({along:s.along,lateral:s.lateralOriginal,point:s.world});continue}pass++;maxError=Math.max(maxError,Math.abs(h.topH-s.floor));const seg=l.segments.find(x=>s.along>x.along[0]+.0001&&s.along<x.along[1]-.0001);if(seg)maxNormalError=Math.max(maxNormalError,Math.hypot(...h.normal.map((v,i)=>v-seg.upNormalENH[i])))}
 const midpoint=l.legacyContractSamples.find(s=>s.along>l.parameters.length/2&&s.lateralOriginal===0),q={east:midpoint.world[0],north:midpoint.world[1],heightH:midpoint.floor+.02,maxDrop:.05};
 assert.equal(ix.query({...q,domainId:'underground/mine'}),null);assert.ok(ix.query({...q,domainId:l.domainId}));
 const from=l.legacyContractSamples.find(s=>s.along===.25&&s.lateralOriginal===0).world,to=l.legacyContractSamples.find(s=>s.along===l.parameters.length-.25&&s.lateralOriginal===0).world;
 const downhill=run(ix,l.domainId,from,to),uphill=run(ix,l.domainId,to,from);assert.ok(downhill.pass&&uphill.pass);
 // Source-derived provider sample, not a grant. An explicit closed gate
 // fixture blocks a span even while the underlying support remains present.
 ix.setTraversalGate({id:'review-closed',west:q.east-.35,east:q.east+.35,south:q.north-.35,north:q.north+.35,bottomH:midpoint.floor-.5,topH:midpoint.floor+3.5});
 const blocked=run(ix,l.domainId,from,to);assert.equal(blocked.pass,false);ix.removeTraversalGate('review-closed');
 release();release();assert.equal(ix.query({...q,domainId:l.domainId}),null);const unloaded=run(ix,l.domainId,from,to);assert.equal(unloaded.pass,false);
 // The same public provider with precise double-precision surveyed plane
 // vertices is the actual analytic footprint alternative; no horizontal tiles.
 const exact=l.segments.flatMap(s=>s.worldFloorPolygon),faces=l.segments.flatMap((_,i)=>[[4*i,4*i+1,4*i+2],[4*i,4*i+2,4*i+3]]);
 const exactIx=new SupportIndex(),off=exactIx.registerSurface(createTriangleSurfaceProvider({id:'uw.c.source-plane/'+l.id,domainId:l.domainId,vertices:exact,triangles:faces}));
 let exactPass=0,exactMiss=[];for(const s of l.legacyContractSamples){const h=exactIx.query({east:s.world[0],north:s.world[1],heightH:s.floor+.02,maxDrop:.05,domainId:l.domainId});if(h&&Math.abs(h.topH-s.floor)<1e-5)exactPass++;else exactMiss.push({along:s.along,lateral:s.lateralOriginal,world:s.world})}off();
 links.push({id:l.id,sourceTriangleCount:worldFloor.length,adapterUsed:!!createWorldTriangleSurfaceProvider,adapterNegative,rawMeshSamples:{pass,miss,misses,maxError,maxNormalError},exactPlaneSamples:{pass:exactPass,miss:exactMiss},downhill,uphill,closedGate:blocked,wrongDomainRejected:true,unloadRejected:true,unloadedWalk:unloaded,limitations:'centerline only. Original rib/lantern/roof clearance remains source contract; provider is not capsule or transfer authority. Gate is explicit diagnostic closure not production state.'});
 console.log('AB_PROVIDER',l.id,pass,miss,exactPass,exactMiss.length,downhill.pass,uphill.pass,blocked.pass,unloaded.pass);
}
fs.writeFileSync(base+(ref===baseline?'/ab-provider-replay.json':'/ab-provider-replay-'+ref.slice(0,9)+'.json'),JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,links},null,2)+'\n');
