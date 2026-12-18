/** X01 mission scene logic on a real PlayCanvas application (Null device).
 *
 * This proves the mount/lease/actor/camera path with the exact pinned keys the
 * formal host now serves; it does not rasterize pixels, so it is not a GPU
 * drawing verdict. The four hull bytes are separately verified over HTTP by
 * `verify-v4-package.mjs`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {Application,Entity,NullGraphicsDevice} from 'playcanvas';
import {createX01MissionScene} from '../../../src/client/engine/space/x01-mission-scene';
import {x01LandingKitPins} from '../../../src/shared/world-v4/space/x01-landing-kit-pins';
import type {SpaceMissionPresentation} from '../../../src/client/engine/network/space-mission-bridge';

function createApp(){
 const canvas={id:'x01-scene-test',width:64,height:64,style:{},addEventListener:()=>undefined,removeEventListener:()=>undefined,
  getBoundingClientRect:()=>({width:64,height:64,left:0,top:0})} as unknown as HTMLCanvasElement;
 return new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
}

/** Only the four pinned hull keys are accepted; anything else is a hard fail. */
function createContainers(){
 const requested:string[]=[];
 return {
  requested,
  containers:{
   currentGeneration:1,
   async load(key:{assetId:string;uri:string;contentHash?:string;byteLength?:number}){
    const pin=x01LandingKitPins.find(p=>p.uri===key.uri);
    if(!pin)throw Error('unexpected asset '+key.uri);
    assert.equal(key.contentHash,pin.sha256);
    assert.equal(key.byteLength,pin.bytes);
    requested.push(pin.uri);
    return {instantiate(name:string){
     const root=new Entity(name);
     const hull=new Entity('hull-mesh');
     root.addChild(hull);
     return root;
    }};
   },
  },
 };
}

const projection=(over:Partial<SpaceMissionPresentation>={}):SpaceMissionPresentation=>({
 domainId:'weiyang-hub',domainRevision:4,missionId:'x01-defense-test',shipId:'x01-expedition-01',generation:1,
 departureEventId:'x01-departure-test',inputSequence:3,hostTick:120,missionTick:20,outcome:'active',role:'expedition',
 fuel:900,wave:2,
 body:{frame:'uw-system-01',position:{x:1000,y:2000,z:3000},velocity:{x:0,y:0,z:0},
  orientation:{x:0,y:0,z:0,w:1},angularVelocity:{x:0,y:0,z:0}},
 actors:[
  {id:'player',role:'expedition',team:'allied',position:{x:1000,y:2000,z:3000},orientation:{x:0,y:0,z:0,w:1},shield:80,hull:90},
  {id:'e1',role:'interceptor',team:'hostile',position:{x:1100,y:2010,z:3060},orientation:{x:0,y:0,z:0,w:1},shield:10,hull:20},
  {id:'e2',role:'escort',team:'allied',position:{x:940,y:1980,z:2960},orientation:{x:0,y:0,z:0,w:1},shield:30,hull:40},
  {id:'e3',role:'transport-engineering',team:'hostile',position:{x:1000,y:2060,z:3100},orientation:{x:0,y:0,z:0,w:1},shield:0,hull:5},
 ],
 bolts:[{id:7,team:'allied',position:{x:1010,y:2000,z:3040},velocity:{x:0,y:0,z:-1}}],
 ...over,
});

test('X01 scene mounts the exact pinned hulls, issues a matching lease and follows the ship',async()=>{
 const app=createApp();
 const stub=createContainers();
 const errors:unknown[]=[];
 const scene=createX01MissionScene(app,stub.containers as never,e=>errors.push(e));
 try{
  const p=projection();
  // No projection: nothing mounts, no lease.
  assert.equal(scene.update(undefined,1/60),false);
  assert.equal(scene.lease(p),undefined);
  assert.equal(stub.requested.length,0);

  // First accepted projection starts the mount; readiness is asynchronous.
  assert.equal(scene.update(p,1/60),false);
  for(let i=0;i<50&&scene.diagnostics().roles.length<4;i++)await new Promise(r=>setTimeout(r,5));
  const diag=scene.diagnostics();
  assert.deepEqual(diag.roles.sort(),['escort','expedition','interceptor','transport-engineering']);
  assert.equal(diag.ready,true);
  assert.deepEqual([...stub.requested].sort(),x01LandingKitPins.map(p=>p.uri).sort());

  // The mount is re-entered by update; the accepted identity gets a lease.
  assert.equal(scene.update(p,1/60),true);
  const lease=scene.lease(p)!;
  assert.ok(lease);
  assert.equal(lease.missionId,p.missionId);
  assert.equal(lease.departureEventId,p.departureEventId);
  assert.equal(lease.ready(),true);
  // A different generation or ship never inherits the live lease.
  assert.equal(scene.lease({...p,generation:2}),undefined);
  assert.equal(scene.lease({...p,shipId:'x01-other'}),undefined);
  assert.equal(scene.lease({...p,domainRevision:5}),undefined);

  // Actors and the bolt are real scene entities under the mission root.
  const root=app.root.findByName('uw-x01-mission-scene')!;
  assert.ok(root&&root.enabled);
  const player=root.findByName('uw-x01-actor-player')!;
  assert.ok(player);
  // The local frame is relative to the player ship: the player sits at the
  // origin and the interceptor keeps its true 100/10/60 offset in metres.
  const origin=player.getLocalPosition();
  assert.equal(origin.x,0);assert.equal(origin.y,0);assert.equal(origin.z,0);
  const hostile=root.findByName('uw-x01-actor-e1')!.getLocalPosition();
  assert.ok(Math.abs(hostile.x-100)<1e-6&&Math.abs(hostile.y-10)<1e-6&&Math.abs(hostile.z-60)<1e-6,JSON.stringify(hostile));
  assert.ok(root.findByName('uw-x01-bolt-7'));

  // The chase camera is placed behind and above the ship, aimed at it.
  const camera=new Entity('probe-camera');app.root.addChild(camera);
  assert.equal(scene.applyCamera(camera),true);
  const cam=camera.getPosition();
  assert.ok(cam.z>0.5&&cam.y>0.5,String(cam));
  const turned=projection({actors:p.actors.map(a=>a.id==='player'?{...a,orientation:{x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2}}:a)});
  assert.equal(scene.update(turned,1/60),true);assert.equal(scene.applyCamera(camera),true);
  const turnedCam=camera.getPosition();assert.ok(turnedCam.x>20&&Math.abs(turnedCam.z)<1,String(turnedCam));
  // A terminal outcome still owns its lease; only the identity changes it.
  assert.ok(scene.lease({...p,outcome:'victory'}));

  // A stale projection with no actors leaves nothing behind.
  scene.clear();
  assert.equal(app.root.findByName('uw-x01-actor-player'),null);
  assert.equal(scene.diagnostics().active,false);
  assert.deepEqual(errors,[]);
 }finally{
  scene.dispose();
  app.destroy();
 }
});

test('an already active X01 checkpoint on a non-PC device never requests a hull',async()=>{
 const app=createApp(),stub=createContainers(),errors:unknown[]=[];
 const scene=createX01MissionScene(app,stub.containers as never,e=>errors.push(e),false);
 try{
  const p=projection();
  for(let n=0;n<4;n++) {assert.equal(scene.update(p,1/60),false);await new Promise(r=>setTimeout(r,5));}
  assert.deepEqual(stub.requested,[]);
  assert.equal(scene.lease(p),undefined);
  assert.equal(scene.diagnostics().active,false);
  assert.deepEqual(errors,[]);
 }finally{scene.dispose();app.destroy();}
});
