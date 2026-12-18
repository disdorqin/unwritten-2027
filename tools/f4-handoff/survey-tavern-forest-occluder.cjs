/** Exact world-ray attribution of the visible woodland occluder. */
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {Vector3,Quaternion,Matrix4,Ray,Box3,PerspectiveCamera}=require('three');
const camera=new PerspectiveCamera(58,1280/720,.1,2400);
camera.position.set(159,18,-246);camera.lookAt(159,20,-230);camera.updateMatrixWorld(true);
const coords=[[372,77],[987,92],[620,320]];
const rays=coords.map(([x,y])=>new Ray(camera.position.clone(),new Vector3(2*(x+.5)/1280-1,1-2*(y+.5)/720,.5).unproject(camera).sub(camera.position).normalize()));
const readers={5120:'readInt8',5121:'readUInt8',5122:'readInt16LE',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'};
const sizes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},counts={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const tmp=new Vector3(),local=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3();
function inspect(file){
 const bytes=readFileSync(file),size=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+size)),bin=bytes.subarray(28+size);
 function read(i){
  const a=g.accessors[i],v=g.bufferViews[a.bufferView],s=sizes[a.componentType],n=counts[a.type],stride=v.byteStride||s*n,off=(v.byteOffset||0)+(a.byteOffset||0);
  return {count:a.count,min:a.min,max:a.max,get:(index,k=0)=>bin[readers[a.componentType]](off+index*stride+k*s),
   at:index=>Array.from({length:n},(_,k)=>bin[readers[a.componentType]](off+index*stride+k*s))};
 }
 const hits=coords.map(()=>[]);
 function draw(node,world,index){
  if(node.mesh===undefined)return;
  for(const p of g.meshes[node.mesh].primitives){
   if(p.mode!==undefined&&p.mode!==4)continue;
   const pos=read(p.attributes.POSITION),ind=p.indices===undefined?null:read(p.indices),material=g.materials[p.material];
   const box=new Box3(new Vector3(...pos.min),new Vector3(...pos.max)).applyMatrix4(world);
   const candidates=rays.map(r=>r.intersectsBox(box));if(!candidates.some(Boolean))continue;
   const ds=rays.map(()=>Infinity);
   const vertex=(out,i)=>out.set(...pos.at(ind?ind.get(i):i)).applyMatrix4(world);
   for(let j=0;j<(ind?.count??pos.count);j+=3){
    vertex(a,j);vertex(b,j+1);vertex(c,j+2);
    for(let i=0;i<rays.length;i++)if(candidates[i]&&rays[i].intersectTriangle(a,b,c,!material?.doubleSided,tmp)){
     const d=tmp.distanceTo(rays[i].origin);if(d>=.09)ds[i]=Math.min(ds[i],d);
    }
   }
   local.setFromMatrixPosition(world);
   for(let i=0;i<rays.length;i++)if(ds[i]<12)hits[i].push({node:node.name,index,metres:ds[i],anchor:local.toArray()});
  }
 }
 function visit(i,parent){
  const n=g.nodes[i],local=n.matrix?new Matrix4().fromArray(n.matrix):
   new Matrix4().compose(new Vector3(...(n.translation||[0,0,0])),new Quaternion(...(n.rotation||[0,0,0,1])),new Vector3(...(n.scale||[1,1,1])));
  const m=new Matrix4().multiplyMatrices(parent,local),attrs=n.extensions?.EXT_mesh_gpu_instancing?.attributes;
  if(attrs){
   const t=read(attrs.TRANSLATION),r=read(attrs.ROTATION),s=read(attrs.SCALE);
   for(let j=0;j<t.count;j++){
    const inst=new Matrix4().compose(new Vector3(...t.at(j)),new Quaternion(...r.at(j)),new Vector3(...s.at(j)));
    draw(n,new Matrix4().multiplyMatrices(m,inst),j);
   }
  }else draw(n,m,-1);
  for(const child of n.children||[])visit(child,m);
 }
 for(const i of g.scenes[g.scene??0].nodes)visit(i,new Matrix4());
 return {file,sha:createHash('sha256').update(bytes).digest('hex'),hits:hits.map(h=>h.sort((a,b)=>a.metres-b.metres))};
}
const root='public/models/world-v4/legacy/original-town-birth-forest-cells/';
console.log(JSON.stringify({coords,rows:['wide','detail'].map(t=>inspect(root+'west-1-2-'+t+'.glb'))},null,2));
