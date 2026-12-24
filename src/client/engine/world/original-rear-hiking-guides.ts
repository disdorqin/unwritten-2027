import {CULLFACE_NONE,Entity,Mesh,MeshInstance,StandardMaterial,type Application} from 'playcanvas';
import type {Mesh as OldMesh} from 'three';
import {hikingWaypoints} from '../../../../tools/voxel-tavern/town-blockout/town-a32-summit-hiking';
import {mountHikingGuides} from '../../../../tools/voxel-tavern/town-blockout/town-a32-summit-hiking-guides';
import type {SupportIndex} from '../physics/support';

const anchor={east:300,north:676};
/** The original chevrons are paint on mounted source S, never an extra floor.
 * Carry/spacing, orientation and per-vertex clearance stay in the 3.6 owner. */
export function originalRearHikingMesh(support:SupportIndex,near:{east:number;north:number},mounted:(e:number,n:number,h:number)=>boolean){
 const sample=(e:number,n:number)=>{
  const east=e+anchor.east,north=n+anchor.north;
  if(Math.hypot(east-near.east,north-near.north)>120)return;
  const hit=support.query({east,north,heightH:900,maxDrop:1000,domainId:'summit'});
  if(!hit||!mounted(east,north,hit.topH))return;
  return hit.topH;
 };
 const authored=mountHikingGuides({supportAt:sample,surfaceAt:sample,blocked:(e,n,h,r,b)=>
  support.bodyBlocked({east:e+anchor.east,north:n+anchor.north,standH:h,supportHeight:h,radius:r??.27,bodyHeight:b??1.8,domainId:'summit'})},hikingWaypoints);
 try{
  const positions:number[]=[],normals:number[]=[];
  for(const child of authored.group.children){
   const g=(child as OldMesh).geometry;
   for(const p of g.attributes.position!.array)positions.push(p);
   for(const n of g.attributes.normal!.array)normals.push(n);
  }
  return {positions,normals,markers:authored.markers};
 }finally{authored.dispose();}
}
export function createOriginalRearHikingGuides(app:Application,support:SupportIndex){
 let bundle:{root:Entity;mesh:Mesh;material:StandardMaterial}|undefined;
 let last:{east:number;north:number;surfaces:number;blockers:number}|undefined;
 function clear(){if(bundle){bundle.root.destroy();bundle.mesh.destroy();bundle.material.destroy();bundle=undefined;}last=undefined;}
 function update(foot:{east:number;north:number},active:boolean,mounted:(e:number,n:number,h:number)=>boolean){
  if(!active){if(bundle||last)clear();return;}
  const {analyticSurfaces:surfaces,blockers}=support.diagnostics;
  if(last?.surfaces===surfaces&&last.blockers===blockers&&Math.hypot(last.east-foot.east,last.north-foot.north)<12)return;
  last={...foot,surfaces,blockers};
  const data=originalRearHikingMesh(support,foot,mounted);
  if(!data.markers){if(bundle)bundle.root.enabled=false;return;}
  if(!bundle){
   const mesh=new Mesh(app.graphicsDevice),material=new StandardMaterial(),root=new Entity('original-rear-hiking-guides');
   material.diffuse.fromString('#efbc6a');material.emissive.fromString('#89521e');material.emissiveIntensity=.30;
   material.useSkybox=false;material.cull=CULLFACE_NONE;material.gloss=.1;material.update();
   root.setPosition(anchor.east,0,-anchor.north);
   mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.update();
   root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],castShadows:false});
   app.root.addChild(root);bundle={root,mesh,material};
  }else{bundle.mesh.setPositions(data.positions);bundle.mesh.setNormals(data.normals);bundle.mesh.update();}
  bundle.root.enabled=true;
 }
 return {update,dispose:clear};
}
