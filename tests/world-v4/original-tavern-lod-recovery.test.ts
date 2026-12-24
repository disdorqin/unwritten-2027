import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Application,Entity,NullGraphicsDevice,Vec3,type MeshInstance} from 'playcanvas';
import {originalTavernVisualPair,retirePinnedTavernDetachedDraws,updatePinnedTavernDetail,syncPinnedTavernBatches} from '../../src/client/engine/rendering/q2-pinned-clusters';
import type {CompiledAsset} from '../../src/client/engine/world/domain-loader';
import type {LoadKey} from '../../src/client/engine/assets/registry';
test('exact original authored tavern has exclusive near/far draw modes and preserves independent mesh masks',()=>{
 const bytes=readFileSync('assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),originalTavernVisualPair.texturedSha);
 const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 const captureDoc=doc.nodes[doc.scenes[0].nodes[0]],tavernDoc=doc.nodes[captureDoc.children.find((i:number)=>doc.nodes[i].name==='tavern')];
 const nearName='未写酒馆 · 近处内饰',farName='未写酒馆 · 远处外壳';
 assert.equal(tavernDoc.children.filter((i:number)=>doc.nodes[i].name===nearName).length,1);
 assert.equal(tavernDoc.children.filter((i:number)=>doc.nodes[i].name===farName).length,1);
 const canvas={id:'tavern',width:64,height:64,style:{},addEventListener(){},removeEventListener(){}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 try{
  const root=new Entity('placement'),visual=new Entity('visual'),capture=new Entity(captureDoc.name),source=new Entity(tavernDoc.name);
  const near=new Entity(nearName),far=new Entity(farName),duplicate=new Entity('flattened');
  app.root.addChild(root);root.addChild(visual);visual.addChild(capture);capture.addChild(source);capture.addChild(duplicate);source.addChild(near);source.addChild(far);source.setPosition(159,16,-230);
  const mesh=(parent:Entity,name:string)=>{const n=new Entity(name);parent.addChild(n);n.addComponent('render',{type:'box'});return n.render!.meshInstances[0]!;};
  const a=mesh(near,'near'),hidden=mesh(near,'independent-hidden'),b=mesh(far,'far');
  hidden.visible=false;
  const asset={assetId:originalTavernVisualPair.textured,kind:'fixed-static'} as CompiledAsset;
  const key={level:0,contentHash:originalTavernVisualPair.texturedSha,byteLength:bytes.length} as LoadKey;
  retirePinnedTavernDetachedDraws(visual,asset,{...key,byteLength:1});
  assert(a.visible&&b.visible&&duplicate.enabled);
  retirePinnedTavernDetachedDraws(visual,asset,key);
  assert(a.visible&&!b.visible&&!hidden.visible&&!duplicate.enabled);
  const eye=(distance:number)=>new Vec3(159+distance,16,-230);
  updatePinnedTavernDetail(app,root,eye(51));assert(a.visible&&!b.visible);
  updatePinnedTavernDetail(app,root,eye(53));assert(!a.visible&&b.visible&&!hidden.visible);
  updatePinnedTavernDetail(app,root,eye(49));assert(!a.visible&&b.visible);
  updatePinnedTavernDetail(app,root,eye(47));assert(a.visible&&!b.visible&&!hidden.visible);
  assert(near.enabled&&far.enabled);
  // Existing Q2 BatchManager replacement is re-masked at precull.
  (near.children[0] as Entity).render!.batchGroupId=7;
  let current={visible:true} as MeshInstance;
  const batcher=app.batcher as unknown as {getBatches:(id:number)=>{meshInstance:MeshInstance}[]};
  const original=batcher.getBatches;
  try{
   batcher.getBatches=(id)=>id===7?[{meshInstance:current}]:[];
   updatePinnedTavernDetail(app,root,eye(53));assert(!current.visible&&b.visible);
   const retired=current;current={visible:true} as MeshInstance;
   syncPinnedTavernBatches(app,root);assert(!current.visible);
   updatePinnedTavernDetail(app,root,eye(47));assert(current.visible&&!retired.visible&&!b.visible);
  }finally{batcher.getBatches=original;(near.children[0] as Entity).render!.batchGroupId=-1;}
 }finally{app.destroy();}
});
