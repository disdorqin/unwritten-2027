/** Preserve actual installed C2 E08 geometry, grain, transform, OBB and color.
 * One original draw batch; no new world/domain/flight authorization. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {crc32,deflateSync} from 'node:zlib';
import {Color,Matrix4,Quaternion,Vector3} from 'three';
import {createTownD2R30ProductionHost} from '../../voxel-tavern/town-blockout/town-d2-r30-production-host.ts';
import {createA32SouthSectorInstaller} from '../../voxel-tavern/town-blockout/town-a32-south-installer.ts';
import {createEastSectorInstaller,installWestSectorAsync} from '../../voxel-tavern/town-blockout/town-d2-r30-sector-installers.ts';
import {planC2EastCliffWalkway,c2CliffWalkwayFootprint} from '../../voxel-tavern/town-blockout/town-night-c2-summit-east-cliff-walkway.ts';
import {retireA31LegacySectorOverlays} from '../../voxel-tavern/town-blockout/town-a31-summit-visual-ownership.ts';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar.ts';
import {writeGlb} from './town-glb-subtree-probe.mjs';

const selectionId='original-rear-east-e08-r1',root='/models/world-v4/legacy/'+selectionId,dir='public'+root;
const assetId='uw.summit.original-rear.e08-cliff-walkway',chunkId='original-rear-props/east-e08';
const xyz={position:[300,676,0],rotation:[0,0,0,1],scale:[1,1,1]};
const sha=b=>createHash('sha256').update(b).digest('hex'),json=x=>Buffer.from(JSON.stringify(x)+'\n'),write=process.argv.includes('--write');
const save=(name,b)=>{if(write){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+name,b);}else assert.deepEqual(readFileSync(dir+'/'+name),b);return {uri:root+'/'+name,sha256:sha(b),bytes:b.length};};

function encodeOriginalPalette(image){
 const {data,width:w,height:h}=image;
 assert(w===16&&h===16&&data.length===w*h*4);
 const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 const rows=Buffer.alloc((1+w*4)*h);
 for(let y=0;y<h;y++)rows.set(data.subarray(y*w*4,(y+1)*w*4),y*(1+w*4)+1);
 function chunk(tag,b){const head=Buffer.alloc(8);head.writeUInt32BE(b.length);head.write(tag,4);const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4),b])));return Buffer.concat([head,b,tail]);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
const host=createTownD2R30ProductionHost({arrivalHeight:347,includeRopeway:false,deferDetails:true});
try{
 for(const detail of host.pendingDetails())host.mountDetails(detail);
 host.install('A',createA32SouthSectorInstaller());
 await host.installAsync('B',(port,valid)=>installWestSectorAsync(port,{valid,yieldTask:async()=>{}}));
 let pieces;const east=createEastSectorInstaller();
 host.install('C2',port=>{pieces=planC2EastCliffWalkway(port.groundAt);return east(port);});
 retireA31LegacySectorOverlays(host.group);
 const mesh=host.group.getObjectByName('c2-east-cliff-walkway-boxes');
 assert(mesh?.isInstancedMesh&&pieces?.length===mesh.count&&mesh.count>25);
 for(let node=mesh;node&&node!==host.group;node=node.parent){
  assert(node.position.lengthSq()===0&&node.quaternion.x===0&&node.quaternion.y===0&&node.quaternion.z===0&&node.quaternion.w===1);
  assert.deepEqual(node.scale.toArray(),[1,1,1]);
 }
 const bin=[],accessors=[],bufferViews=[];let offset=0;
 function append(buf,target){
  if(offset%4){const pad=Buffer.alloc(4-offset%4);bin.push(pad);offset+=pad.length;}
  bufferViews.push({buffer:0,byteOffset:offset,byteLength:buf.length,...(target?{target}:{})});
  bin.push(buf);offset+=buf.length;return bufferViews.length-1;
 }
 function accessor(a,type,count,target,min,max){
  accessors.push({bufferView:append(Buffer.from(a.buffer,a.byteOffset,a.byteLength),target),componentType:a instanceof Uint16Array?5123:5126,type,count,...(min?{min,max}:{})});
  return accessors.length-1;
 }
 const g=mesh.geometry,p=g.getAttribute('position'),norm=g.getAttribute('normal'),uv=g.getAttribute('uv');
 const tex=Float32Array.from(uv.array,(x,i)=>i%2?1-x:x);
 g.computeBoundingBox();
 const a={POSITION:accessor(p.array,'VEC3',p.count,34962,g.boundingBox.min.toArray(),g.boundingBox.max.toArray()),NORMAL:accessor(norm.array,'VEC3',norm.count,34962),TEXCOORD_0:accessor(tex,'VEC2',uv.count,34962)};
 const index=accessor(Uint16Array.from(g.index.array),'SCALAR',g.index.count,34963);
 const trans=[],rot=[],scales=[],colors=[],mat=new Matrix4(),pos=new Vector3(),q=new Quaternion(),scale=new Vector3(),color=new Color();
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const [i,piece] of pieces.entries()){
  mesh.getMatrixAt(i,mat);mat.decompose(pos,q,scale);mesh.getColorAt(i,color);
  assert(Math.hypot(pos.x-piece.east,pos.z+piece.north,pos.y-piece.y-piece.h/2)<.00015,'installed source transform differs');
  trans.push(...pos.toArray());rot.push(...q.toArray());scales.push(...scale.toArray());colors.push(...color.toArray());
  const x=c2CliffWalkwayFootprint(piece);
  for(const [axis,[a,b]] of [[x.west+300,x.east+300],[x.south+676,x.north+676],[x.bottom,x.top]].entries()){
   min[axis]=Math.min(min[axis],a);max[axis]=Math.max(max[axis],b);
  }
 }
 const ext='EXT_mesh_gpu_instancing',variants={TRANSLATION:accessor(Float32Array.from(trans),'VEC3',mesh.count,34962),ROTATION:accessor(Float32Array.from(rot),'VEC4',mesh.count,34962),SCALE:accessor(Float32Array.from(scales),'VEC3',mesh.count,34962),_COLOR_0:accessor(Float32Array.from(colors),'VEC3',mesh.count,34962)};
 const palette=append(encodeOriginalPalette(mesh.material.map.image));
 const doc={asset:{version:'2.0',generator:'UNWRITTEN exact rear east E08 capture'},extensionsUsed:[ext],extensionsRequired:[ext],scene:0,scenes:[{nodes:[0]}],
  nodes:[{name:'original-east-cliff-walkway',mesh:0,extensions:{[ext]:{attributes:variants}}}],meshes:[{primitives:[{attributes:a,indices:index,material:0}]}],
  materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1}}],textures:[{source:0,sampler:0}],samplers:[{magFilter:9728,minFilter:9728}],
  images:[{bufferView:palette,mimeType:'image/png'}],accessors,bufferViews,buffers:[{byteLength:offset}]};
 const box=p=>({min:[p.east-p.w/2,p.north-p.d/2,p.y],max:[p.east+p.w/2,p.north+p.d/2,p.y+p.h],yawRadians:p.yaw});
 const raw={schemaVersion:2,assetId,source:'Original installed east cliff walk E08',frame:{space:'instance-local',axes:'ENH'},
  floors:pieces.filter(p=>p.family!=='rail').map(box),colliders:pieces.map(box)};
 const checked=toSupportColliders(parseCollisionSidecar(raw,assetId),assetId+'.i01',xyz,{domainId:'summit'});
 assert.equal(checked.truncated,false);assert.equal(checked.blockers.length,raw.colliders.length);
 const v=save('east-cliff-walkway.glb',writeGlb(doc,Buffer.concat(bin))),s=save('east-cliff-walkway.support.json',json(raw));
 const a0={assetId,revision:v.sha256.slice(0,16),kind:'fixed-static',visual:{materialFamily:'original-east-wood-stone-16x16',lods:[{level:0,uri:v.uri,byteLength:v.bytes,sha256:v.sha256}]},collision:{uri:s.uri,sha256:s.sha256,byteLength:s.bytes,supportRequired:true}};
 const registry=save('registry.json',json({schemaVersion:1,domainId:'summit',sharedAssets:{[assetId]:a0},sharedAssetDigests:{[assetId]:sha(json(a0))},chunks:[{chunkId,domainId:'summit',bounds:{min,max},assetIds:[assetId],instances:[{instanceId:assetId+'.i01',assetId,domainId:'summit',chunkId,transform:xyz}]}]}));
 const envelope=save('envelope.json',json({schemaVersion:1,selectionId,candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:registry.uri,registrySha256:registry.sha256,registryBytes:registry.bytes,chunkIds:[chunkId],domains:['summit'],counts:{chunks:1,instances:1,assets:1,resources:2},resources:[{...v,kind:'V'},{...s,kind:'S'}]}));
 console.log(JSON.stringify({selectionId,envelope,v,s,pieces:pieces.length,floors:raw.floors.length,blockers:raw.colliders.length,bounds:{min,max},scope:'exact source; closed package; production traversal not signed'}));
}finally{host.dispose();}
