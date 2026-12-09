import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Box3, Mesh, Raycaster, Vector3, Matrix4, Quaternion, Group, DoubleSide} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mountSkyCity} from '../../../tools/voxel-tavern/town-blockout/sky-city.ts';
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8'));
const root='assets-source/world-v4/';
const support=read(root+'sky/core-link-r3/east-overpass.support.json');
const selection=read(root+'review-d-r3/selection.json');
const pc=(p:number[])=>new Vector3(p[0]!,p[2]!, -p[1]!);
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
const loader=new GLTFLoader(),cache=new Map<string,Group>();
const bounds=(t:any,b:any)=>new Box3(pc([b.min[0],b.max[1],b.min[2]]),pc([b.max[0],b.min[1],b.max[2]])).applyMatrix4(t);
const matrix=(t:any)=>new Matrix4().compose(pc(t.position),new Quaternion(...t.rotation),new Vector3(t.scale[0],t.scale[2],t.scale[1]));
const envelope=new Box3(pc([-16,2,749]),pc([103,-39,756]));
type Body={mesh:Mesh;bounds:Box3;id:string;support:boolean};
function meshes(root:Group,id:string,walkable:boolean):Body[]{
 root.updateMatrixWorld(true);const out:Body[]=[];
 root.traverseVisible(o=>{
  const m=o as Mesh;if(!m.isMesh)return;
  for(const material of Array.isArray(m.material)?m.material:[m.material])material.side=DoubleSide;
  const b=new Box3().setFromObject(m);
  if(!b.isEmpty()&&b.intersectsBox(envelope))out.push({mesh:m,bounds:b,id:id+':'+m.name,support:walkable});
 });
 return out;
}
const up=new Vector3(0,1,0),down=new Vector3(0,-1,0);
function ray(list:Body[],p:Vector3,d:Vector3,len:number,onlySupport=false){
 const bb=new Box3().setFromPoints([p,p.clone().addScaledVector(d,len)]).expandByScalar(.0001);
 const r=new Raycaster(p,d,0,len);let distance=Infinity,hit='',ny=0;
 for(const x of list){
  if(onlySupport&&!x.support||!x.bounds.intersectsBox(bb))continue;
  const h=r.intersectObject(x.mesh,false)[0];
  if(h&&h.distance<distance){distance=h.distance;hit=x.id;ny=Math.abs(h.normal?.y??h.face?.normal.y??0);}
 }
 return {distance,hit,ny};
}
const oldRoot=new Group();oldRoot.position.y=750;const old=mountSkyCity(oldRoot as unknown as Parameters<typeof mountSkyCity>[0],false,false);old.show('full');
try{
 const m=old.footModel()!;
 const legacy=meshes(oldRoot,'legacy',true);
 const selected:any[]=[];
 for(const [name,files] of Object.entries(selection.packages) as [string,any[]][]){
  if(!name.startsWith('sky/'))continue;
  for(const f of files){
   const c=read(f.path),assets=new Map(c.assets.map((a:any)=>[a.assetId,a]));
   for(const i of c.instances){
    const a:any=assets.get(i.assetId),tr=matrix(i.transform);
    if(bounds(tr,a.visual.bounds).intersectsBox(envelope))selected.push({i,a,tr});
   }
  }
 }
 const anchors=[[-14,-37],[24,0],[40,0],[40,-5],[43,-5],[95.08,-5],[101,-5]];
 // Starting point is inside the existing surveyed landing lane. The old
 // controller must accept the same approach independently in both directions.
 assert.ok(m.step({x:-14,y:0,z:37},24,0));
 assert.ok(m.step({x:24,y:0,z:0},-14,37));
 const predicted=(e:number,n:number)=>e>=43&&e<95.08&&Math.abs(n+5)<1.6?750+(support.surfaces.find((s:any)=>e-43>=s.e[0]-1e-8&&e-43<s.e[1]-1e-8)?.h??0):750;
 const results=[];
 for(const lod of [0,1]){
  const active=new Group(),newBodies:Body[]=[];
  for(const {i,a,tr} of selected){
   const uri=a.visual.lods[Math.min(lod,a.visual.lods.length-1)].uri;
   if(!cache.has(uri))cache.set(uri,(await loader.parseAsync(geometryGLB(readFileSync('public'+uri)),'')).scene);
   const g=cache.get(uri)!.clone(true);g.applyMatrix4(tr);active.add(g);
   newBodies.push(...meshes(g,i.instanceId,a.collision.supportRequired));
  }
  const list=[...legacy,...newBodies],fails:any[]=[];let floorCount=0,headCount=0,sweepCount=0,maxStep=0,maxHeightError=0;
  for(const reverse of [false,true]){
   const route=reverse?[...anchors].reverse():anchors;
   let last:number|null=null;
   for(let j=1;j<route.length;j++){
    const a=route[j-1]!,b=route[j]!,dx=b[0]!-a[0]!,dn=b[1]!-a[1]!,L=Math.hypot(dx,dn),count=Math.ceil(L/.14),side=[-dn/L,dx/L],direction=pc([dx/L,dn/L,0]);
    for(let k=0;k<=count;k++){
     const t=k/count,e=a[0]!+t*dx,n=a[1]!+t*dn;
     for(const off of [-.28,0,.28]){
      const x=e+side[0]!*off,y=n+side[1]!*off,h=predicted(x,y);
      const f=ray(list,pc([x,y,h+.21]),down,.42,true);
      if(!Number.isFinite(f.distance)){fails.push(['floor',x,y,h]);continue;}
      const z=h+.21-f.distance;floorCount++;maxHeightError=Math.max(maxHeightError,Math.abs(z-h));
      if(Math.abs(z-h)>.20)fails.push(['height',x,y,z,h,f.hit]);
      if(off===0){if(last!==null)maxStep=Math.max(maxStep,Math.abs(z-last));last=z;}
      const head=ray(list,pc([x,y,z+.065]),up,1.735);
      if(Number.isFinite(head.distance))fails.push(['head',x,y,z,head.hit,head.distance]);else headCount++;
      if(k<count)for(const hh of [.26,.95,1.65]){
       const s=ray(list,pc([x,y,z+hh]),direction,L/count);
       if(Number.isFinite(s.distance))fails.push(['sweep',x,y,z,hh,s.hit]);else sweepCount++;
      }
     }
    }
   }
  }
  results.push({lod,selected:selected.map(s=>s.i.instanceId),legacyMeshes:legacy.length,actualFloorSamples:floorCount,headClear:headCount,sweepClear:sweepCount,maxStep,maxHeightError,failCount:fails.length,examples:fails.slice(0,25)});
 }
 const gates:string[]=[];oldRoot.traverse(o=>{if(o.name==='solid-door-surface')gates.push(o.name)});
 assert.equal(gates.length,1);
 let rail=false;for(let x=54;x<60;x+=.05)rail ||=m.obstructs(x,5,0,.28);
 assert.ok(rail);
 console.log('D03 '+JSON.stringify({results,legacyGateCount:gates.length,oldRailStillBlocked:rail}));
 assert.ok(results.every(r=>r.failCount===0&&r.maxStep<=.20),'continuous selected real geometry route');
}finally{old.dispose();}
