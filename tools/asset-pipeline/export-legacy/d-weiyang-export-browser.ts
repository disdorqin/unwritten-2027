// Dedicated Vite module resolving the original exporter imports in browser.
export {Group,Box3} from 'three';
export {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {Mesh,type Group,type BufferGeometry,type Material,type Object3D} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Static source-only batching. Preserve transparent order, existing GPU
 * instances, line primitives, textures and vertex attributes. Ordinary
 * opaque leaf meshes with the same exact material are merged in world space. */
export function batchOriginalRoom(root:Group){
 root.updateMatrixWorld(true);
 const visible=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
 const groups=new Map<string,{material:Material;meshes:Mesh[]}>();
 const stats=()=>{
  let draws=0,triangles=0;
  root.traverse(o=>{
   const m=o as Mesh;if(!visible(o)||!m.isMesh)return;
   draws++;
   triangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3*((m as any).isInstancedMesh?(m as any).count:1);
  });return {draws,triangles};
 };
 const before=stats();
 root.traverse(o=>{
  const m=o as Mesh;
  if(!m.isMesh||!visible(o)||m.children.length||(m as any).isInstancedMesh||(m as any).isSkinnedMesh||
   Array.isArray(m.material)||m.material.transparent||m.geometry.morphAttributes.position?.length||
   m.matrixWorld.determinant()<=0||m.geometry.drawRange.start!==0||
   m.geometry.drawRange.count<(m.geometry.index?.count??m.geometry.attributes.position.count))return;
  const g=m.geometry,attrs=Object.entries(g.attributes).sort(([a],[b])=>a.localeCompare(b));
  if(attrs.some(([,v])=>v.isInterleavedBufferAttribute))return;
  const key=m.material.uuid+':'+(g.index?'i':'n')+':'+attrs.map(([k,v])=>[k,v.itemSize,v.normalized,v.array.constructor.name].join('/')).join(',');
  const group=groups.get(key)??{material:m.material,meshes:[]};
  group.meshes.push(m);groups.set(key,group);
 });
 const owned:BufferGeometry[]=[];
 let batches=0;
 for(const {material,meshes} of groups.values()){
  if(meshes.length<2)continue;
  const transformed=meshes.map(m=>m.geometry.clone().applyMatrix4(m.matrixWorld));
  const joined=mergeGeometries(transformed,false);
  transformed.forEach(g=>g.dispose());
  if(!joined)throw Error('Original Weiyang static merge failed');
  joined.computeBoundingBox();joined.computeBoundingSphere();
  const merged=new Mesh(joined,material);merged.name='original-static-batch-'+(++batches);
  meshes.forEach(m=>m.removeFromParent());root.add(merged);owned.push(joined);
 }
 const after=stats();
 if(before.triangles!==after.triangles)throw Error('Original Weiyang batching changed triangle count');
 return {before,after,batches,dispose(){owned.forEach(g=>g.dispose())}};
}
