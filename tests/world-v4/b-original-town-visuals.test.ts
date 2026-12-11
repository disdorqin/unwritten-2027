import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Group,Matrix4,InstancedMesh,Mesh} from 'three';
import {attachTowerTime,updateTowerTime} from '../../tools/voxel-tavern/town-blockout/clocktower-face';
import {towerTime} from '../../tools/voxel-tavern/town-blockout/town-clocktower-time';
import {buildPostLandmark} from '../../tools/voxel-tavern/town-blockout/landmark-post';
import {layout} from '../../tools/voxel-tavern/town-blockout/terrain';
import {originalClockHands,originalClockBoard,writeClockMatrices} from '../../src/client/engine/world/original-town-clock-face';
import {originalPostPlaques,paintOriginalPostPlaque,originalPostPlaqueGeometry} from '../../src/client/engine/world/original-town-post-plaques';

test('exact original clock matrices at 24 ordinary hours and ceremony countdown; interleaved RGB preserved',()=>{
 const source=new Group();attachTowerTime(source,78.53125,58.5,5.5);
 const hands=source.getObjectByName('钟楼随时针') as InstancedMesh,board=source.getObjectByName('钟楼像素时刻牌') as InstancedMesh;
 const m=new Matrix4();
 let compared=0;
 for(let hour=0;hour<24;hour++){
  const epoch=Date.UTC(2026,11,11,hour,37,51);
  for(const [countdown,climax] of [[null,false],[1090,false],[0,true]] as const){
   updateTowerTime(source,epoch,countdown,climax);const reading=towerTime(epoch,countdown,climax);
   for(const [old,values] of [[hands,originalClockHands(reading.hour,reading.minute)],[board,originalClockBoard(reading.plate)]] as const){
    for(let i=0;i<old.count;i++){old.getMatrixAt(i,m);for(let k=0;k<16;k++)assert.ok(Math.abs(m.elements[k]!-values[i*16+k]!)<2e-5,`${hour}/${i}/${k}`);compared++;}
    const rgb=new Float32Array(old.count*20).fill(.123);writeClockMatrices(rgb,{stride:20,offsets:[0,4,8,12]},values);
    for(let i=0;i<old.count;i++){assert.deepEqual(rgb.slice(i*20,i*20+16),values.slice(i*16,i*16+16));for(let k=16;k<20;k++)assert.equal(rgb[i*20+k],Math.fround(.123));}
   }
  }
 }
 assert.equal(compared,19872);
});
test('original post plaque drawing and geometry match two real builder planes',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'document');
 type CanvasRecord={width:number;height:number;calls:unknown[];getContext:()=>unknown};
 const canvases:CanvasRecord[]=[];
 const makeCanvas=()=>{
  const calls:unknown[]=[];
  const ctx=new Proxy({}, {set(_o,k,v){calls.push([k,v]);return true;},get(_o,k){return (...v:unknown[])=>calls.push([k,...v]);}});
  const canvas={width:0,height:0,calls,getContext:()=>ctx};canvases.push(canvas);return canvas;
 };
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>makeCanvas()}});
 try{
  const plot=layout.plots.find(p=>p.id==='post-office')!;
  const root=buildPostLandmark(plot);
  const planes=root.children.filter(n=>(n as Mesh).isMesh&&(n as Mesh).geometry.type==='PlaneGeometry') as Mesh[];
  assert.equal(planes.length,2);
  const sourceCanvases=canvases.slice();
  for(let i=0;i<2;i++){
   const p=originalPostPlaques[i]!,plane=planes[i]!;
   const canvas=makeCanvas();paintOriginalPostPlaque(canvas as unknown as HTMLCanvasElement,p.text);
   assert.deepEqual(canvas.calls,sourceCanvases[i]!.calls);
   assert.equal(canvas.width,sourceCanvases[i]!.width);assert.equal(canvas.height,sourceCanvases[i]!.height);
   assert.deepEqual(plane.position.toArray(),[p.x,p.y,p.z]);
   const geo=originalPostPlaqueGeometry(p),box=plane.geometry;box.computeBoundingBox();
   const bounds=box.boundingBox!;
   assert.ok(Math.abs(geo.positions[0]!-bounds.min.x)<1e-6);assert.ok(Math.abs(geo.positions[1]!-bounds.min.y)<1e-6);
   assert.deepEqual([...geo.uvs],[0,1,1,1,1,0,0,0]);
  }
 }finally{if(old)Object.defineProperty(globalThis,'document',old);else Reflect.deleteProperty(globalThis,'document');}
});
test('current raw street GLB has the two clock batches but lacks canvas textures; exact original node counts',()=>{
 const b=readFileSync('assets-source/world-v4/legacy/glb/uw.town.town-street.original-town-walk.01.glb');
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
 assert.equal(j.images?.length??0,0);
 for(const [n,count] of [['钟楼随时针',182],['钟楼像素时刻牌',94]] as const){
  const x=j.nodes.find((x:any)=>x.name===n),attrs=x.extensions.EXT_mesh_gpu_instancing.attributes;
  assert.equal(j.accessors[attrs.TRANSLATION].count,count);
 }
 assert.equal(j.nodes.filter((n:any)=>n.name==='post-office').length,1);
});
