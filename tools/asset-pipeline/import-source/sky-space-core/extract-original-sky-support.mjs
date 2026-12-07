/** Candidate-only source extraction. No registry, permission or runtime changes.
 * Exactly the authored turf and closed gate mesh, not a coarse floor or all
 * horizontal visual faces. Other original obstacles and upper routes remain HOLD.
 */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {Matrix4,Vector3,Quaternion} from 'three';
import {decodeGlb,outputPath,sha} from './extract-original-sky-core.mjs';
export const reviewPath='assets-source/world-v4/sky/d-p01-closed-runtime-v1/original-core-surface-review.json';
export const sidecarPath='assets-source/world-v4/sky/d-p01-closed-runtime-v1/original-core-surface-review.collision.json';
export const assetId='uw.sky.original-core-r1.partial-source-review';
const expectedSha='437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b';
export function extractSupport(bytes){
 assert.equal(sha(bytes),expectedSha);
 const {j,bin}=decodeGlb(bytes);
 function readAccessor(i,type){
  const a=j.accessors[i],b=j.bufferViews[a.bufferView];
  assert.equal(a.type,type);assert.equal(a.sparse,undefined);assert.equal(b.buffer,0);
  const k=type==='VEC3'?3:1;
  const sz={5121:1,5123:2,5125:4,5126:4}[a.componentType];
  assert.ok(sz);if(k===3)assert.equal(a.componentType,5126);
  const stride=b.byteStride??k*sz,offset=(b.byteOffset??0)+(a.byteOffset??0);
  assert.ok((a.count-1)*stride+k*sz+(a.byteOffset??0)<=b.byteLength);
  const method={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType];
  return Array.from({length:a.count},(_,v)=>Array.from({length:k},(_,d)=>bin[method](offset+v*stride+d*sz)));
 }
 const targets=new Map([['annular-spring-turf','surface'],['solid-door-surface','obstacle']]),picked=[];
 function visit(i,parent,path){
  const n=j.nodes[i],local=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...(n.translation??[0,0,0])),new Quaternion(...(n.rotation??[0,0,0,1])),new Vector3(...(n.scale??[1,1,1])));
  const world=parent.clone().multiply(local),next=[...path,n.name??String(i)];
  if(targets.has(n.name)){
   assert.equal(n.extensions?.EXT_mesh_gpu_instancing,undefined);
   assert.equal(j.meshes[n.mesh].primitives.length,1);
   const p=j.meshes[n.mesh].primitives[0];assert.equal(p.mode??4,4);
   const vertices=readAccessor(p.attributes.POSITION,'VEC3').map(a=>{const v=new Vector3(...a).applyMatrix4(world);return [v.x,-v.z,v.y];});
   const indices=p.indices===undefined?vertices.map((_,x)=>x):readAccessor(p.indices,'SCALAR').flat();
   assert.equal(indices.length%3,0);assert.ok(indices.every(x=>Number.isInteger(x)&&x>=0&&x<vertices.length));
   const triangles=Array.from({length:indices.length/3},(_,x)=>indices.slice(x*3,x*3+3));
   const bounds={min:[0,1,2].map(d=>Math.min(...vertices.map(v=>v[d]))),max:[0,1,2].map(d=>Math.max(...vertices.map(v=>v[d])))};
   picked.push({kind:targets.get(n.name),sourceNode:i,sourceMesh:n.mesh,path:next,bounds,geometry:{id:n.name,vertices,triangles}});
  }
  for(const c of n.children??[])visit(c,world,next);
 }
 for(const i of j.scenes[j.scene].nodes)visit(i,new Matrix4(),[]);
 assert.equal(picked.length,2);
 const turf=picked.find(x=>x.kind==='surface'),door=picked.find(x=>x.kind==='obstacle');
 assert.equal(turf.geometry.triangles.length,576);assert.equal(door.geometry.triangles.length,12);
 assert.equal(turf.bounds.min[2],750);assert.equal(turf.bounds.max[2],750);
 const sidecar={schemaVersion:2,assetId,source:outputPath,frame:{space:'world',axes:'ENH'},floors:[],colliders:[],surfaces:[turf.geometry],obstacles:[door.geometry]};
 const serialized=JSON.stringify(sidecar)+'\n';
 const review={candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',source:outputPath,sourceSha256:expectedSha,sidecarPath,sidecarSha256:sha(Buffer.from(serialized)),frame:sidecar.frame,selected:picked.map(({geometry,...rest})=>({...rest,vertices:geometry.vertices.length,triangles:geometry.triangles.length})),hold:['original island edge capsule clearance and perimeter rails','original tree court and buildings/district solid volumes','tower polar stairs/deck and observatory support + blockers','actual source/target authority and old legal arrival/return'],scope:'exact partial source geometry only; no complete core support or entry readiness'};
 return {sidecar,serialized,review};
}
if(process.argv[2]==='--verify-support-review'){
 const r=extractSupport(readFileSync(outputPath));
 assert.equal(readFileSync(sidecarPath,'utf8'),r.serialized);
 assert.deepEqual(JSON.parse(readFileSync(reviewPath,'utf8')),r.review);
 console.log('original core partial source review: exact byte replay PASS');
}
if(process.argv[2]==='--write-support-review'){
 const r=extractSupport(readFileSync(outputPath));
 writeFileSync(sidecarPath,r.serialized);
 writeFileSync(reviewPath,JSON.stringify(r.review,null,2)+'\n');
 console.log(JSON.stringify(r.review));
}
