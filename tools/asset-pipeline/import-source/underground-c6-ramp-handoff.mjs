/** Original R30 exact support + real THREE triangles, no provider implementation.
 * Geometry construction is isolated offline; no viewer, renderer, authority, or mounting into game. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import {Group,Vector3,Matrix4,Raycaster} from 'three';
const root=process.cwd(),base='assets-source/world-v4/underground',out=base+'/c6-pre',reg=JSON.parse(fs.readFileSync(out+'/registry-candidate.json')),ref=reg.referenceAB,dir=path.resolve('.evidence/c6-ramp-pinned',ref);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),blob=p=>execFileSync('git',['show',ref+':'+p],{maxBuffer:32*1024*1024}),sources=new Map();
function extract(p){if(sources.has(p))return;const b=blob(p),f=path.join(dir,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);sources.set(p,{path:p,sha256:sha(b)});for(const m of b.toString().matchAll(/(?:from\s+|import\s*)['"](\.[^'"]+)['"]/g)){let q=path.posix.normalize(path.posix.join(path.posix.dirname(p),m[1]));if(q.endsWith('.js'))q=q.slice(0,-3)+'.ts';else if(!q.endsWith('.ts'))q+='.ts';extract(q)}}
const contract='tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts',geometry='tools/voxel-tavern/town-blockout/town-c-r30-depth-corridor.ts';
extract(contract);extract(geometry);fs.writeFileSync(path.join(dir,'package.json'),'{"type":"module"}');
const C=await import(pathToFileURL(path.join(dir,contract)).href),G=await import(pathToFileURL(path.join(dir,geometry)).href);
const survey=read(base+'/r4/legacy-survey.json'),domains=read(base+'/r4/legacy-side-survey.json').registeredDomains,links=[];
const xyz=p=>[p.east,p.north,p.height],enh=v=>[v.x,-v.z,v.y],wpt=(t,p)=>t.rotation.map((r,i)=>r.reduce((s,x,j)=>s+x*p[j],t.translation[i]));
const near=(a,b)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-7);
const vec=p=>new Vector3(p[0],p[2],-p[1]);
for(const l of C.r30DepthLinks){
 const s=survey.links.find(x=>x.id===l.id),basePath=base+'/r4/ramps/'+l.id,assembly=read(basePath+'/assembly.json');near(xyz(l.start),xyz(s.start));near(xyz(l.end),xyz(s.end));assert.equal(l.length,s.length);assert.equal(l.landingRun,2);assert.equal(l.width,3.4);assert.equal(l.clearance,3.5);
 const t=assembly.localToWorld,along=[(l.end.east-l.start.east)/l.length,(l.end.north-l.start.north)/l.length],localLateral=[-along[1],along[0]];
 near(wpt(t,[1,0,0]),xyz(C.r30LinkPoint(l,0,-1)));near(wpt(t,[0,l.length,l.end.height-l.start.height]),xyz(l.end));
 const slope=(l.end.height-l.start.height)/(l.length-4),segments=assembly.planes.map((p,i)=>{const a=p.along[0],b=p.along[1],g=(p.endHeight-p.startHeight)/(b-a),n=[-g*along[0],-g*along[1],1],m=Math.hypot(...n),poly=p.topPolygon.map(v=>wpt(t,v));
  const support=read(basePath+'/'+assembly.chunks[i].support),mesh=fs.readFileSync('public'+assembly.chunks[i].uri);assert.equal(sha(mesh),assembly.chunks[i].sha256);assert.equal(sha(fs.readFileSync(basePath+'/'+assembly.chunks[i].support)),reg.ramps.find(x=>x.source.path.endsWith(l.id+'/assembly.json')).support[i].sha256);
  return {along:[a,b],slope:g,worldFloorPolygon:poly,upNormalENH:n.map(x=>x/m),topPlane:{point:poly[0],normal:n.map(x=>x/m)},localFloorPolygon:p.topPolygon,visual:assembly.chunks[i],supportPath:basePath+'/'+assembly.chunks[i].support,analyticWallFaces:support.analyticWalls.map(w=>({region:w.region,worldFaces:w.faces.map(f=>f.map(v=>wpt(t,v)))})),localOtherBlockers:support.blockers};
 });
 // Exact legacy render geometry, not inferred from the R4 candidate prism.
 const parent=new Group(),live=G.mountR30DepthCorridor(parent,l,()=>true);assert.equal(live.kind,'ready');parent.updateMatrixWorld(true);
 const meshes=[],triangles=[];
 live.group.traverse(o=>{if(!o.isMesh)return;meshes.push(o);const p=o.geometry.getAttribute('position'),idx=o.geometry.getIndex(),size=idx?idx.count:p.count,count=o.isInstancedMesh?o.count:1;
  const rows=[];for(let j=0;j<count;j++){const m=new Matrix4();if(o.isInstancedMesh)o.getMatrixAt(j,m);m.premultiply(o.matrixWorld);for(let k=0;k<size;k+=3){const vs=[0,1,2].map(d=>enh(new Vector3().fromBufferAttribute(p,idx?idx.getX(k+d):k+d).applyMatrix4(m)));rows.push(vs)}}
  triangles.push({name:o.name,instances:count,trianglesWorldENH:rows})});
 const floor=meshes.filter(o=>o.name==='depth-link-floor'),solid=meshes.filter(o=>o.name!=='depth-link-inlaid-wayfinding');assert.equal(floor.length,1);
 const ray=new Raycaster(),samples=[];let maxFloorError=0,minClearance=Infinity,misses=0;
 for(const row of s.samples)for(const lat of [-1,0,1]){
  const p=C.r30LinkPoint(l,row.along,lat),hit=C.r30LinkPassage(l,p.east,p.north,.27,1.8);assert.ok(hit);assert.ok(Math.abs(hit.floor-row.floor)<1e-8);
  // Exact analytical end feet retained. Geometry rays 1mm inside end
  // boundaries avoid the Float32 triangle's boundary convention.
  const ra=Math.max(.001,Math.min(l.length-.001,row.along)),q=C.r30LinkPoint(l,ra,lat);
  ray.set(vec([q.east,q.north,q.height+.12]),new Vector3(0,-1,0));ray.far=1;const f=ray.intersectObjects(floor,false)[0];
  ray.set(vec([q.east,q.north,q.height+.03]),new Vector3(0,1,0));ray.far=5;const h=ray.intersectObjects(solid,false)[0];
  if(!f||!h)misses++;
  else{maxFloorError=Math.max(maxFloorError,Math.abs(f.point.y-q.height));minClearance=Math.min(minClearance,h.distance+.03)}
  samples.push({along:row.along,lateralOriginal:lat,world:xyz(p),floor:hit.floor,authoritativeClearance:hit.clearance,rayAlong:ra,meshFloor:f?.point.y??null,meshHeadroom:h?h.distance+.03:null});
 }
 assert.equal(misses,0);assert.ok(maxFloorError<.001);assert.ok(minClearance>=3.15);
 const point=(t,lat)=>({east:l.start.east+along[0]*t+localLateral[0]*lat,north:l.start.north+along[1]*t+localLateral[1]*lat});
 const checks=[['before-start',-.05,0,.27,1.8,false],['after-end',l.length+.05,0,.27,1.8,false],['outside-edge',l.length/2,1.71,.27,1.8,false],['capsule-over-edge',l.length/2,1.5,.27,1.8,false],['too-tall',l.length/2,0,.27,3.25,false],['rib-edge',4,1.4,.27,1.8,false],['lantern-tall',4,1.30,.27,2.6,false],['ordinary-at-lantern',4,1,.27,1.8,true],['flat-start',0,0,.27,1.8,true],['flat-end',l.length,0,.27,1.8,true]];
 const negatives=checks.map(([id,a,b,r,h,expected])=>{const p=point(a,b),actual=!!C.r30LinkPassage(l,p.east,p.north,r,h);assert.equal(actual,expected,id);return {id,world:p,radius:r,height:h,expected,actual}});
 const domainId='underground/link/'+l.id,domain=domains.find(d=>d.id===domainId);assert.ok(domain);live.dispose();
 links.push({id:l.id,domainId,existingDomain:domain,parameters:l,signedGrade:slope,sourceAuthority:'r30LinkPassage only; geometry is not transfer permission',sourceLateralToR4LocalE:-1,originalLateralBasisEN:localLateral,alongBasisEN:along,r4LocalToWorld:t,sourceRibProfile:C.r30RibProfile,sourceGuideLantern:C.r30GuideLantern,ribs:C.r30LinkRibs(l),lanterns:C.r30LinkLanternStations(l),segments,originalWorldMesh:triangles,legacyContractSamples:samples,negativeCases:negatives,proof:{floorRays:samples.length,headroomRays:samples.length,misses,maxFloorError,minMeshClearance:minClearance,conservativeAuthorityClearance:l.clearance-C.r30RibProfile.beamDepth},mountAllowed:false,admission:'old router and mouth ready; closed otherwise; unregister on unload; no new permissions'});
 console.log('RAMP',l.id,l.length,l.end.height-l.start.height,samples.length,maxFloorError,minClearance);
}
const packet={candidateOnly:true,mountAllowed:false,referenceAB:ref,sourceHashes:[...sources.values()],links,notice:'Original R30 geometry/authority and R4 alternatives are separate. R4 local +E is original negative lateral; do not assume asymmetric lantern art equals original. AB should use original contract and exact source triangle evidence. End of second link is -187.6, not -190. No registration or permission changes.'};
fs.writeFileSync(out+'/ramp-provider-handoff.json',JSON.stringify(packet,null,2)+'\n');
