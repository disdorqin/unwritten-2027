/** Capture exactly the original detached B/C joined return-shaft source.
 * Never mount into a production host. Preserve embedded texture pixels and
 * separate the two replacement surfaces from additive shaft geometry. */
import {Group,Mesh,Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../voxel-tavern/town-blockout/underground-domain-host';
import {mountR30ReturnShaftTrial} from '../../voxel-tavern/town-blockout/town-c-r30-return-shaft-trial';
async function captureReturnShaft(){
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();
 const host=mountUndergroundDomainHost({parent,road});
 if(host.kind!=='ready')throw Error('original mine host not ready');
 const rock=host.mounted.group.getObjectByName('underground-mine-rock') as Mesh;
 const t=mountR30ReturnShaftTrial({road,mineRock:rock});
 try{
  t.root.updateMatrixWorld(true);
  t.cage.name='return-rigid-cage';
  t.cage.children.filter(n=>n.type==='Group').forEach((n,k)=>{n.name='return-moving-gate-'+k});
  const outputs=[];
  const mineRoom=t.room.group;
  const sources=[{id:'surface-cut',nodes:[t.ground]},{id:'mine-cut',nodes:[t.mine]},{id:'receiving-room',nodes:[mineRoom]},{id:'shaft-headframe',nodes:[t.shaft,t.top.group]}];
  for(const {id,nodes} of sources){
   const out=new Group();out.name='original-return-'+id;
   for(const n of nodes){
    n.updateWorldMatrix(true,true);
    const clone=n.clone(true);clone.matrixAutoUpdate=false;clone.matrix.copy(n.matrixWorld);out.add(clone);
   }
   let meshes=0,instances=0;out.traverse((n:any)=>{n.userData={};if(n.isMesh)meshes++;if(n.isInstancedMesh)instances+=n.count});
   out.updateMatrixWorld(true);
   const b=new Box3().setFromObject(out);
   const glb=await new GLTFExporter().parseAsync(out,{binary:true,onlyVisible:false}) as ArrayBuffer;
   const bytes=new Uint8Array(glb);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   outputs.push({id,base64:btoa(binary),meshes,instances,bounds:{min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]}});
  }
  const sourceSamples=[];
  for(const direction of ['up','down'] as const)for(let k=0;k<=250;k++){
   const result=t.present(direction,k/250);sourceSamples.push({direction,progress:k/250,height:result.height,hatch:t.hatch.visible,guard:t.guard.visible,gates:t.cage.children.filter(n=>n.type==='Group').map(n=>n.visible),arrived:result.arrived});
  }
  return {outputs,axis:t.top.survey.axis,bottom:t.room.survey.world,yaw:t.top.survey.yaw,span:t.span,upper:t.top.survey.approach,lower:t.room.survey.call,removedSurface:t.surfaceCut.removed,removedWall:t.mineCut.removed,worldBoxes:t.top.worldBoxes,sourceSamples};
 }finally{t.dispose();host.mounted.dispose();assembly.dispose()}
}
Object.assign(window,{captureReturnShaft});
