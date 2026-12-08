/** Fixed old first-fall V capture. The actual bowl is already cut, and its
 * separate sealed cover remains the sole dynamic mouth owner. */
import {Group,Box3,PointLight} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road';
import {buildCraterRailExtension} from '../../voxel-tavern/town-blockout/town-crater-rail-extension';
import {mountUndergroundDomainHost} from '../../voxel-tavern/town-blockout/underground-domain-host';
async function captureFirstShaft(){
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const rail=buildCraterRailExtension(grid,road),assembly=port.attach(road,rail),parent=new Group();parent.add(road.group,rail.group);
 const host=mountUndergroundDomainHost({parent,road});if(host.kind!=='ready')throw Error('old mine not ready');
 const first=host.firstShaft,ride=host.mounted.shaftRide;if(!first||!ride)throw Error('original shaft missing');
 try{
  const cover=road.group.getObjectByName('meteor-crater-sealed-well'),winch=road.group.getObjectByName('za31-crater-freestanding-winch'),water=host.mounted.group.getObjectByName('underground-mine-water'),rail=host.mounted.group.getObjectByName('underground-mine-rail'),wreck=host.mounted.group.getObjectByName('r30-fallen-cage-wreck');
  if(!cover||!winch||!water||!rail||!wreck)throw Error('original first shaft V missing');
  const lamp=ride.cabinFrame.children.find(n=>n.type==='PointLight') as PointLight;if(!lamp)throw Error('original lamp missing');lamp.name='r30-cage-emergency-lamp';
  first.sync(false);ride.sample({id:1,first:true,departedAt:0,travelMs:25000,direction:'down'},0);
  const outputs=[];
  for(const {id,nodes} of [{id:'sealed-cover',nodes:[cover]},{id:'winch',nodes:[winch]},{id:'first-bore-cage',nodes:[ride.root]},{id:'pool-rail-wreck',nodes:[water,rail,wreck]}]){
   const out=new Group();out.name='original-first-'+id;
   for(const n of nodes){n.updateWorldMatrix(true,true);const clone=n.clone(true);clone.matrixAutoUpdate=false;clone.matrix.copy(n.matrixWorld);out.add(clone)}
   let meshes=0,instances=0;out.traverse((n:any)=>{n.userData={};if(n.isMesh)meshes++;if(n.isInstancedMesh)instances+=n.count});
   out.updateMatrixWorld(true);const b=new Box3().setFromObject(out);
   const glb=await new GLTFExporter().parseAsync(out,{binary:true,onlyVisible:false}) as ArrayBuffer;
   const bytes=new Uint8Array(glb);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   outputs.push({id,base64:btoa(binary),meshes,instances,bounds:{min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]}});
  }
  const samples=[];
  for(const first of [true,false])for(let k=0;k<=250;k++){
   const p=ride.sample({id:1,first,departedAt:0,travelMs:25000,direction:'down'},k*100);if(!p)throw Error('old sample absent');
   samples.push({first,progress:k/250,eye:p.eye,blackout:p.blackout,visible:ride.root.visible,cagePosition:ride.cage.position.toArray(),cageRotation:ride.cage.rotation.z,ropeVisible:ride.rope.visible,ropePosition:ride.rope.position.toArray(),ropeQuaternion:ride.rope.quaternion.toArray(),ropeScale:ride.rope.scale.toArray(),doorAngles:ride.doors.map(n=>n.rotation.y),lampIntensity:lamp.intensity,lampVisible:lamp.visible});
  }
  const roofY=ride.cage.position.y,bed=host.passageAt(first.pool.east,first.pool.north);if(!bed||bed.zone!=='pool')throw Error('old pool not certified');
  return {outputs,samples,geometry:{shaft:first.shaft,winch:first.winch,pool:first.pool,depthLine:first.depthLine,ringRadius:first.ringRadius,approaches:first.approaches,roofY,bed}};
 }finally{host.mounted.dispose();assembly.dispose()}
}
Object.assign(window,{captureFirstShaft});
