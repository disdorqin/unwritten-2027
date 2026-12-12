import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Group,BoxGeometry,Matrix4,InstancedMesh} from 'three';
import {Application,NullGraphicsDevice,Entity,MeshInstance,StandardMaterial,createBox,Vec3} from 'playcanvas';
import {mountFirstMineDeepWorks} from '../../tools/voxel-tavern/town-blockout/town-c-first-mine-deep-works';
import {originalDeepWorkParts,originalDeepWorkPixels,originalDeepWorkFamilies,originalDeepWorkBox} from '../../src/client/engine/world/original-first-mine-deep-works-data';
import {createOriginalFirstMineDeepWorksArt,originalMineCutRoot,originalMineCutMatrix} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {createUndergroundMineLayout} from '../../src/shared/underground-mine-layout';
import {firstMineDeepWorks} from '../../src/shared/town-c-first-mine-deep-works';
import {firstMineShallowWorks} from '../../src/shared/town-c-first-mine-shallow-works';
import {spec} from '../../src/client/engine/physics/original-mine-return-link';
import {originalMineFrontier} from '../../src/client/engine/physics/original-mine-frontier';
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
test('all 4565 original props and eight 16x16 material maps are exact source data',()=>{
 const source=mountFirstMineDeepWorks(new Group() as never,true);
 try{
  const parts=originalDeepWorkParts();assert.equal(parts.length,4565);
  assert.deepEqual(parts,source.parts);
  const geo=new BoxGeometry();
  assert.deepEqual(originalDeepWorkBox.positions,[...geo.attributes.position.array]);
  assert.deepEqual(originalDeepWorkBox.normals,[...geo.attributes.normal.array]);
  assert.deepEqual(originalDeepWorkBox.uvs,[...geo.attributes.uv.array]);
  assert.deepEqual(originalDeepWorkBox.indices,[...geo.index!.array]);
  const matrix=new Matrix4(),hashes:string[]=[];
  for(const [i,k] of originalDeepWorkFamilies.entries()){
   const m=source.group.children[i] as unknown as InstancedMesh,rows=parts.filter(p=>p.k===k);
   assert.equal(m.count,rows.length);
   const texture=(m.material as any).map;assert.equal(texture.flipY,false);
   const pixels=originalDeepWorkPixels(k);assert.deepEqual(pixels,texture.image.data);
   hashes.push(hash(pixels));
   for(const [j,p] of rows.entries()){m.getMatrixAt(j,matrix);assert.deepEqual([...matrix.elements],[p.w,0,0,0,0,p.h,0,0,0,0,p.d,0,p.x,p.y,p.z,1].map(Math.fround));}
  }
  console.log('B_ORIGINAL_DEEP_WORKS '+JSON.stringify({parts:parts.length,draws:8,textureBytes:8192,hashes}));
 }finally{source.dispose();}
});
test('pinned original shell really contains the whole mine and native layout retains all fixture blockers',()=>{
 const p='public/models/world-v4/legacy/original-return-r1/mine-cut.glb',b=readFileSync(p),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
 const n=j.nodes.find((x:any)=>x.mesh!==undefined);assert.deepEqual(n.matrix,originalMineCutMatrix);
 assert.equal(j.nodes.filter((x:any)=>x.mesh!==undefined).length,1);assert.equal(j.images?.length??0,0);
 const pos=j.accessors[j.meshes[n.mesh].primitives[0].attributes.POSITION];assert(pos.min[0]<=-100&&pos.max[0]>=100&&pos.max[2]>=140);
 const original=createUndergroundMineLayout(spec);assert.equal(original.expansion?.deepWorks,true);
 const frontier=originalMineFrontier(hash(b));
 let approaches=0;
 for(const f of [...firstMineDeepWorks.fixtures,...firstMineShallowWorks.fixtures]){
  assert.equal(original.queryPassage(f.x,f.z,.27,1.8,'closed',new Set(),true),undefined,'authored fixture blocker '+f.id);
  assert(original.queryPassage(f.foot[0],f.foot[2],.27,1.8,'closed',new Set(),true),'source approach '+f.id);
  if(frontier.contains(f.foot[0],f.foot[2]))approaches++;
 }
 console.log('B_DEEP_WORKS_SUPPORT '+JSON.stringify({fixtures:9,sourceApproaches:9,frontierApproaches:approaches}));
});
test('real PlayCanvas null device: attach only the authenticated source matrix, eight texture batches, release and revisit',()=>{
 const canvas={id:'deep-work-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const source=new Entity(originalMineCutRoot),frame=new Entity('mine-cut-source');
 frame.setPosition(originalMineCutMatrix[12],originalMineCutMatrix[13],originalMineCutMatrix[14]);
 frame.setEulerAngles(0,Math.atan2(originalMineCutMatrix[8],originalMineCutMatrix[0])*180/Math.PI,0);
 const mat=new StandardMaterial();frame.addComponent('render',{meshInstances:[new MeshInstance(createBox(device,{}),mat,frame)]});source.addChild(frame);app.root.addChild(source);
 const initial=new Set(device.buffers),art=createOriginalFirstMineDeepWorksArt(app);
 try{
  assert.throws(()=>art.attach(frame),/requires original mine-cut/);
  art.attach(source);assert.deepEqual(art.stats(),{parts:4565,draws:8,textures:8,instanceBytes:292160});
  const next=new Set(device.buffers);art.attach(source);assert.deepEqual(new Set(device.buffers),next);
  const mounted=frame.findByName('original-first-mine-deep-works') as Entity;
  assert.equal(mounted.children.length,8);
  for(const [i,c] of mounted.children.entries()){
   const mi=(c as Entity).render!.meshInstances[0]!,m=mi.material as StandardMaterial;
   assert(mi.instancingData?.vertexBuffer);
   assert.equal(mi.instancingData.vertexBuffer.numVertices,originalDeepWorkParts().filter(p=>p.k===originalDeepWorkFamilies[i]).length);
   assert.equal(m.diffuseMap?.width,16);assert.equal(m.diffuseMap?.height,16);
  }
  art.attach(undefined);assert.deepEqual(new Set(device.buffers),initial);assert.equal(frame.children.length,0);
  art.attach(source);source.destroy();art.attach(undefined);art.destroy();
 }finally{art.destroy();mat.destroy();app.destroy();}
});
