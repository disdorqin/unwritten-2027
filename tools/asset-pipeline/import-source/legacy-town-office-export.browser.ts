import {Box3,Group,InstancedMesh,Mesh,Matrix4,PointLight,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {buildTownOfficeLandmark,STAR_RING_SOCKETS} from '../../voxel-tavern/town-blockout/landmark-town-office';
import {readWalkGeometry} from '../../voxel-tavern/town-blockout/landmark-kit';
import {layout} from '../../voxel-tavern/town-blockout/terrain';
import {townOfficeCellar,cellarToWorld,officeCellarSteps} from '../../../src/shared/town-office-cellar';
async function captureOffice(){
 const plot=layout.plots.find(p=>p.id==='town-office')!;
 if(JSON.stringify(plot.origin)!=='[190,227,12]')throw Error('office origin changed');
 const model=buildTownOfficeLandmark(plot),root=new Group();root.name='original-town-office';root.add(model);model.position.set(plot.origin[0],plot.origin[2],-plot.origin[1]);root.updateMatrixWorld(true);
 const raw=readWalkGeometry(model),world=(b:{min:number[];max:number[]})=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
 const floors=raw.floors.map(world),colliders=raw.colliders.map(world);
 const batches:{name:string;count:number;matrices:number[][]}[]=[],meshes:string[]=[],lights:{position:number[];intensity:number;distance:number;color:number[]}[]=[];
 model.traverse(o=>{const m=o as InstancedMesh;if(m.isInstancedMesh){if(m.instanceColor)throw Error('unreviewed office instance color');const mat=new Matrix4(),matrices=[];for(let i=0;i<m.count;i++){m.getMatrixAt(i,mat);matrices.push([...mat.elements])}batches.push({name:m.name,count:m.count,matrices})}else if((o as Mesh).isMesh)meshes.push(o.name);
 if((o as PointLight).isPointLight){const l=o as PointLight,v=l.getWorldPosition(new Vector3());lights.push({position:[v.x,-v.z,v.y],intensity:l.intensity,distance:l.distance,color:l.color.toArray()})}});
 const b=new Box3().setFromObject(root),bounds={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};
 const socketPoints=STAR_RING_SOCKETS.map(([x,y,z])=>cellarToWorld({x,y,z}));
 const cellar={guide:cellarToWorld(townOfficeCellar.guide),stand:cellarToWorld(townOfficeCellar.stand),stone:cellarToWorld(townOfficeCellar.stone),steps:officeCellarSteps().map(s=>cellarToWorld({x:s.x,y:s.top,z:s.z}))};
 const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:false}) as ArrayBuffer;
 const bytes=new Uint8Array(glb);let bin='';for(let i=0;i<bytes.length;i+=32768)bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return {base64:btoa(bin),floors,colliders,bounds,batches,meshes,lights,socketPoints,cellar};
}
Object.assign(window,{captureOffice});
