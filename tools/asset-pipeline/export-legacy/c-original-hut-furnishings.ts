/** Browser-side origin export: the existing 3.6 mesh, canvas painters and lamp.
 * No redraw or new coordinates. Prepare the binary in Chromium, then pin bytes
 * separately; running on a different host may choose a different CJK font. */
import { Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createMainSummitHutFurnishings } from '../../voxel-tavern/town-blockout/main-summit-hut-furnishings';

export async function exportOriginalHutFurnishings(){
 const original=createMainSummitHutFurnishings(),root=new Group();
 root.name='original-summit-hut-furnishings';root.position.set(-62.5,-800,1014);
 const dispose: {dispose():void}[] = [];
 const palette=new Map<MeshLambertMaterial,MeshStandardMaterial>();
 const material=(v:Mesh['material'])=>{
  if(Array.isArray(v))throw Error('unexpected material groups in original hut');
  if(!(v instanceof MeshLambertMaterial))return v;
  let into=palette.get(v);
  if(!into){into=new MeshStandardMaterial({color:v.color,map:v.map,roughness:1,metalness:0});palette.set(v,into);dispose.push(into);}
  return into;
 };
 try{
  for(const child of original.group.children){
   if(child instanceof InstancedMesh){
    const matrices=new Matrix4(),geometries=[];
    for(let i=0;i<child.count;i++){
     child.getMatrixAt(i,matrices);
     geometries.push(child.geometry.clone().applyMatrix4(matrices));
    }
    const merged=mergeGeometries(geometries,false);
    for(const g of geometries)g.dispose();
    if(!merged)throw Error('cannot export authored furniture batch '+child.name);
    dispose.push(merged);
    const mesh=new Mesh(merged,material(child.material));mesh.name=child.name;
    mesh.position.copy(child.position);mesh.quaternion.copy(child.quaternion);mesh.scale.copy(child.scale);
    root.add(mesh);
   }else if(child instanceof Mesh){
    const mesh=child.clone();mesh.material=material(child.material);root.add(mesh);
   }else root.add(child.clone());
  }
  for(const name of ['hut-bed-frame','stove-firebox','summit-logbook-pages','survey-station-m7-face','hut-interior-lamp']){
   if(!root.getObjectByName(name))throw Error('original furnishing missing: '+name);
  }
  const data=await new GLTFExporter().parseAsync(root,{binary:true,trs:true});
  if(!(data instanceof ArrayBuffer))throw Error('expected original binary furniture');
  return data;
 }finally{for(const item of dispose)item.dispose();original.dispose();}
}
