/** Source-preserving capture: original R30 corridor builder and materials,
 * not the separately reviewed R4 ramp geometry. No admission or live mutation. */
import {Group,Mesh,InstancedMesh,Matrix4,Vector3,Box3,Color,Material} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {r30DepthLinks} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {mountR30DepthCorridor} from '../../voxel-tavern/town-blockout/town-c-r30-depth-corridor';
async function captureOriginalCorridors(){
 const outputs=[];
 for(const link of r30DepthLinks){
  const parent=new Group(),result=mountR30DepthCorridor(parent,link,()=>true);
  if(result.kind!=='ready')throw Error('original corridor builder unavailable');
  try{
   parent.updateMatrixWorld(true);
   const meshes:{name:string;instances:number;trianglesWorldENH:number[][][]}[]=[];
   result.group.traverse(o=>{
    const mesh=o as Mesh;if(!mesh.isMesh)return;
    const inst=mesh as InstancedMesh,pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index,count=inst.isInstancedMesh?inst.count:1,triangles:number[][][]=[];
    for(let i=0;i<count;i++){
     const m=new Matrix4();if(inst.isInstancedMesh)inst.getMatrixAt(i,m);m.premultiply(mesh.matrixWorld);
     for(let k=0;k<(idx?.count??pos.count);k+=3){
      triangles.push([0,1,2].map(j=>{const v=new Vector3().fromBufferAttribute(pos,idx?idx.getX(k+j):k+j).applyMatrix4(m);return [v.x,-v.z,v.y]}));
     }
    }
    meshes.push({name:mesh.name,instances:count,trianglesWorldENH:triangles});
   });
   const root=new Group();root.name='original-r30-'+link.id;
   // PC 2.24.3 consumes instancing TRS but ignores _COLOR_0. Split the
   // original instances by exact color and multiply the original material.
   // Preserve all source matrices/meshes/texture references without that extension.
   const materials:Material[]=[],batches:InstancedMesh[]=[],colors:{source:string;name:string;color:number[];count:number}[]=[];
   result.group.traverse(o=>{
    const m=o as Mesh;if(!m.isMesh)return;
    const src=m as InstancedMesh;
    if(!src.isInstancedMesh){const clone=m.clone();clone.matrixAutoUpdate=false;clone.matrix.copy(m.matrixWorld);root.add(clone);return}
    if(Array.isArray(src.material)||!('color' in src.material))throw Error('unsupported source material');
    const mat=src.material as Material&{color:Color},byColor=new Map<string,{color:Color;ids:number[]}>();
    for(let i=0;i<src.count;i++){
     const c=new Color(1,1,1);if(src.instanceColor)src.getColorAt(i,c);
     const key=JSON.stringify(c.toArray()),v=byColor.get(key)??{color:c,ids:[]};v.ids.push(i);byColor.set(key,v);
    }
    let n=0;
    for(const {color,ids} of byColor.values()){
     const cloneMat=mat.clone() as Material&{color:Color};cloneMat.color.multiply(color);materials.push(cloneMat);
     const batch=new InstancedMesh(src.geometry,cloneMat,ids.length);batch.name=src.name+'/color-'+n++;
     const matrix=new Matrix4();ids.forEach((id,k)=>{src.getMatrixAt(id,matrix);batch.setMatrixAt(k,matrix)});
     batch.matrixAutoUpdate=false;batch.matrix.copy(src.matrixWorld);root.add(batch);batches.push(batch);
     colors.push({source:src.name,name:batch.name,color:cloneMat.color.toArray(),count:ids.length});
    }
   });
   root.traverse(n=>{n.userData={}});root.updateMatrixWorld(true);
   const b=new Box3().setFromObject(root),bounds={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};
   let glb:ArrayBuffer;try{glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:false}) as ArrayBuffer}finally{for(const b of batches)b.dispose();for(const m of materials)m.dispose()}
   const bytes=new Uint8Array(glb);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   outputs.push({id:link.id,base64:btoa(binary),bounds,meshes,colors,parameters:link});
  }finally{result.dispose()}
 }
 return outputs;
}
Object.assign(window,{captureOriginalCorridors});
