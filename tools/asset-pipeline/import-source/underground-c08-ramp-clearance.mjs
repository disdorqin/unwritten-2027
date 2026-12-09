/** Actual original ramp triangle solids, source passage and pinned AB walk.
 * New lateral/oblique whole-link swept witnesses, not prior vertical sample grid.
 * No gate opening, cross-domain transfer, new provider or host change. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,DoubleSide,Vector3,Raycaster} from 'three';
import * as C from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
const base='assets-source/world-v4/underground/c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),ref='1bfc9764cef2a6a4c180a1b2202d2cd39c8f7132',pin=path.resolve('.evidence/c6-shared-pinned',ref);
const r=read(base+'ramp-provider-handoff.json'),old=read(base+'ramp-endpoint-review.json');
const paths=['src/client/engine/physics/support.ts','src/client/engine/player/walk-sim.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]);assert(b.equals(fs.readFileSync(path.join(pin,p))));return {path:p,sha256:sha(b)}});
const file='tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts',blob=execFileSync('git',['show',old.sourceRef+':'+file]);assert.equal(blob.toString().replace(/\r\n/g,'\n'),fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'));
const {SupportIndex,createTriangleSurfaceProvider}=await import(pathToFileURL(path.join(pin,paths[0])).href),{LocalWalkSim}=await import(pathToFileURL(path.join(pin,paths[1])).href);
const blank={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
const v=p=>new Vector3(p.east,p.height,-p.north),raw=p=>new Vector3(p[0],p[2],-p[1]);
const mat=new MeshBasicMaterial({side:DoubleSide}),ray=new Raycaster(),rows=[];
for(const l of C.r30DepthLinks){
 const f=r.links.find(x=>x.id===l.id),basis=f.alongBasisEN,lat=f.originalLateralBasisEN;
 // Shift geometry to local origin before Float32 upload; actual source triangles unchanged.
 const origin=v(l.start),meshes=f.originalWorldMesh.filter(m=>!['depth-link-floor','depth-link-inlaid-wayfinding'].includes(m.name)).map(m=>{
  const g=new BufferGeometry(),pos=m.trianglesWorldENH.flatMap(t=>t.flatMap(p=>raw(p).sub(origin).toArray()));g.setAttribute('position',new Float32BufferAttribute(pos,3));g.computeBoundingSphere();const mesh=new Mesh(g,mat);mesh.name=m.name;mesh.updateMatrixWorld(true);return mesh;
 });
 const ix=new SupportIndex(),vertices=f.segments.flatMap(s=>s.worldFloorPolygon),triangles=f.segments.flatMap((_,i)=>[[4*i,4*i+1,4*i+2],[4*i,4*i+2,4*i+3]]),release=ix.registerSurface(createTriangleSurfaceProvider({id:'uw.c.c08/'+l.id,domainId:f.domainId,vertices,triangles}));
 let rays=0,failed=[],minSide=Infinity,minHead=Infinity,contractPass=0;
 function cast(o,dir,far){rays++;ray.set(o,dir);ray.near=1e-5;ray.far=far;return ray.intersectObjects(meshes,false)[0];}
 // Both side lanes and centre, 0.25m spacing plus actual rib/lantern stations.
 const stations=[...new Set([...Array.from({length:Math.floor((l.length-.5)/.25)+1},(_,i)=>.25+i*.25),...f.ribs.map(x=>typeof x==='number'?x:x.along).filter(Number.isFinite),...f.lanterns.map(x=>typeof x==='number'?x:x.along).filter(Number.isFinite)])].filter(a=>a>=.25&&a<=l.length-.25).sort((a,b)=>a-b);
 for(const a of stations)for(const b of [-1,0,1]){
  const p=C.r30LinkPoint(l,a,b),pass=C.r30LinkPassage(l,p.east,p.north,.27,1.8);if(!pass){failed.push({a,b,kind:'contract'});continue;}contractPass++;
  const o=v(p).sub(origin);
  for(const z of [.24,.9,1.7])for(const sign of [-1,1]){
   const hit=cast(o.clone().add(new Vector3(0,z,0)),new Vector3(sign*lat[0],0,-sign*lat[1]),2.8);
   if(hit){minSide=Math.min(minSide,hit.distance);if(hit.distance<.27)failed.push({a,b,z,sign,kind:'side',mesh:hit.object.name,distance:hit.distance});}
  }
  for(const delta of [-.27,0,.27]){
   const hit=cast(o.clone().add(new Vector3(lat[0]*delta,.03,-lat[1]*delta)),new Vector3(0,1,0),5);
   if(hit){minHead=Math.min(minHead,hit.distance+.03);if(hit.distance+.03<1.8)failed.push({a,b,delta,kind:'head',mesh:hit.object.name,distance:hit.distance+.03});}
   else failed.push({a,b,delta,kind:'roof-missing'});
  }
 }
 const journeys=[];
 for(const lane of [-1,0,1])for(const reversed of [false,true]){
  // Alternate lane mid-link for oblique route; preserve original legal envelope.
  const local=[[.25,lane],[l.length*.30,lane],[l.length*.55,-lane],[l.length*.8,-lane],[l.length-.25,lane]];if(reversed)local.reverse();
  const points=local.map(([a,b])=>C.r30LinkPoint(l,a,b)),sim=new LocalWalkSim(points[0],ix);sim.setDomainId(f.domainId);
  let frames=0,invalid=0,maxError=0;
  for(const target of points.slice(1)){
   const limit=Math.ceil(Math.hypot(target.east-sim.pose.east,target.north-sim.pose.north)/.125)+100; // fractional input is squared by real controller; allow convergence, never teleport
   for(let j=0;j<limit;j++){
    const p=sim.pose,d=Math.hypot(target.east-p.east,target.north-p.north);if(d<.005)break;
    const rate=Math.min(d/.125,1);sim.update(1/60,{...blank,right:(target.east-p.east)/d*rate,forward:(target.north-p.north)/d*rate});frames++;
    const n=sim.pose,source=C.r30LinkPassage(l,n.east,n.north,.27,1.8);if(!source)invalid++;else maxError=Math.max(maxError,Math.abs(n.height-source.floor));
    // Actual forward swept ray at 3 body heights and 3 lateral offsets.
    const delta=new Vector3(n.east-p.east,0,-(n.north-p.north)),len=delta.length();if(len>1e-6){delta.normalize();for(const z of [.24,.9,1.7])for(const side of [-.27,0,.27]){
      const hit=cast(v(p).sub(origin).add(new Vector3(lat[0]*side,z,-lat[1]*side)),delta,len);if(hit){invalid++;failed.push({kind:'motion-ray',lane,reversed,mesh:hit.object.name,world:[p.east,p.north,p.height],distance:hit.distance});}
    }}
   }
   if(Math.hypot(target.east-sim.pose.east,target.north-sim.pose.north)>.005){invalid++;break;}
  }
  const target=points.at(-1),pass=invalid===0&&Math.hypot(target.east-sim.pose.east,target.north-sim.pose.north)<.005&&Math.abs(target.height-sim.pose.height)<.08&&sim.pose.grounded;
  journeys.push({lane,reversed,local,frames,invalid,maxError,blocked:sim.blockedCount,final:sim.pose,pass});
 }
 release();assert.equal(ix.query({east:l.start.east,north:l.start.north,heightH:l.start.height+.03,maxDrop:.1,domainId:f.domainId}),null);
 rows.push({id:l.id,domainId:f.domainId,stations:stations.length,contractPass,rays,minSide,minHead,failedCount:failed.length,failures:failed.slice(0,24),journeys,unloadRejected:true,endpointRef:old.endpoints.filter(e=>e.link===l.id).map(e=>({side:e.side,domainId:e.domainId,socket:e.socket,exactBothSupport:e.exactBothSupport}))});for(const m of meshes)m.geometry.dispose();
}
mat.dispose();
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,sources,sourceContractSha256:sha(blob),rampSourceSha256:sha(fs.readFileSync(base+'ramp-provider-handoff.json')),endpointSourceSha256:sha(fs.readFileSync(base+'ramp-endpoint-review.json')),rows,scope:'finite actual triangle lateral/head and motion rays, exact source passage per movement frame, AB actual controller on original exact ramp planes; no capsule CCD guarantee or live cross-domain transfer'}));
