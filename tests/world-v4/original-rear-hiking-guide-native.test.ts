import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Application,Entity,NullGraphicsDevice} from 'playcanvas';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {loadOriginalRearGround} from '../../src/client/engine/world/original-rear-ground';
import {createOriginalRearHikingGuides,originalRearHikingMesh} from '../../src/client/engine/world/original-rear-hiking-guides';
import {mountHikingGuides} from '../../tools/voxel-tavern/town-blockout/town-a32-summit-hiking-guides';
import {hikingWaypoints} from '../../tools/voxel-tavern/town-blockout/town-a32-summit-hiking';
import type {Mesh as OldMesh} from 'three';

test('original gold two-way trail paint is reproduced on the exact mounted rear ground, without adding S',async()=>{
 const {registry}=await loadOriginalRearGround({fetchBytes:async u=>Uint8Array.from(readFileSync('public'+u.split('?')[0])).buffer});
 const c=registry.chunks.find(x=>x.chunkId==='original-rear-ground/tile-004')!,a=registry.sharedAssets![c.assetIds![0]!]!,i=c.instances[0]!;
 const raw=JSON.parse(readFileSync('public'+a.collision.uri,'utf8')),S=new SupportIndex();
 const unmount=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform,{domainId:c.domainId}).surfaces.map(s=>S.registerSurface(s));
 const pc={east:300,north:699},ground=(east:number,north:number)=>S.query({east,north,heightH:900,maxDrop:1000,domainId:'summit'})?.topH;
 const ready=(e:number,n:number)=>ground(e,n)!==undefined;
 const sample=(e:number,n:number)=>Math.hypot(e+300-pc.east,n+676-pc.north)<=120?ground(e+300,n+676):undefined;
 const legacy=mountHikingGuides({supportAt:sample,surfaceAt:sample,blocked:()=>false},hikingWaypoints);
 const canvas={id:'original-rear-hiking-guide-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:32,height:32,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),guide=createOriginalRearHikingGuides(app,S);
 try{
  const native=originalRearHikingMesh(S,pc,ready);
  assert.equal(native.markers,legacy.markers);assert(native.markers>=20);
  assert.deepEqual(native.positions,legacy.group.children.flatMap(x=>Array.from((x as OldMesh).geometry.attributes.position!.array)));
  assert.deepEqual(native.normals,legacy.group.children.flatMap(x=>Array.from((x as OldMesh).geometry.attributes.normal!.array)));
  assert.equal(native.positions.length,native.markers*36);
  assert.equal(originalRearHikingMesh(S,pc,()=>false).markers,0);
  for(let k=0;k<native.positions.length;k+=3){
   const height=ground(native.positions[k]!+300,-native.positions[k+2]!+676);
   assert(height!==undefined&&Math.abs(native.positions[k+1]!-height-.035)<.001);
  }
  const before=S.diagnostics;guide.update(pc,true,ready);
  const art=app.root.findByName('original-rear-hiking-guides');
  assert(art instanceof Entity&&art.enabled&&art.render?.meshInstances.length===1);
  assert.deepEqual(S.diagnostics,before);
  for(const release of unmount)release();
  guide.update(pc,true,ready);assert(!art.enabled);
  guide.update(pc,false,ready);assert.equal(app.root.findByName('original-rear-hiking-guides'),null);
 }finally{legacy.dispose();guide.dispose();app.destroy();for(const release of unmount)release();}
});
