import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Box3, Mesh, Raycaster, Vector3, Matrix4, Quaternion} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createGoalBWeiyangScene} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene.ts';
import {loadWeiyangArtKit} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-art-kit.ts';
const base='assets-source/world-v4/space/';
const read=(p:string)=>JSON.parse(readFileSync(base+p,'utf8'));
const j=read('weiyang-expedition-r3/r4-joint-frames.json');
const file=(u:string)=>readFileSync('public'+u);
// Same texture-only stripping as the existing production Node geometry host.
function geometryGLB(bytes:Buffer){
 assert.equal(bytes.readUInt32LE(0),0x46546c67);
 const len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,20+len));
 const strip=(v:any)=>{if(v&&typeof v==='object')for(const k of Object.keys(v))if(/texture$/i.test(k))delete v[k];else strip(v[k]);};
 for(const m of doc.materials??[])strip(m);
 delete doc.textures;delete doc.images;delete doc.samplers;
 const raw=Buffer.from(JSON.stringify(doc)),padded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);
 raw.copy(padded);const rest=bytes.subarray(20+len),h=Buffer.alloc(20);
 h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+padded.length+rest.length,8);h.writeUInt32LE(padded.length,12);h.writeUInt32LE(0x4e4f534a,16);
 return Uint8Array.from(Buffer.concat([h,padded,rest])).buffer;
}
const gltf=new GLTFLoader();
const loader={loadAsync:async(u:string)=>gltf.parseAsync(geometryGLB(file(u)),'')} as unknown as GLTFLoader;
const kit=await loadWeiyangArtKit(undefined,gltf,async u=>Buffer.from(geometryGLB(Buffer.from(file(u).toString(),'base64'))).toString('base64'));
const old=await createGoalBWeiyangScene({loader,artKit:kit});
try{
 old.group.updateMatrixWorld(true);
 assert.deepEqual(old.ring.center,{east:256,north:256});
 assert.equal(old.ring.outerRadius,40);assert.equal(old.decks.lower.height,-6);
 const wall=old.group.getObjectByName('weiyang-lower-sealed-outer-bulkhead');
 // Some builds batch old static geometry; use the actual full scene ray.
 const hit=new Raycaster(new Vector3(256,-5.05,-294),new Vector3(0,0,-1),0,4).intersectObject(old.group,true).filter(x=>x.object.visible);
 console.log('legacy north-mouth ray',hit.slice(0,5).map(x=>[x.object.name,x.distance]));
 assert.ok(wall && (wall as Mesh).isMesh);
 const b=new Box3().setFromObject(wall);
 assert.ok(Math.abs(b.min.z+296.11)<.002&&Math.abs(b.max.z+295.89)<.002);
 assert.ok(hit.length&&hit[0].object.name==='weiyang-lower-sealed-outer-bulkhead'&&Math.abs(hit[0].distance-1.89)<.002);
 assert.equal(old.walkableAt(256,294,'lower'),true);
 assert.equal(old.walkableAt(256,296.5,'lower'),false);
 const oldBoxes:{name:string,box:Box3}[]=[];
 old.group.traverseVisible(o=>{
  if(!(o as Mesh).isMesh)return;
  const box=new Box3().setFromObject(o);
  if(!box.isEmpty())oldBoxes.push({name:o.name,box});
 });
 const oldExtent=oldBoxes.reduce((acc,r)=>acc.union(r.box),new Box3());
 const toPC=(a:number[])=>new Vector3(a[0],a[2],-a[1]);
 const frame=new Matrix4().compose(toPC(j.service.translationENH),new Quaternion().setFromAxisAngle(new Vector3(0,1,0),j.service.yawRadians),new Vector3(1,1,1));
 let tested=0;const issues:any[]=[];
 for(const name of ['weiyang-service-r2','weiyang-expedition-r3']){
  const d=read(name+'/index.json');
  for(const p of d.chunks){
   const c=read(name+'/'+p);const assets=new Map(c.assets.map((a:any)=>[a.assetId,a]));
   for(const i of c.instances){
    const a:any=assets.get(i.assetId),t=i.transform;
    const v=a.visual.bounds;
    const bb=new Box3(new Vector3(v.min[0],v.min[2],-v.max[1]),new Vector3(v.max[0],v.max[2],-v.min[1]));
    bb.applyMatrix4(new Matrix4().compose(toPC(t.position),new Quaternion(...t.rotation),new Vector3(t.scale[0],t.scale[2],t.scale[1]))).applyMatrix4(frame);
    for(const x of oldBoxes){
      if(!bb.intersectsBox(x.box))continue;
      const overlap=bb.clone().intersect(x.box).getSize(new Vector3());
      if(overlap.x>.005&&overlap.y>.005&&overlap.z>.005)issues.push([i.instanceId,x.name,overlap.toArray()]);
    }
    tested++;
   }
  }
 }
 assert.deepEqual(issues,[],'New service-frame visual bounds must not overlap visible canonical mesh bounds.');
 const ports=old.ports.map(c=>({id:c.id,port:c.port}));
 console.log(JSON.stringify({actualOldBoundsPC:{min:oldExtent.min.toArray(),max:oldExtent.max.toArray()},oldMeshBounds:oldBoxes.length,ports,checkedNewInstances:tested,lowerWallPC:{min:b.min.toArray(),max:b.max.toArray()},status:'sealed legacy boundary confirmed, no candidate overlap, no cross-hull access'}));
}finally{old.dispose();kit.dispose();}
