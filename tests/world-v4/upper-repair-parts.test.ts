import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {Application,Asset,NullGraphicsDevice,Entity,type StandardMaterial} from 'playcanvas';
import {Group,Scene,Matrix4,InstancedMesh} from 'three';
import {createA31PublicSummitRoute} from '../../tools/voxel-tavern/town-blockout/town-a31-public-summit';
import {createZa36CableRepair,type Za36CableRepairEvent} from '../../src/shared/za36-cable-repair';
import {bindUpperRepairParts} from '../../src/client/engine/world/upper-repair-parts';

test('exact GLB on the null device matches the original R30 repair meshes under reducer snapshots',async()=>{
 const bytes=readFileSync('public/models/world-v4/legacy/original-upper-workshop-r1/repair-parts.glb');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'a23baa85330f93c848f70e2788f09ba8735160ad459c709ef537864c0d1863ba');
 const canvas={id:'upper-repair',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device}),raw=Asset.fetchArrayBuffer;
 const town=new Scene(),skyline=new Group();town.add(skyline);const no=()=>undefined;
 const route=createA31PublicSummitRoute({town,skyline,now:()=>0,yieldFrame:async()=>{},cableAuthority:{state:no,now:no,daylight:no,firstRun:{wokeAt:no,openedAt:no,dawnEpoch:no}}});
 assert(await route.prepare());const src=route.upperOperation()!.workshop;
 try{
  Asset.fetchArrayBuffer=(_url,cb)=>queueMicrotask(()=>cb(null,Uint8Array.from(bytes).buffer));
  const asset=new Asset('upper','container',{url:'repair-parts.glb'});app.assets.add(asset);
  await new Promise((ok,err)=>{asset.once('load',ok);asset.once('error',err);app.assets.load(asset)});
  const root=asset.resource!.instantiateRenderEntity();app.root.addChild(root);
  const b=bindUpperRepairParts(root);assert.equal(root.enabled,false);
  const prefix='night-b-line2-',entity=(s:string)=>root.findByName(prefix+s) as Entity;
  const mat=new Matrix4(),weights=src.group.getObjectByName(prefix+'repair-weights') as InstancedMesh;
  const reducer=createZa36CableRepair(2);
  function equal(){
   const s=reducer.snapshot();src.sync(s);b.present({...s});assert(root.enabled);
   for(const name of ['rust-brake','slack-pulley']){const ref=src.group.getObjectByName(prefix+name)!,target=entity(name),q=target.getLocalRotation();
    assert(Math.abs(Math.abs(ref.quaternion.x*q.x+ref.quaternion.y*q.y+ref.quaternion.z*q.z+ref.quaternion.w*q.w)-1)<1e-6);
    assert(Math.abs(target.getLocalPosition().y-ref.position.y)<1e-6);
   }
   const buffer=entity('repair-weights').render!.meshInstances[0]!.instancingData!.vertexBuffer!;
   const values=buffer.lock() as Float32Array;
   for(let i=0;i<4;i++){weights.getMatrixAt(i,mat);assert.deepEqual(Array.from(values.slice(i*16,i*16+16)),mat.elements);}
   assert.equal((entity('rust-brake').render!.meshInstances[0]!.material as StandardMaterial).diffuse.toString(false),s.brakePulled?'#b8a077':'#a56e41');
  }
  equal();
  const events:Za36CableRepairEvent[]=[{kind:'wake',impact:'night-window'},...Array<Za36CableRepairEvent>(9).fill({kind:'strike-rust'}),{kind:'pull-brake'},...Array<Za36CableRepairEvent>(8).fill({kind:'pry-cable',effort:.125}),...Array<Za36CableRepairEvent>(3).fill({kind:'tighten-cable'}),...Array.from({length:4},(_,index):Za36CableRepairEvent[]=>[{kind:'take-weight',index},{kind:'hang-weight',index}]).flat()];
  for(const event of events){assert(reducer.apply(event).accepted);equal();}
  b.present();assert.equal(root.enabled,false);b.present({...createZa36CableRepair(1).snapshot()});assert.equal(root.enabled,false);
  b.release();b.present({...reducer.snapshot()});assert.equal(root.enabled,false);
  root.destroy();app.assets.remove(asset);asset.unload();
 }finally{route.dispose();Asset.fetchArrayBuffer=raw;app.destroy();}
});
