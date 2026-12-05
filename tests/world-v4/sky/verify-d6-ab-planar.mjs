/* D6 source-backed planar/sky terrain/guard fixture conversion.
 * Calls pinned AB SupportIndex; no loader, runtime adapter or game authority. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),base='assets-source/world-v4/review-d6-pre/';
const AB='75a6f8c7e97d08de967cb73af24d3c52c13a39df';
const hash=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const r=read(base+'registry-candidate.json');
assert(r.candidateOnly&&!r.mountAllowed);
const cache=path.join(root,'.evidence/d6-pre-ab-contract',AB);
for(const f of ['src/client/engine/physics/support.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const b=execFileSync('git',['show',AB+':'+f]);const p=path.join(cache,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);
}
const {SupportIndex,createWorldTriangleSurfaceProvider}=await import(pathToFileURL(path.join(cache,'src/client/engine/physics/support.ts')).href);
const byId=new Map(r.registryPayload.chunks.flatMap(c=>c.instances.map(i=>[i.instanceId,i])));
const sub=(a,b)=>a.map((v,j)=>v-b[j]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function place(v,t){
 const p=v.map((v,j)=>v*t.scale[j]),q=t.rotation.slice(0,3),w=t.rotation[3],c=cross(q,p),cc=cross(q,c);
 return p.map((v,j)=>v+2*w*c[j]+2*cc[j]+t.position[j]);
}
// Convex-only exact fan. Never fill concavities or holes. Source polygons are
// individual authored slabs/treads, NOT a polygon around a multiroom envelope.
function fan(poly){
 assert(poly.length>=3&&poly.every(v=>v.length===3&&v.every(Number.isFinite)));
 assert(poly.every(v=>Math.abs(v[2]-poly[0][2])<1e-7));
 const turns=new Set();
 for(let i=0;i<poly.length;i++){
  const z=cross(sub(poly[(i+1)%poly.length],poly[i]),sub(poly[(i+2)%poly.length],poly[(i+1)%poly.length]))[2];
  if(Math.abs(z)>1e-8)turns.add(Math.sign(z));
 }
 assert.equal(turns.size,1,'nonconvex/degenerate source polygon must use reviewed triangulation');
 return Array.from({length:poly.length-2},(_,j)=>[poly[0],poly[j+1],poly[j+2]]).filter(t=>Math.abs(cross(sub(t[1],t[0]),sub(t[2],t[0]))[2])>1e-9);
}
const explicitKinds=new Set(['actual-bridge-deck','pad','actual R4 rock shell and deck with revised south guard, independent closed gate leaves','exact-structural-support','physical-bridge','planar-polygon-support','planar-support-with-perimeter-guards','independent stair and deck support','stepped-terrace','independent planar dock','planar support','actual room shell and furniture','actual bridge support','enclosed pressure vestibule and exterior apron','local-enclosed-corridor','local-enclosed-elbow','local-enclosed-vestibule','explicit-structure','independent-stepped-bridge']);
const index=new SupportIndex(),assetStats={},skipped=[];
let placements=0,groups=0,triangles=0,samples=0,wrongDomains=0,releases=0,guardBoxes=0,guardQueries=0,guardWrongDomains=0,maxError=0;
for(const [id,p] of Object.entries(r.placements)){
 const s=r.sidecarIndex[p.assetId],kind=s.kind,i=byId.get(id),t=i.transform,domain=i.domainId;
 if(kind!=='exact-independent-support-triangles'&&!explicitKinds.has(kind))continue;
 // Dynamic interlocks are deliberately excluded even if they happen to have floor polygons.
 if(r.assetDefinitions[p.assetId].kind==='dynamic-interactive'){skipped.push({id,reason:'dynamic state not approved'});continue;}
 const bytes=fs.readFileSync(s.source.path);assert.equal(hash(bytes),s.source.sha256);
 const d=JSON.parse(bytes);
 let localGroups=[],field=null;
 if(kind==='exact-independent-support-triangles'){localGroups=[d.trianglesENH];field='trianglesENH';}
 else if(kind==='independent-stepped-bridge'){
  field='surfaces';
  localGroups=d.surfaces.map(({e,n,h})=>fan([[e[0],n[0],h],[e[1],n[0],h],[e[1],n[1],h],[e[0],n[1],h]]));
 }else{
  let polys=[];
  for(const k of ['polygon','polygonENH','supportPolygon','floorPolygonENH','supportPolygons','polygonsENH','floorPolygons']){
   if(!Array.isArray(d[k]))continue;
   assert.equal(field,null,'ambiguous polygon source '+id);field=k;
   if(k==='supportPolygons')polys=d[k].map(x=>x.polygonENH??x.polygon);
   else if(k==='polygonsENH'||k==='floorPolygons')polys=d[k];
   else polys=[d[k]];
  }
  localGroups=polys.map(fan);
 }
 if(!localGroups.length){skipped.push({id,reason:'no explicit floor source'});continue;}
 const stat=assetStats[p.assetId]??={kind,field,sourceSha256:s.source.sha256,placements:0,groups:0,triangles:0,guardBoxes:0};
 assert.equal(stat.field,field);
 placements++;stat.placements++;
 for(let g=0;g<localGroups.length;g++){
  const world=localGroups[g].map(tri=>tri.map(v=>place(v,t)));
  const sid=id+':floor:'+g;
  const provider=createWorldTriangleSurfaceProvider({id:sid,domainId:domain,meshes:[{name:'authored-floor',trianglesWorldENH:world}],surfaceMeshNames:['authored-floor']});
  const release=index.registerSurface(provider);groups++;stat.groups++;triangles+=world.length;stat.triangles+=world.length;
  let q;
  for(const tri of world){
   const normal=cross(sub(tri[1],tri[0]),sub(tri[2],tri[0]));
   assert(Math.abs(normal[2])>1e-9,'degenerate or vertical authored S '+sid);
   const mid=[0,1,2].map(j=>(tri[0][j]+tri[1][j]+tri[2][j])/3);
   q={east:mid[0],north:mid[1],heightH:mid[2]+.001,maxDrop:.002,domainId:domain};
   const h=index.query(q);assert(h,'missing '+sid+' '+JSON.stringify(mid));
   const error=Math.abs(h.topH-mid[2]);maxError=Math.max(maxError,error);assert(error<1e-6,sid);
   assert(h.normal[2]>.99999,'nonhorizontal floor '+sid);samples++;
  }
  assert(q);assert.equal(index.query({...q,domainId:'not-'+domain}),null);wrongDomains++;
  release();release();assert.equal(index.query(q),null);releases++;
 }
 // Only explicitly declared perimeter guards. No furniture/roof or implicit
 // mesh converted into boxes. Each source yaw and placement applied once.
 // Existing SupportIndex polygon is the actual rotated rectangle footprint.
 const guards=d.guardBoxes??d.guards??[];
 for(let j=0;j<guards.length;j++){
  const b=guards[j],c=b.centerENH,size=b.sizeENH,yaw=b.yawRadians??b.yaw??0;
  assert(c?.length===3&&size?.length===3&&size.every(x=>x>0)&&Number.isFinite(yaw),id+' guard '+j);
  const a=Math.cos(yaw),n=Math.sin(yaw);
  const points=[];
  for(const z of [-1,1])for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   const e=x*size[0]/2,no=y*size[1]/2;
   points.push(place([c[0]+a*e-n*no,c[1]+n*e+a*no,c[2]+z*size[2]/2],t));
  }
  // Exact footprint possible only with vertical sides after transform.
  assert(points.slice(0,4).every((p,k)=>Math.hypot(p[0]-points[k+4][0],p[1]-points[k+4][1])<1e-7),id+' tilted blocker needs public mesh');
  const poly=points.slice(0,4).map(v=>v.slice(0,2)),mid=place(c,t),hs=points.map(p=>p[2]),bottomH=Math.min(...hs),topH=Math.max(...hs);
  const cid=id+':guard:'+j;
  index.insert({id:cid,canonicalId:cid,domainId:domain,instanceId:id,walkable:false,bottomH,topH,polygon:poly,footprint:{west:Math.min(...poly.map(p=>p[0])),east:Math.max(...poly.map(p=>p[0])),south:Math.min(...poly.map(p=>p[1])),north:Math.max(...poly.map(p=>p[1]))}});
  const q={east:mid[0],north:mid[1],standH:bottomH-.02,radius:.001,bodyHeight:1.8,domainId:domain};
  assert(index.bodyBlocked(q),cid);guardQueries++;
  assert(!index.bodyBlocked({...q,domainId:'not-'+domain}),cid+' wrong-domain blocker');guardWrongDomains++;
  assert.equal(index.query({east:mid[0],north:mid[1],heightH:topH+.01,maxDrop:.02,domainId:domain}),null,cid+' guard must not be support');
  assert(index.remove(cid));guardBoxes++;stat.guardBoxes++;
 }
}
assert.equal(index.size,0);
assert.equal(Object.values(assetStats).filter(s=>s.kind==='exact-independent-support-triangles').length,97);
const summary={candidateOnly:true,mountAllowed:false,referenceAB:AB,referenceRegistrySha256:hash(fs.readFileSync(base+'registry-candidate.json')),assets:Object.keys(assetStats).length,placements,groups,triangles,samples,wrongDomains,releases,guardBoxes,guardQueries,guardWrongDomains,maxError,skipped,byKind:{}};
for(const a of Object.values(assetStats)){const s=summary.byKind[a.kind]??={assets:0,placements:0,groups:0,triangles:0,guardBoxes:0};s.assets++;for(const k of ['placements','groups','triangles','guardBoxes'])s[k]+=a[k];}
summary.scope='exact authored static floor sources and explicit perimeter guards only; isolated actual AB queries; no full-room capsule clearance, furniture/mesh/BSP/door or movement authority, no mounting';
console.log('D6_PLANAR_RECEIPT '+JSON.stringify(summary));
