/** Detached capture of the actual, certified R30 workshop; no server, synthetic floor or lease. */
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {Group,Scene,Matrix4,Color,InstancedMesh,MeshStandardMaterial} from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {sha256} from '../b-legacy-common.mjs';
import {createA31PublicSummitRoute} from '../../../voxel-tavern/town-blockout/town-a31-public-summit.ts';
import {summitAssemblyAnchor} from '../../../voxel-tavern/town-blockout/main-summit-assembly.ts';
import {mainSummitR30CableWorkshopAnchor} from '../../../voxel-tavern/town-blockout/main-summit-cable-workshop.ts';

const id='original-upper-workshop-r1',dir='public/models/world-v4/legacy/'+id,write=process.argv.includes('--write');
function pin(name,value){const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value)+'\n');if(write){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,bytes);}else assert.deepEqual(readFileSync(dir+'/'+name),bytes,name);
 return {uri:dir.slice(6)+'/'+name,bytes:bytes.length,sha256:sha256(bytes)};}
const town=new Scene(),skyline=new Group();town.add(skyline);
const no=()=>undefined,route=createA31PublicSummitRoute({town,skyline,now:()=>0,yieldFrame:async()=>{},cableAuthority:{state:no,now:no,daylight:no,firstRun:{wokeAt:no,openedAt:no,dawnEpoch:no}}});
try{
 assert(await route.prepare());const u=route.upperOperation();assert(u?.ready&&u.audit.candidateEnvelopeClear&&!u.service.serviceOpen());
 const w=u.workshop;assert.deepEqual(w.anchor,mainSummitR30CableWorkshopAnchor);assert(w.group.parent);
 const east=summitAssemblyAnchor.east+w.anchor.east,north=summitAssemblyAnchor.north+w.anchor.north;
 const batches=new Group(),detached=new Group(),fixtures=[],lights=[];
 let pieces=0;
 for(const child of w.group.children){
  if(child.isPointLight){lights.push({name:child.name,local:child.position.toArray(),color:child.color.toArray(),intensity:child.intensity,distance:child.distance,decay:child.decay});continue;}
  if(child.name.startsWith('night-b-line2-')){
    // Preserve named original source parts. Never attach a dormant snapshot as live repair state.
    const mesh=child.clone();mesh.material=new MeshStandardMaterial({color:child.material.color,roughness:1,metalness:0});detached.add(mesh);fixtures.push(mesh.name);continue;
  }
  assert(child.isInstancedMesh&&child.instanceColor&&child.name.startsWith('summit-workshop-'));
  const groups=new Map(),m=new Matrix4(),c=new Color();
  for(let i=0;i<child.count;i++){child.getColorAt(i,c);const key=c.toArray().join(',');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);}
  for(const [key,indices] of groups){const tint=new Color().fromArray(key.split(',').map(Number)).multiply(child.material.color);
    const mat=child.material.isMeshBasicMaterial?child.material.clone():new MeshStandardMaterial({roughness:1,metalness:0});mat.color.copy(tint);
    const dst=new InstancedMesh(child.geometry,mat,indices.length);dst.name=child.name+'-'+batches.children.length;dst.applyMatrix4(child.matrix);
    indices.forEach((i,j)=>{child.getMatrixAt(i,m);dst.setMatrixAt(j,m)});batches.add(dst);pieces+=indices.length;}
 }
 assert.equal(pieces,w.pieceCount);assert.equal(lights.length,2);assert.equal(fixtures.length,3);
 // GLBs use workshop-local three.js axes and origin. Explicit world ENH + yaw exactly once.
 const exporter=new GLTFExporter();
 const pack=async(name,group)=>{const bytes=Buffer.from(await exporter.parseAsync(group,{binary:true,trs:true}));const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));assert.equal(bytes.readUInt32LE(8),bytes.length);assert(!json.buffers.some(b=>b.uri));return pin(name,bytes)};
 const staticV=await pack('static.glb',batches),partsV=await pack('repair-parts.glb',detached);
 const {roomFloor,solids}=w.captureStaticCollision();assert(solids.length>0);
 const wkFloor=w.anchor.floor;const spans=solids.map(({x,z,w,d,low,high})=>({e:east+z,n:north+x,halfE:d/2,halfN:w/2,lowH:wkFloor+low,highH:wkFloor+high}));
 const room={e:east,n:north,halfE:roomFloor.halfAlong,halfN:roomFloor.halfAcross,h:roomFloor.topH};
 // Preserve the source's square-expanded wall contact and 2cm vertical tolerances, not a rounded corner.
 const blocked=(e,n,h,r,body)=>spans.some(a=>h+body>a.lowH+.02&&h<a.highH-.02&&Math.abs(e-a.e)<a.halfE+r&&Math.abs(n-a.n)<a.halfN+r);
 const sampling=(e,n,r)=>Math.abs(n-room.n)<=room.halfN-r&&Math.abs(e-room.e)<=room.halfE-r?room.h:undefined;
 let checks=0,wallHits=0,roomHits=0;
 for(let i=-48;i<=48;i++)for(let j=-48;j<=48;j++)for(const r of [0,.27,.4]){
   const e=east+i*.127,n=north+j*.127,h=room.h;
   const got=blocked(e,n,h,r,1.8);assert.equal(got,w.blocked(e-summitAssemblyAnchor.east,n-summitAssemblyAnchor.north,h,r,1.8));wallHits+=Number(got);
   const original=w.surfaceAt(e-summitAssemblyAnchor.east,n-summitAssemblyAnchor.north,r);
   // The entrance apron intentionally leaves support to real, separately acquired terrain.
   if(e-east<4.62){const sample=sampling(e,n,r);assert.equal(original,sample);roomHits+=Number(sample!==undefined);}
   checks++;
 }
 assert(wallHits&&roomHits);
 const anchors=Object.fromEntries(Object.entries(w.repairAnchors).map(([k,p])=>[k,[summitAssemblyAnchor.east+p.east,summitAssemblyAnchor.north+p.north]]));
 const stands=Object.entries(anchors).map(([key,[e,n]])=>{const p={east:e-summitAssemblyAnchor.east,north:n-summitAssemblyAnchor.north,height:room.h};assert(w.repairFootClear(p),key);assert(!blocked(e,n,room.h,.27,1.8));assert.equal(sampling(e,n,.27),room.h);return {key,e,n,h:room.h}});
 const support=pin('source-collision.json',{format:1,frame:'world ENH',room,spans,defaultRadius:.27,verticalInset:.02,apron:'terrain-owned',contact:'strict-square-expanded'});
 const source='tools/voxel-tavern/town-blockout/main-summit-cable-workshop.ts';
 const out=pin('receipt.json',{format:1,scope:'detached-original-workshop',mountAllowed:false,authority:'none',source,sourceSha256LF:sha256(readFileSync(source,'utf8').replace(/\r\n/g,'\n')),placementENH:[east,north,w.anchor.floor],yawRadians:w.group.rotation.y,staticV,partsV,support,lights,fixtures,stands,sourceInstances:pieces,batches:batches.children.length,checks,wallHits,roomHits});
 console.log('UPPER_WORKSHOP',JSON.stringify({out,staticV,partsV,support,pieces,batches:batches.children.length,solids:spans.length,checks,wallHits,roomHits,stands}));
}finally{route.dispose();}
