/** C6 bounded original endpoint survey, no game host/renderer or permission. */
import fs from 'node:fs';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {Raycaster,Vector3} from 'three';
import * as C from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
import {r30DeepMouths,r30DeepTransitContracts} from '../../voxel-tavern/town-blockout/town-c-r30-deep-assembly.ts';
import {createTownC2R30DeepBridge} from '../../voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts';
import {createSecondMineScene} from '../../voxel-tavern/town-blockout/underground-second-mine.ts';
const base='assets-source/world-v4/underground/c6-pre/',r=JSON.parse(fs.readFileSync(base+'ramp-provider-handoff.json')),ref='053d5b81f6c99351cfb000e0696b443a1f879343',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const files=['town-c-r30-deep-layer-contract.ts','town-c-r30-deep-assembly.ts','town-c2-r30-deep-bridge.ts','underground-second-mine.ts','town-c2-r30-palace-shell.ts','underground-warrior-city-candidate.ts'].map(x=>'tools/voxel-tavern/town-blockout/'+x);
const sources=files.map(path=>{const b=execFileSync('git',['show',ref+':'+path]);assert.equal(b.toString().replace(/\r\n/g,'\n'),fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n'),path);return {path,sha256:sha(b)}});
const mine=createSecondMineScene(),bridge=createTownC2R30DeepBridge({secondMine:mine,readVaultOpen:()=>false}),city=bridge.mountLayer('minus165',C.r30DeepFrames.minus165),palace=bridge.mountLayer('minus190',C.r30DeepFrames.minus190);
assert.ok(city&&palace);const scenes={minus140:mine,minus165:city,minus190:palace};
const ray=new Raycaster(),meshLists={};
for(const [key,s] of Object.entries(scenes)){s.group.updateMatrixWorld(true);const list=[];s.group.traverseVisible(o=>{if(o.isMesh)list.push(o)});meshLists[key]=list;}
const point=(l,a,b)=>({east:l.start.east+(l.end.east-l.start.east)/l.length*a-(l.end.north-l.start.north)/l.length*b,north:l.start.north+(l.end.north-l.start.north)/l.length*a+(l.end.east-l.start.east)/l.length*b,height:a<l.length/2?l.start.height:l.end.height});
function rayProof(layer,p,h){
 const hits=(dir,y,far)=>{ray.set(new Vector3(p.east,y,-p.north),new Vector3(0,dir,0));ray.far=far;return ray.intersectObjects(meshLists[layer],false)[0]};
 const f=hits(-1,h+.12,1),up=hits(1,h+.03,12);
 return {floor:f?.point.y??null,floorMesh:f?.object.name??null,headroom:up?up.distance+.03:null,headMesh:up?.object.name??null};
}
const endpoints=[];
try{
 for(const l of C.r30DepthLinks)for(const side of ['from','to']){
  const start=side==='from',layer=l[side],scene=scenes[layer],frame=C.r30DeepFrames[layer],mouth=r30DeepMouths[l.id][side],socket=start?l.start:l.end,at=start?0:l.length;
  const mouthAccepted=scene.acceptsMouth(mouth);assert.ok(mouthAccepted);
  const samples=[];
  for(const off of [-2,-1,-.5,-.25,-.1,-.001,0,.001,.1,.25,.5,1,2])for(const lateral of [-1,0,1]){
   const w=point(l,at+off,lateral),p=C.r30LayerLocal(frame,w),q=scene.passageLocal(p.east,p.north,.27,1.8),rp=C.r30LinkPassage(l,w.east,w.north,.27,1.8);
   const mesh=q?rayProof(layer,p,q.floor):null;
   samples.push({offsetAlong:off,lateral,world:w,local:p,adjacent:q?{floorWorld:q.floor+frame.worldOffset.height,clearance:q.clearance,mesh}:null,ramp:rp?{floorWorld:rp.floor,clearance:rp.clearance}:null});
  }
  const exact=samples.filter(x=>x.offsetAlong===0),both=exact.filter(x=>x.adjacent&&x.ramp&&Math.abs(x.adjacent.floorWorld-x.ramp.floorWorld)<.02);
  const ab=r.links.find(x=>x.id===l.id);assert.ok(ab);
  endpoints.push({link:l.id,side,layer,domainId:r30DeepTransitContracts.find(x=>x.id===l.id)[start?'entry':'exit'].domainId,linkDomainId:'underground/link/'+l.id,socket,localSocket:C.r30LayerLocal(frame,socket),mouth,mouthAccepted,exactBothSupport:both.length,exactSamples:exact.length,samples,adjacentMeshCount:meshLists[layer].length,originalGeometrySource:'source scene in local ENH, exact certified frame once',rampExactPlane:ab.segments[start?0:ab.segments.length-1].worldFloorPolygon});
 }
 const stair=[];
 for(let i=0;i<=16;i++){const p={east:0,north:i+.5,height:0},q=palace.passageLocal(p.east,p.north,.27,1.8);assert.ok(q);const world=C.r30LayerWorld(C.r30DeepFrames.minus190,{...p,height:q.floor});stair.push({localNorth:p.north,world,floorLocal:q.floor,clearance:q.clearance,mesh:rayProof('minus190',p,q.floor)});}
 const compact=endpoints.map(({samples,...e})=>({...e,samples:samples.map(s=>[s.offsetAlong,s.lateral,s.world.east,s.world.north,s.local.east,s.local.north,s.adjacent?.floorWorld??null,s.adjacent?.clearance??null,s.adjacent?.mesh.floor??null,s.adjacent?.mesh.headroom??null,s.adjacent?.mesh.floorMesh??null,s.adjacent?.mesh.headMesh??null,s.ramp?.floorWorld??null,s.ramp?.clearance??null])}));
 console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,sourceRef:ref,sources,priorRampSha256:sha(fs.readFileSync(base+'ramp-provider-handoff.json')),sampleFields:['offsetAlong','lateral','worldE','worldN','localE','localN','adjacentFloorWorld','adjacentClearance','meshFloorLocal','meshHeadroom','floorMesh','headMesh','rampFloorWorld','rampClearance'],endpoints:compact,stair,transit:r30DeepTransitContracts,notes:'Actual original scene passage and vertical triangle rays. Rays are centreline/three lateral diagnostic, not swept capsule. No domain transfer/host, no geometry extrapolation. Shared socket geometry alone is not authority.'}));
}finally{bridge.dispose();mine.dispose();}
