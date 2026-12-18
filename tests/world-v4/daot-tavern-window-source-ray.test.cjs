// Static geometric evidence, not a real-render or colour acceptance test.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const {Vector3,Quaternion,Matrix4,Ray,PerspectiveCamera}=require('three');
test('fixed tavern golden camera rays hit two different pinned original window materials', () => {
const b=readFileSync('assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb');
assert.equal(createHash('sha256').update(b).digest('hex'), '43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b');
const len=b.readUInt32LE(12), g=JSON.parse(b.subarray(20,20+len)),bin=b.subarray(28+len);
const readers={5120:'readInt8',5121:'readUInt8',5122:'readInt16LE',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'};
const sizes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}, counts={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function read(idx){
 const a=g.accessors[idx],v=g.bufferViews[a.bufferView],s=sizes[a.componentType],n=counts[a.type],stride=v.byteStride||n*s,off=(a.byteOffset||0)+(v.byteOffset||0);
 return {count:a.count,get:(i,k=0)=>bin[readers[a.componentType]](off+i*stride+k*s),n};
}
const cam=new PerspectiveCamera(58,1280/720,.1,2400);cam.position.set(159,18,-246);cam.lookAt(159,20,-230);cam.updateMatrixWorld(true);
const eyes=new Map([[372,77],[987,92]]), rays=[...eyes].map(([x,y])=>new Ray(cam.position.clone(),new Vector3(2*(x+.5)/1280-1,1-2*(y+.5)/720,.5).unproject(cam).sub(cam.position).normalize()));
const results=rays.map(()=>[]);
const point=new Vector3(),aa=new Vector3(),bb=new Vector3(),cc=new Vector3();
function transformMesh(n,m,tag){
 if(n.mesh===undefined)return;
 for(const prim of g.meshes[n.mesh].primitives){
  if(prim.mode!==undefined&&prim.mode!==4)continue;
  const mat=g.materials[prim.material], pos=read(prim.attributes.POSITION),idx=prim.indices===undefined?null:read(prim.indices);
  const p=(v,j)=>{const i=idx?idx.get(j):j;return v.set(pos.get(i),pos.get(i,1),pos.get(i,2)).applyMatrix4(m)};
  let hits=rays.map(()=>Infinity);
  for(let i=0;i<(idx?.count??pos.count);i+=3){p(aa,i);p(bb,i+1);p(cc,i+2);for(let j=0;j<rays.length;j++){
   const ray=rays[j],hit=ray.intersectTriangle(aa,bb,cc,!(mat?.doubleSided),point);if(hit)hits[j]=Math.min(hits[j],ray.origin.distanceTo(hit));
  }}
  for(let i=0;i<hits.length;i++)if(Number.isFinite(hits[i]))results[i].push({dist:hits[i],name:n.name??null,tag,slot:prim.material,factor:mat?.emissiveFactor,unlit:!!mat?.extensions?.KHR_materials_unlit});
 }
}
function walk(i,parent,path){
 const n=g.nodes[i],next=path+'/'+(n.name??i),mat=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...(n.translation||[0,0,0])),new Quaternion(...(n.rotation||[0,0,0,1])),new Vector3(...(n.scale||[1,1,1])));
 const m=new Matrix4().multiplyMatrices(parent,mat), a=n.extensions?.EXT_mesh_gpu_instancing?.attributes;
 if(a){const tr=read(a.TRANSLATION),rot=read(a.ROTATION),sc=read(a.SCALE);for(let k=0;k<tr.count;k++){
  const val=(x)=>Array.from({length:x.n},(_,i)=>x.get(k,i));
  const q=new Matrix4().compose(new Vector3(...val(tr)),new Quaternion(...val(rot)),new Vector3(...val(sc)));
  transformMesh(n,new Matrix4().multiplyMatrices(m,q),next+'@'+k);
 }}else transformMesh(n,m,next);
 for(const c of n.children||[]){if(n.name==='b-legacy-capture'&&g.nodes[c].name!=='tavern')continue;walk(c,m,next);}
}
for(const i of g.scenes[g.scene??0].nodes)walk(i,new Matrix4().makeTranslation(159,16,-230),'');
const [left,right]=results.map(r=>r.sort((a,b)=>a.dist-b.dist));
assert.equal(left[0].name,'酒馆 · amberGlass');assert.equal(left[0].slot,8);assert.equal(left[0].unlit,false);
assert(Math.abs(left[0].dist-11.876561814)<1e-5);
assert.equal(left[1].name,'酒馆 · wood');
assert(left[1].dist-left[0].dist>.075&&left[1].dist-left[0].dist<.085);
assert.equal(right[0].name,'可开启窗扇');assert.equal(right[0].slot,57);assert.equal(right[0].unlit,true);
assert(right[0].tag.endsWith('@17'));assert(Math.abs(right[0].dist-12.300323235)<1e-5);
});
