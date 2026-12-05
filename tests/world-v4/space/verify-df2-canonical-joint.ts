import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Box3, Mesh, Raycaster, Vector3, Matrix4, Quaternion, Group, DoubleSide} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createGoalBWeiyangScene} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene.ts';
import {loadWeiyangArtKit} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-art-kit.ts';
const base='assets-source/world-v4/space/';
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8'));
const revised=process.argv.includes('--d07-v2');
const spec=read('assets-source/world-v4/review-d6-pre/'+(revised?'d07-canonical-joint-v2.json':'df2-canonical-joint.json'));
const isLeaf=(p:any)=>['leaf','left','right'].includes(p.asset);
const pc=(p:number[])=>new Vector3(p[0],p[2],-p[1]);
const file=(u:string)=>readFileSync('public'+u);
function geometryGLB(bytes:Buffer){
 const len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,20+len));
 const strip=(v:any)=>{if(v&&typeof v==='object')for(const k of Object.keys(v))if(/texture$/i.test(k))delete v[k];else strip(v[k]);};
 for(const m of doc.materials??[])strip(m);
 delete doc.textures;delete doc.images;delete doc.samplers;
 const raw=Buffer.from(JSON.stringify(doc)),padded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(padded);
 const rest=bytes.subarray(20+len),h=Buffer.alloc(20);
 h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+padded.length+rest.length,8);h.writeUInt32LE(padded.length,12);h.writeUInt32LE(0x4e4f534a,16);
 return Uint8Array.from(Buffer.concat([h,padded,rest])).buffer;
}
const gltf=new GLTFLoader();
const loader={loadAsync:async(u:string)=>gltf.parseAsync(geometryGLB(file(u)),'')} as unknown as GLTFLoader;
const kit=await loadWeiyangArtKit(undefined,gltf,async u=>Buffer.from(geometryGLB(Buffer.from(file(u).toString(),'base64'))).toString('base64'));
const old=await createGoalBWeiyangScene({loader,artKit:kit});
const world=new Group();world.add(old.group);
const up=new Vector3(0,1,0),down=new Vector3(0,-1,0);
type Body={mesh:Mesh;bounds:Box3;id:string};
function meshes(root:Group,excluded:Set<string>=new Set()):Body[]{
 root.updateMatrixWorld(true);const out:Body[]=[];
 root.traverseVisible(o=>{
  if(!(o as Mesh).isMesh||excluded.has(o.name))return;
  const m=o as Mesh;
  for(const material of Array.isArray(m.material)?m.material:[m.material])material.side=DoubleSide;
  const b=new Box3().setFromObject(m);
  if(!b.isEmpty())out.push({mesh:m,bounds:b,id:m.name});
 });
 return out;
}
function ray(list:Body[],p:Vector3,d:Vector3,len:number){
 const end=p.clone().addScaledVector(d,len),bb=new Box3().setFromPoints([p,end]).expandByScalar(.0001);
 const ray=new Raycaster(p,d,0,len);let closest=Infinity,hit='';
 for(const x of list){
  if(!x.bounds.intersectsBox(bb))continue;
  const h=ray.intersectObject(x.mesh,false)[0];
  if(h&&h.distance<closest){closest=h.distance;hit=x.id;}
 }
 return {distance:closest,hit};
}
const matrix=(t:any)=>new Matrix4().compose(pc(t.position),new Quaternion(...t.rotation),new Vector3(t.scale[0],t.scale[2],t.scale[1]));
const pose=(position:number[],yaw:number)=>({position,rotation:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],scale:[1,1,1]});
const frame=matrix(pose([256,344,0],Math.PI/2));
const cache=new Map<string,Group>();
async function placed(uri:string,transform:Matrix4,id:string){
 if(!cache.has(uri))cache.set(uri,(await loader.loadAsync(uri)).scene);
 const g=cache.get(uri)!.clone(true);
 g.applyMatrix4(transform);g.name=id;
 g.traverse(o=>{if((o as Mesh).isMesh)o.name=id;});
 return g;
}
try{
 assert.equal(spec.mountAllowed,false);
 const oldWall=old.group.getObjectByName(spec.oldWallSelector);assert.ok(oldWall);
 const oldList=meshes(old.group);
 const orig=ray(oldList,pc([256,294,-4.9]),pc([0,1,0]),4);
 assert.equal(orig.hit,spec.oldWallSelector);
 assert.equal(old.walkableAt(256,294,'lower'),true);
 assert.equal(old.walkableAt(256,296.5,'lower'),false);
 const active=new Group();
 // All new existing actual placements intersecting the proposed route, with only
 // the explicitly selected offline open poses. Old cap remains in default set.
 const routeBB=new Box3(pc([255.3,422.6,-6.5]),pc([256.7,293.4,-3.9]));
 routeBB.min.set(255.3,-6.5,-422.6);routeBB.max.set(256.7,-3.9,-293.4);
 let selected=0;const ids:string[]=[];
 for(const name of ['weiyang-service-r2','weiyang-expedition-r3']){
   const d=read(base+name+'/index.json');
   for(const fn of d.chunks){
     const c=read(base+name+'/'+fn),assets=new Map(c.assets.map((a:any)=>[a.assetId,a]));
     for(const i of c.instances){
       if(i.instanceId==='r4-canonical-cap')continue;
       const a:any=assets.get(i.assetId),t=d.openLeafPoses?.[i.instanceId]??i.transform;
       const tr=frame.clone().multiply(matrix(t)),b=a.visual.bounds;
       const box=new Box3(new Vector3(b.min[0],b.min[2],-b.max[1]),new Vector3(b.max[0],b.max[2],-b.min[1])).applyMatrix4(tr);
       if(!box.intersectsBox(routeBB))continue;
       active.add(await placed(a.visual.lods[0].uri,tr,i.instanceId));selected++;ids.push(i.instanceId);
     }
   }
 }
 for(const a of spec.assets)assert.equal(createHash('sha256').update(file(a.uri)).digest('hex'),a.sha256);
 const add=new Group();
 const assets=new Map(spec.assets.map((a:any)=>[a.name,a]));
 const leaves:Group[]=[];
 for(const i of spec.placements){
   const a:any=assets.get(i.asset),g=await placed(a.uri,matrix(pose(i.position,i.closedYaw??i.yaw)),i.id);
   add.add(g);if(isLeaf(i))leaves.push(g);
 }
 // Isolate the approved-variant witness. Original code and default scene
 // are unchanged; only this test instance excludes the old closed wall.
 const without=meshes(old.group,new Set([spec.oldWallSelector]));
 const closed=[...without,...meshes(active),...meshes(add)];
 let closedHits=0;
 for(const e of [-.28,-.14,0,.14,.28])for(const h of [.35,.95,1.7]){
  const a=ray(closed,pc([256+e,295.65,-6+h]),pc([0,1,0]),1);
  if(Number.isFinite(a.distance)&&a.hit.startsWith('df2-joint-'))closedHits++;
 }
 assert.equal(closedHits,15,'candidate closed leaves must cover 15 body-width rays');
 for(const [i,g] of leaves.entries()){
  const p=spec.placements.filter(isLeaf)[i];
  g.position.copy(pc(p.position));g.quaternion.copy(new Quaternion(0,Math.sin(p.openYaw/2),0,Math.cos(p.openYaw/2)));
 }
 const list=[...without,...meshes(active),...meshes(add)];
 const fails:any[]=[];let floors=0,heads=0,sweeps=0,maxStep=0;
 for(const reverse of [false,true]){
  let last:number|null=null;
  for(let k=0;k<=1280;k++){
   const n=reverse?422-k*.1:294+k*.1;
   for(const e of [-.28,0,.28]){
    const floor=ray(list,pc([256+e,n,-5.78]),down,.44);
    if(!Number.isFinite(floor.distance)){fails.push(['floor',n,e]);continue;}
    const h=-5.78-floor.distance;floors++;
    if(e===0){if(last!==null)maxStep=Math.max(maxStep,Math.abs(h-last));last=h;}
    const head=ray(list,pc([256+e,n,h+.035]),up,1.765);
    if(Number.isFinite(head.distance))fails.push(['head',n,e,h,head.hit]);else heads++;
    if(k<1280)for(const height of [.25,.95,1.7]){
      const hit=ray(list,pc([256+e,n,h+height]),pc([0,reverse?-1:1,0]),.1);
      if(Number.isFinite(hit.distance))fails.push(['sweep',n,e,height,hit.hit]);else sweeps++;
    }
   }
  }
 }
 console.log(JSON.stringify({selected,ids,closedHits,floors,heads,sweeps,maxStep,failCount:fails.length,firstFailures:fails.slice(0,12)}));
 assert.equal(fails.length,0,'actual full route mesh support/head/sweep');
 assert.ok(maxStep<=.18);
 console.log('PASS canonical lower ring -> new wing -> expedition port, both directions, original closed wall still default');
}finally{old.dispose();kit.dispose();}
