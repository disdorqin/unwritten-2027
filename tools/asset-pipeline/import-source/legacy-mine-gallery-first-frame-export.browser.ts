/** Diagnostic V only. Export the verified first R30 crossbeam cohort from the
 * real A builder, leaving all low sleepers/rail parts and later frames out.
 * No helper mounts this in the game until same-foot visual/physics review. */
import {Color,Group,InstancedMesh,Matrix4} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mountR30MainGallery} from '../../voxel-tavern/town-blockout/town-c-r30-main-gallery';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout';

async function captureFirstFrame(){
 const layout=createUndergroundMineLayout(undergroundMineSpec),owner=mountR30MainGallery(new Group(),layout);
 const frameZ=13.2,root=new Group(),candidate:InstancedMesh[]=[];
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
    return foot&&Math.abs(part.z-frameZ)<=.23&&part.y>foot.floor+.05?[i]:[];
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
  if(candidate.length!==3)throw Error('unexpected first gallery cohort');
  const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true}) as ArrayBuffer;
  const b=new Uint8Array(glb),n=new DataView(glb).getUint32(12,true);
  const j=JSON.parse(new TextDecoder().decode(b.subarray(20,20+n)));
  const batches=j.nodes.filter((v:any)=>v.extensions?.EXT_mesh_gpu_instancing);
  if(batches.length!==3||batches.some((v:any)=>{
   const a=v.extensions.EXT_mesh_gpu_instancing.attributes;
   return a._COLOR_0===undefined||j.accessors[a._COLOR_0].count!==j.accessors[a.TRANSLATION].count;
  }))throw Error('exact author colors were not retained');
  let binary='';for(let i=0;i<b.length;i+=32768)binary+=String.fromCharCode(...b.subarray(i,i+32768));
  return {base64:btoa(binary),kind:'diagnostic-v-only',authority:'none',defaultMount:false,frameZ,counts,
   localFrame:'original-mine-cut',scope:'first frame and rivets, not floor inlays or later gallery'};
 }finally{for(const x of candidate)x.dispose();owner.dispose();}
}
Object.assign(window,{captureFirstFrame});
