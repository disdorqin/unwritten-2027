import {Box3,Group,InstancedMesh,Mesh,Matrix4,Color,MeshLambertMaterial,MeshBasicMaterial} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {buildRailwayStation} from '../../voxel-tavern/town-blockout/landmark-station';
import {readWalkGeometry} from '../../voxel-tavern/town-blockout/landmark-kit';
import {extensionPlots} from '../../voxel-tavern/town-blockout/town-extension';

async function captureRailwayHall(){
 const plot=extensionPlots.find(p=>p.id==='railway-station')!;
 const model=buildRailwayStation(),root=new Group();
 root.name='original-railway-hall';root.add(model);
 model.position.set(plot.origin[0],plot.origin[2],-plot.origin[1]);root.updateMatrixWorld(true);
 const raw=readWalkGeometry(model),world=(b:{min:number[];max:number[]})=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
 if(raw.ramps.length)throw Error('unexpected hall ramps');
 // glTF instanced custom color/emission attributes are not portable. Split
 // existing source instances by their actual color and emission mask, keeping
 // their matrices, geometry and parent transform. No geometry approximation.
 const instances:InstancedMesh[]=[];
 model.traverse(o=>{if((o as InstancedMesh).isInstancedMesh)instances.push(o as InstancedMesh)});
 let sourceInstances=0,batches=0;
 for(const m of instances){
  const parent=m.parent;if(!parent)throw Error('unparented instance');
  const mask=m.geometry.getAttribute('landmarkEmission'),groups=new Map<string,{color:Color;emissive:boolean;indices:number[]}>();
  if(Array.isArray(m.material))throw Error('unexpected multi-material station instance');
  for(let i=0;i<m.count;i++){
   const color=new Color(0xffffff);if(m.instanceColor)m.getColorAt(i,color);
   const emissive=mask?mask.getX(i)>.5:(m.material as MeshBasicMaterial).isMeshBasicMaterial===true;
   const key=color.toArray().join(',')+'/'+emissive;
   const bucket=groups.get(key)??{color,emissive,indices:[]};bucket.indices.push(i);groups.set(key,bucket);
  }
  const geometry=m.geometry.clone();geometry.deleteAttribute('landmarkEmission');
  for(const g of groups.values()){
   const base=(m.material as MeshLambertMaterial).color??new Color(0xffffff),color=g.color.clone().multiply(base);
   const mat=g.emissive?new MeshBasicMaterial({color}):new MeshLambertMaterial({color});
   const mesh=new InstancedMesh(geometry,mat,g.indices.length),matrix=new Matrix4();
   mesh.name='hall-batch-'+batches++;mesh.position.copy(m.position);mesh.quaternion.copy(m.quaternion);mesh.scale.copy(m.scale);mesh.visible=m.visible;
   g.indices.forEach((i,j)=>{m.getMatrixAt(i,matrix);mesh.setMatrixAt(j,matrix)});
   mesh.computeBoundingBox();mesh.computeBoundingSphere();parent.add(mesh);sourceInstances+=g.indices.length;
  }
  parent.remove(m);
 }
 root.traverse(o=>{o.userData={};});
 root.updateMatrixWorld(true);
 const b=new Box3().setFromObject(root),bounds={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};
 const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true}) as ArrayBuffer;
 const bytes=new Uint8Array(glb);let bin='';for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return {base64:btoa(bin),bounds,floors:raw.floors.map(world),colliders:raw.colliders.map(world),sourceInstances,batches,placement:plot.origin};
}
Object.assign(window,{captureRailwayHall});
