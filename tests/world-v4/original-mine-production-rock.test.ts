import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Application,Entity,Mesh,MeshInstance,NullGraphicsDevice,StandardMaterial,Texture,createBox} from 'playcanvas';
import {originalMineCutMatrix,originalMineCutRoot} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {mountOriginalMineProductionRock,originalMineProductionRockPin} from '../../src/client/engine/world/original-mine-production-rock';

const position=(e:Entity)=>{
 e.setLocalPosition(originalMineCutMatrix[12],originalMineCutMatrix[13],originalMineCutMatrix[14]);
 e.setLocalEulerAngles(0,Math.atan2(originalMineCutMatrix[8],originalMineCutMatrix[0])*180/Math.PI,0);
};
const fixture=(options:{invalidCandidate?:boolean;rejectLoad?:boolean}={})=>{
 const canvas={id:'mine-rock-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},
  getBoundingClientRect(){return {width:32,height:32,left:0,top:0};}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const owner=new Entity(originalMineCutRoot),frame=new Entity('r1-frame');
 position(frame);owner.addChild(frame);app.root.addChild(owner);
 const material=new StandardMaterial(),sourceMesh=new Mesh(device);
 sourceMesh.setPositions(new Float32Array(50646*3));sourceMesh.update();
 const source=new MeshInstance(sourceMesh,material,frame);frame.addComponent('render',{meshInstances:[source]});
 const texture=new Texture(device,{width:1,height:1}),artMat=new StandardMaterial();artMat.diffuseMap=texture;
 const counts={loads:0,acquires:0,releases:0,unloads:0,disposes:0},signal=new AbortController();
 const containers={
  currentGeneration:1,
  async load(key:any){
   counts.loads++;assert.deepEqual(key.verifiedPins,[originalMineProductionRockPin]);
   if(options.rejectLoad)throw Error('candidate failed');
   return {instantiate(){
    const root=new Entity('candidate'),node=new Entity('original-production-mine-rock');
    position(node);root.addChild(node);
    node.addComponent('render',{meshInstances:Array.from({length:options.invalidCandidate?2:3},()=>
     new MeshInstance(createBox(device,{}),artMat,node))});return root;
   }};
  },
  acquire(){counts.acquires++;return true;},
  release(){counts.releases++;return true;},
  unload(){counts.unloads++;return true;},
  disposeInstance(_entry:unknown,root:Entity){counts.disposes++;root.destroy();},
 };
 const mount=()=>mountOriginalMineProductionRock({app,containers:containers as never,owner,signal:signal.signal,identity:{backendGeneration:'test',deviceGeneration:0}});
 return {app,owner,frame,source,sourceMesh,containers,counts,signal,mount,dispose(){
  signal.abort();owner.destroy();artMat.destroy();texture.destroy();material.destroy();app.destroy();
 }};
};
test('separate immutable V pin; original R1 bytes are untouched',()=>{
 const b=readFileSync('public'+originalMineProductionRockPin.uri);
 assert.equal(b.length,originalMineProductionRockPin.bytes);
 assert.equal(createHash('sha256').update(b).digest('hex'),originalMineProductionRockPin.sha256);
 const original=readFileSync('public/models/world-v4/legacy/original-return-r1/mine-cut.glb');
 assert.equal(createHash('sha256').update(original).digest('hex'),'067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd');
});
test('atomically replace the R1 draw only; abort restores the original and releases leases once',async()=>{
 const f=fixture();
 try{
  const lease=await f.mount();assert.equal(f.source.visible,false);assert.equal(f.source.mesh,f.sourceMesh);
  assert.equal(lease.root.parent,f.frame);assert.equal(lease.root.enabled,true);
  await assert.rejects(f.mount(),/source unavailable/);
  f.signal.abort();lease.release();
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);
  assert.deepEqual(f.counts,{loads:1,acquires:1,releases:1,unloads:1,disposes:1});
 }finally{f.dispose();}
});
test('candidate decode/identity failure leaves old visual intact; already cut mouth is refused',async()=>{
 const a=fixture({invalidCandidate:true}),b=fixture({rejectLoad:true}),c=fixture();
 try{
  await assert.rejects(a.mount(),/decoded identity mismatch/);
  assert.equal(a.source.visible,true);assert.equal(a.frame.children.length,0);
  assert.deepEqual(a.counts,{loads:1,acquires:1,releases:1,unloads:1,disposes:1});
  await assert.rejects(b.mount(),/candidate failed/);assert.equal(b.source.visible,true);
  c.sourceMesh.primitive[0]!.indexed=true;
  await assert.rejects(c.mount(),/exact uncut render owner/);assert.equal(c.counts.loads,0);
 }finally{a.dispose();b.dispose();c.dispose();}
});
test('device generation change automatically retires the visual and restores source',async()=>{
 const f=fixture();
 try{
  await f.mount();f.containers.currentGeneration++;f.app.fire('update',0);
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);assert.equal(f.counts.releases,1);
 }finally{f.dispose();}
});
test('an aperture installed after the visual lease immediately regains its original draw',async()=>{
 const f=fixture();
 try{
  await f.mount();f.sourceMesh.primitive[0]!.indexed=true;f.app.fire('update',0);
  assert.equal(f.source.visible,true);assert.equal(f.frame.children.length,0);
  assert.equal(f.counts.releases,1);
 }finally{f.dispose();}
});
