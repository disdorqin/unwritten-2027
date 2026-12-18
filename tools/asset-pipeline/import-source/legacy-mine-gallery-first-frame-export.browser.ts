/** Diagnostic V only. Export the verified first R30 crossbeam cohort from the
 * real A builder, leaving all low sleepers/rail parts and later frames out.
 * No helper mounts this in the game until same-foot visual/physics review. */
import {Color,Group,InstancedMesh,Matrix4,Quaternion,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mountR30MainGallery} from '../../voxel-tavern/town-blockout/town-c-r30-main-gallery';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout';

async function captureFirstFrame(){
 const layout=createUndergroundMineLayout(undergroundMineSpec),owner=mountR30MainGallery(new Group(),layout);
 const frameZ=13.2,root=new Group(),candidate:InstancedMesh[]=[];
 // The arch owns these exact local longitudinal stations. Do not capture the
 // nearby unlit cable mounts centred at z=13.0 or any floor inlays.
 const offsets=[-.22,-.17,0,.17,.22],expectedCounts={rock:10,wood:3,iron:23};
 root.name='original-mine-r30-first-frame-visual-only';
 const matrix=new Matrix4(),color=new Color(),counts:Record<string,number>={};
 try{
  if(!owner.frames.includes(frameZ))throw Error('authored first gallery frame absent');
  for(const child of owner.group.children){
   if(!(child instanceof InstancedMesh)||!child.name.endsWith('/0'))continue;
   const [,family]=child.name.split('/');
   const rows=owner.parts.filter(p=>p.family===family&&p.z>=0&&p.z<28);
   if(rows.length!==child.count)throw Error('original instancing order changed');
   const selected=rows.flatMap((part,i)=>{
    const foot=layout.queryPassage(0,part.z,.27,1.8,'open');
    return foot&&offsets.some(d=>Math.abs(part.z-(frameZ+d))<1e-8)&&part.y>foot.floor+.05?[i]:[];
   });
   if(!selected.length)continue;
   const clone=new InstancedMesh(child.geometry,child.material,selected.length);
   clone.name=child.name+'/first-frame-v';counts[family!]=selected.length;
   selected.forEach((index,i)=>{
    child.getMatrixAt(index,matrix);clone.setMatrixAt(i,matrix);
    child.getColorAt(index,color);clone.setColorAt(i,color);
   });
   clone.computeBoundingSphere();root.add(clone);candidate.push(clone);
  }
  if(candidate.length!==3||Object.entries(expectedCounts).some(([f,n])=>counts[f]!==n))throw Error('unexpected first gallery cohort');
  const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true}) as ArrayBuffer;
  const b=new Uint8Array(glb),n=new DataView(glb).getUint32(12,true);
  const j=JSON.parse(new TextDecoder().decode(b.subarray(20,20+n)));
  const batches=j.nodes.filter((v:any)=>v.extensions?.EXT_mesh_gpu_instancing),view=new DataView(glb);
  if(batches.length!==candidate.length)throw Error('authored instance groups were not retained');
  const rows=(index:number,width:number,count:number)=>{
   const a=j.accessors[index],v=j.bufferViews[a?.bufferView],stride=v?.byteStride??4*width;
   if(a?.componentType!==5126||a.count!==count||a.type!=='VEC'+width||a.sparse||a.normalized||!v||
    stride<4*width||(a.byteOffset??0)+(count-1)*stride+4*width>v.byteLength)throw Error('invalid first-frame accessor');
   const start=28+n+(v.byteOffset??0)+(a.byteOffset??0);
   return Array.from({length:count},(_,i)=>Array.from({length:width},(_,c)=>view.getFloat32(start+i*stride+c*4,true)));
  };
  const p=new Vector3(),q=new Quaternion(),s=new Vector3(),decoded=new Matrix4();
  const families=batches.map((node:any)=>{
   const original=candidate.find(c=>c.name===node.name);
   if(!original)throw Error('export changed selected owner name');
   const a=node.extensions.EXT_mesh_gpu_instancing.attributes,count=original.count;
   const position=rows(a.TRANSLATION,3,count),rotation=rows(a.ROTATION,4,count),scale=rows(a.SCALE,3,count),rgb=rows(a._COLOR_0,3,count);
   for(let i=0;i<count;i++){
    original.getMatrixAt(i,matrix);original.getColorAt(i,color);
    decoded.compose(p.fromArray(position[i]!),q.fromArray(rotation[i]!),s.fromArray(scale[i]!));
    if(decoded.elements.some((v,c)=>!Number.isFinite(v)||Math.abs(v-matrix.elements[c]!)>2e-6)||
     ![color.r,color.g,color.b].every((v,c)=>v===rgb[i]![c]))throw Error('export changed an original instance matrix or color');
   }
   return {node:node.name,count,sourceMatrixChannels:count*16,sourceColorChannels:count*3};
  });
  let binary='';for(let i=0;i<b.length;i+=32768)binary+=String.fromCharCode(...b.subarray(i,i+32768));
  return {base64:btoa(binary),kind:'diagnostic-v-only',authority:'none',defaultMount:false,frameZ,counts,
   localFrame:'original-mine-cut',scope:'first frame and rivets, not floor inlays or later gallery',families};
 }finally{for(const x of candidate)x.dispose();owner.dispose();}
}
Object.assign(window,{captureFirstFrame});
