/** Isolated candidate: run the 3.6 production rock material assignment on the
 * original return cut. Export visual art only, not caller scene or support. */
import {BufferAttribute,BufferGeometry,Group,Mesh} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../voxel-tavern/town-blockout/underground-domain-host';
import {cutR30ReturnBayWall} from '../../voxel-tavern/town-blockout/town-c-r30-return-shaft-trial';

async function capture(){
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();
 const host=mountUndergroundDomainHost({parent,road});
 if(host.kind!=='ready')throw Error('original mine host not ready');
 const rock=host.mounted.group.getObjectByName('underground-mine-rock') as Mesh;
 if(!rock?.isMesh)throw Error('original production rock missing');
 const cut=cutR30ReturnBayWall(rock.geometry);
 try{
  const data=cut.geometry.getAttribute('position');
  if(!host.mounted.installReturnBayCut(Float32Array.from(data.array)))throw Error('production cut refused');
  const source=rock.geometry, mats=Array.isArray(rock.material)?rock.material:[rock.material];
  const p=source.getAttribute('position'),n=source.getAttribute('normal'),uv=source.getAttribute('uv');
  if(source.index||!uv||p.count!==n.count||p.count!==uv.count||p.count%3||mats.length<2||mats.length>4)throw Error('production rock geometry/material contract');
  // Preserve point/winding/normal/UV bytes while making one primitive per used
  // material. Source camps can alternate groups repeatedly along the shell.
  const byMaterial=Array.from({length:mats.length},()=>[] as number[]);
  const assigned=new Int8Array(p.count).fill(-1);
  for(const {start,count,materialIndex=0} of source.groups){
   if(!byMaterial[materialIndex]||start%3||count%3||start<0||start+count>p.count)throw Error('invalid source group');
   for(let i=start;i<start+count;i++){
    if(assigned[i]!==-1)throw Error('overlapping material groups');
    assigned[i]=materialIndex;
    byMaterial[materialIndex]!.push(i);
   }
  }
  if(assigned.includes(-1))throw Error('source group gap');
  const compact=new BufferGeometry(), xs=new Float32Array(p.count*3),ns=new Float32Array(p.count*3),us=new Float32Array(p.count*2);
  let at=0;
  for(const [index,rows] of byMaterial.entries()){
   if(!rows.length)continue;
   compact.addGroup(at,rows.length,index);
   for(const i of rows){
    xs.set([p.getX(i),p.getY(i),p.getZ(i)],at*3);
    ns.set([n.getX(i),n.getY(i),n.getZ(i)],at*3);
    us.set([uv.getX(i),uv.getY(i)],at*2);
    at++;
   }
  }
  compact.setAttribute('position',new BufferAttribute(xs,3));
  compact.setAttribute('normal',new BufferAttribute(ns,3));
  compact.setAttribute('uv',new BufferAttribute(us,2));
  rock.updateWorldMatrix(true,false);
  const clone=new Mesh(compact,mats);
  clone.name='original-production-mine-rock';clone.matrixAutoUpdate=false;clone.matrix.copy(rock.matrixWorld);
  const root=new Group();root.name='original-production-rock-visual-only';root.add(clone);root.updateMatrixWorld(true);
  try{
   const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true}) as ArrayBuffer;
   const bytes=new Uint8Array(glb);let binary='';
   const jsonSize=new DataView(glb).getUint32(12,true);
   const j=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonSize)));
   const used=byMaterial.flatMap((r,i)=>r.length?[mats[i]!]:[]);
   const primitives=j.meshes[0].primitives;
   if(primitives.length!==used.length)throw Error('export material assignment mismatch');
   let checkedTextures=0;
   for(const [i,mat] of used.entries()){
    const authored=('map' in mat?mat.map:undefined) as {image:{data:Uint8Array;width:number;height:number};flipY:boolean}|undefined|null;
    const r=j.materials[primitives[i].material].pbrMetallicRoughness?.baseColorTexture;
    if(!authored){if(r)throw Error('unexpected map');continue;}
    if(!r||authored.flipY)throw Error('original pixel map or orientation missing');
    const image=j.images[j.textures[r.index].source],view=j.bufferViews[image.bufferView],at=28+jsonSize+(view.byteOffset??0);
    const png=bytes.slice(at,at+view.byteLength);
    const bitmap=await createImageBitmap(new Blob([png],{type:image.mimeType}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    try{
     const {width,height,data}=authored.image;
     if(width!==bitmap.width||height!==bitmap.height)throw Error('original map dimensions changed');
     const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true})!;
     ctx.drawImage(bitmap,0,0);
     const got=ctx.getImageData(0,0,width,height).data;
     if(got.length!==data.length||got.some((v,k)=>v!==data[k]))throw Error('original PNG texels changed');
     checkedTextures++;
    }finally{bitmap.close();}
   }
   for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   return {base64:btoa(binary),sourceGroups:source.groups.length,vertices:p.count,materialCounts:byMaterial.map(r=>r.length),checkedTextures};
  }finally{compact.dispose();}
 }finally{cut.geometry.dispose();host.mounted.dispose();assembly.dispose();}
}
Object.assign(window,{captureOriginalProductionRock:capture});
