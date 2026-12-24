// Deterministic extraction of selected original D09 berth meshes; no new
// geometry, no authority or open-by-default ship. Only expedition near group.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeGlb} from '../import-source/sky-space-core/extract-original-sky-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const read=p=>readFileSync(resolve(root,p)),sha=b=>createHash('sha256').update(b).digest('hex');
const ship=process.argv.find(x=>x.startsWith('--ship='))?.slice(7)??'expedition';
assert(['expedition','interceptor','escort','transport-engineering'].includes(ship));
const pins={
 registry:['assets-source/world-v4/review-d6-pre/registry-candidate.json','e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16'],
 contract:['assets-source/world-v4/review-d6-pre/d-firstpiece-entry-contract.json','cf26ba4b73557e9c4c60516a28c76cecf8b60334ac942ba64d00195f414c7fa6'],
 streaming:['assets-source/world-v4/review-d6-pre/room-streaming-candidate.json','add47db402a04535398e1c323a8bfa67d7d63b669351490eafb515a8de42a6a7'],
 variant:['assets-source/world-v4/space/d09-hatch-mount/variant.json','f0abd341f167f63a1eb7178c1bb7d955352101015d3bf40fc0ebc1d3239aa8ed'],
};
if(ship!=='expedition')pins.routes=['assets-source/world-v4/space/weiyang-expedition-r3/index.json','cf717034597d55dfd52fcbf8dbcb0641c73cedefc964bc3f0d70fac6444551ad'];
const data={},sourcePins={};for(const[k,[path,sha256]]of Object.entries(pins)){const b=read(path);assert.equal(sha(b),sha256);data[k]=JSON.parse(b);sourcePins[k]={path,bytes:b.length,sha256};}
const {registry,contract,streaming,variant}=data;
assert([registry,contract,streaming,variant].every(x=>x.candidateOnly&&!x.mountAllowed));
const first=contract.station.expeditionHatch;assert.equal(first.enabled,false);assert.equal(first.authority,null);assert.equal(first.leafPlacementId,'port-expedition-cabin-17');
let h=first;
if(ship!=='expedition'){
 const routes=data.routes.routes,convert=p=>[256-p[1],344+p[0],p[2]];
 assert.deepEqual(routes.find(r=>r.id==='port-expedition').pointsENH.map(convert),first.routeENH);
 const route=routes.find(r=>r.id==='port-'+ship),leafPlacementId='port-'+ship+'-cabin-17',base=registry.placements[leafPlacementId].compiledTransform;
 assert(contract.station.blockedNeighborGroups.includes('exterior-'+ship)&&route.pointsENH.length===first.routeENH.length);
 assert.equal(variant.shipIds.includes(ship),true);
 const routeENH=route.pointsENH.map(convert);
 h={enabled:false,authority:null,leafPlacementId,routeENH,approachAssemblyENH:routeENH[2],insideAssemblyENH:routeENH[3],
   closedAssemblyPose:{position:[base.position[0],base.position[1]-.06,base.position[2]],rotation:[0,0,0,1],scale:[1,1,1]}};
}
const groups=['exterior-','corridor-','habitat-','cockpit-'].map(g=>g+ship),resources=new Map(),geometry=new Map(),placements=[];
const folder='assets-source/world-v4/space/d09-native-'+ship+'/';
function write(path,bytes){if(process.argv.includes('--check'))assert.deepEqual(read(path),bytes,'generated source differs '+path);else{mkdirSync(dirname(resolve(root,path)),{recursive:true});writeFileSync(resolve(root,path),bytes);}}
function resource(uri){
 const x=registry.resourceIndex[uri];assert(x&&x.uri===uri&&x.path==='public'+uri);const b=read(x.path);assert.equal(b.length,x.bytes);assert.equal(sha(b),x.sha256);
 const row={uri,bytes:x.bytes,sha256:x.sha256};resources.set(uri,row);
 for(const dep of x.externalDependencies??[])resource(typeof dep==='string'?dep:dep.uri);
 return row;
}
function meshSource(pin,placement){
 const key=placement.instanceId;
 const b=read('public'+pin.uri);assert.equal(sha(b),pin.sha256);const {j,bin}=decodeGlb(b);
 assert.equal(j.buffers.length,1);assert(!j.buffers[0].uri);
 const vertices=[],triangles=[];
 function acc(i,type,components){
  const a=j.accessors[i],v=j.bufferViews[a.bufferView],w={5121:1,5123:2,5125:4,5126:4}[a.componentType];assert(a.type===type&&w&&components.includes(a.componentType)&&!a.normalized&&!a.sparse&&!v.byteStride&&v.buffer===0&&!v.extensions);
  const offset=(v.byteOffset??0)+(a.byteOffset??0),count=a.count,n=type==='VEC3'?3:1;assert(offset>=0&&offset+count*n*w<=bin.length&&(a.byteOffset??0)+count*n*w<=v.byteLength);
  const get=k=>{const p=offset+k*w;return a.componentType===5126?bin.readFloatLE(p):a.componentType===5125?bin.readUInt32LE(p):a.componentType===5123?bin.readUInt16LE(p):bin.readUInt8(p);};
  return {count,get};
 }
 const seen=new Set();
 function visit(i,parent){
  assert(!seen.has(i));seen.add(i);const n=j.nodes[i];assert(!['matrix','rotation','scale','skin','extensions','weights'].some(k=>n[k]!==undefined));
  const t=parent.map((v,k)=>v+(n.translation?.[k]??0));
  if(n.mesh!==undefined)for(const p of j.meshes[n.mesh].primitives){
   assert((p.mode??4)===4&&!p.targets&&!p.extensions);
   const pos=acc(p.attributes.POSITION,'VEC3',[5126]),idx=p.indices===undefined?{count:pos.count,get:k=>k}:acc(p.indices,'SCALAR',[5121,5123,5125]);
   const offset=vertices.length;assert.equal(idx.count%3,0);
   for(let k=0;k<pos.count;k++){const v=[pos.get(3*k)+t[0],-(pos.get(3*k+2)+t[2]),pos.get(3*k+1)+t[1]];assert(v.every(Number.isFinite));vertices.push(v);}
   for(let k=0;k<idx.count;k+=3){const v=[idx.get(k),idx.get(k+1),idx.get(k+2)];assert(v.every(x=>x<pos.count));triangles.push(v.map(x=>x+offset));}
  }
  for(const c of n.children??[])visit(c,t);
 }
 for(const i of j.scenes[j.scene??0].nodes)visit(i,[0,0,0]);
 assert(triangles.length>0);
 // Conservative broadphase extraction: never modify a triangle. Only omit
 // triangles whose full world AABB cannot intersect a permitted capsule
 // anywhere in the surveyed route tube (1m margin, > .45 + .28 radius).
 const transform=placement.transform,q=transform.rotation,p=transform.position;
 assert(Math.abs(q[0])<1e-8&&Math.abs(q[1])<1e-8&&transform.scale.every(x=>x===1));
 const a=2*Math.atan2(q[2],q[3]),c=Math.cos(a),s=Math.sin(a);
 const world=vertices.map(v=>[p[0]+c*v[0]-s*v[1],p[1]+s*v[0]+c*v[1],p[2]+v[2]]);
 const windows=h.routeENH.slice(1).map((v,i)=>{const u=h.routeENH[i];return [[Math.min(u[0],v[0])-1,Math.min(u[1],v[1])-1,-6.35],[Math.max(u[0],v[0])+1,Math.max(u[1],v[1])+1,-3.65]];});
 const kept=triangles.filter(t=>{const vs=t.map(i=>world[i]),lo=[0,1,2].map(k=>Math.min(...vs.map(v=>v[k]))),hi=[0,1,2].map(k=>Math.max(...vs.map(v=>v[k])));return windows.some(([l,r])=>lo.every((v,i)=>v<=r[i]&&hi[i]>=l[i]));});
 const used=new Map(),outVertices=[],outTriangles=kept.map(t=>t.map(i=>{if(!used.has(i)){used.set(i,outVertices.length);outVertices.push(world[i]);}return used.get(i);}));
 const raw=Buffer.from(JSON.stringify({schema:1,source:pin,placement,sourceTriangles:triangles.length,vertices:outVertices,triangles:outTriangles})+'\n'),path=folder+key+'.mesh.json';
 write(path,raw);const out={path,bytes:raw.length,sha256:sha(raw),vertices:outVertices.length,triangles:outTriangles.length,sourceTriangles:triangles.length,sourceSha256:pin.sha256};geometry.set(key,out);return out;
}
for(const group of groups){
 const g=streaming.groups[group];assert(!g.mountAllowed&&!g.support.ready);
 for(const id of g.instances){
  const p=registry.placements[id],def=registry.assetDefinitions[p.assetId],near=g.nearVisual.find(x=>x.placementId===id);assert.deepEqual(p.compiledTransform,near.transform);
  const visual=resource(near.uri),dynamic=id===h.leafPlacementId;
  if(dynamic)assert.equal(visual.sha256,variant.sourceLeaf.sha256);
  placements.push({group,instanceId:id,assetId:p.assetId,transform:dynamic?h.closedAssemblyPose:p.compiledTransform,visual,mesh:dynamic?null:meshSource(visual,{instanceId:id,transform:p.compiledTransform}),support:!dynamic&&def.collision.supportRequired===true,dynamic});
 }
}
const mount=variant.mountAsset,b=read('public'+mount.uri);assert.equal(sha(b),mount.sha256);
const mp={uri:mount.uri,bytes:b.length,sha256:sha(b)};resources.set(mp.uri,mp);
const anchor=registry.placements[h.leafPlacementId].compiledTransform;
placements.push({group:'exterior-'+ship,instanceId:'d09-'+ship+'-mount',assetId:mount.assetId,transform:anchor,visual:mp,mesh:null,support:false,dynamic:false});
assert.equal(placements.length,22);
const manifest={schema:1,candidateOnly:true,mountAllowed:false,authority:null,sourcePins,groups,placements,resources:[...resources.values()].sort((a,b)=>a.uri.localeCompare(b.uri)),meshes:[...geometry.values()].sort((a,b)=>a.path.localeCompare(b.path)),routeENH:h.routeENH,approachENH:h.approachAssemblyENH,insideENH:h.insideAssemblyENH,capsuleTube:{centerRadius:.45,extractionMargin:1,minH:-6.35,maxH:-3.65},scope:ship==='expedition'?'single expedition near group only; other ship groups blocked; no seat, flight or release grant':'single '+ship+' near group exact source only, original neighbor group remains blocked; no seat, flight or release grant'};
const raw=Buffer.from(JSON.stringify(manifest,null,2)+'\n');write(folder+'manifest.json',raw);
console.log(JSON.stringify({placements:placements.length,resources:resources.size,meshes:geometry.size,triangles:[...geometry.values()].reduce((s,x)=>s+x.triangles,0),manifest:{bytes:raw.length,sha256:sha(raw)}}));
