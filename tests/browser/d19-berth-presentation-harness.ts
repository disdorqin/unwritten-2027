/** Real renderer/resource transaction fixture ONLY; no Presence, no seat,
 * player, persistent authority, natural flight or user data. */
import {Application,Entity,Color,createGraphicsDevice,DEVICETYPE_WEBGL2} from 'playcanvas';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {readVerifiedD09Expedition,attachD19Threshold,attachD19BerthSupport,readD19BerthRoute} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD19Threshold} from '../../src/shared/world-v4/space/d19-threshold-source';
import {readD19LandingSource} from '../../src/shared/world-v4/space/d19-landing-source';
import {readVerifiedD09Candidate} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {d09NativeShipSelection,d09NativeShipChunk} from '../../src/client/engine/world/d09-native-ship-candidate';
import {readX01PrelaunchFrame} from '../../src/shared/world-v4/space/x01-prelaunch-wire';
const read=async(path:string)=>{const r=await fetch(path.startsWith('/models/')?path:'/__d19fixture/'+path);if(!r.ok)throw Error('source '+r.status+' '+path);return r.arrayBuffer();};
async function run(){
 const canvas=document.querySelector<HTMLCanvasElement>('#d19')!;
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false});
 if(!device.isWebGL2)throw Error('D19 real WebGL2 unavailable');
 const app=new Application(canvas,{graphicsDevice:device});
 app.scene.ambientLight=new Color(.7,.7,.7);
 const camera=new Entity('D19-test-camera');camera.addComponent('camera',{nearClip:.05,farClip:1100,fov:65});camera.setPosition(274,4,-425);camera.lookAt(274,-6,-444);app.root.addChild(camera);
 const viewer=new Entity('D19-test-light');viewer.addComponent('light',{type:'directional',intensity:1.25});viewer.setEulerAngles(45,30,0);app.root.addChild(viewer);
 const registry=new ContainerRegistry(app,0),support=new SupportIndex(),id=d09NativeShipChunk('expedition');
 const loader=new DomainLoader({app,containers:registry,support,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([id])});
 const [base,threshold,landing,hatch,service,route]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD19Threshold(read),readD19LandingSource(read),readVerifiedD09Candidate(read),readVerifiedD07ServiceRoute(read),readD19BerthRoute(read)]);
 const source=attachD19BerthSupport(attachD19Threshold(base,threshold),landing,route.initialFold,route);
 try{
  loader.indexVerifiedSelection(d09NativeShipSelection(source,hatch,service,()=>0,true,landing));
  if(loader.readD19LandingMount(id))throw Error('D19 unmounted false-ready');
  const mounted=await loader.mountChunk(id);if(mounted.state!=='mounted')throw Error('D19 full actual mount '+JSON.stringify(mounted));
  const ready=loader.readD19LandingMount(id);if(!ready)throw Error('D19 actual 25 root/registered S readiness missing');
  const slot=loader.getSlot(id)!,roots=slot.mounted!.roots;
  const deck=roots.find(r=>r.name==='port-dock-expedition')!,gear=roots.find(r=>r.name==='d19-expedition-stowed-gear')!,leaf=roots.find(r=>r.name==='port-expedition-cabin-17')!;
  const deckY=deck.getLocalPosition().y,leafY=leaf.getLocalPosition().y,gearY=gear.getLocalPosition().y;
  const baseP=gear.getLocalPosition().clone();gear.setLocalPosition(0,0,0);
  if(loader.readD19LandingMount(id))throw Error('D19 altered root false-ready');gear.setLocalPosition(baseP);
  const frame=(tick:number)=>{const u=Math.min(tick,1740)/1740;const v=readX01PrelaunchFrame({phase:'berth-prelaunch',domainId:'weiyang-hub',domainRevision:7,missionId:'d19-render-fixture',shipId:'x01-expedition-01',generation:3,departureEventId:'d19-render-fixture-only',tick,heightDelta:434*u*u*(3-2*u),foldFraction:1-Math.max(0,tick-1740)/60},'weiyang-hub',7);if(!v)throw Error('D19 frame parse');return v;};
  app.start();
  const poses=[];for(const n of [0,870,1740,1800]){
   if(!loader.applyD19Prelaunch(source,landing,hatch,frame(n)))throw Error('D19 actual V/S transform '+n);
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   poses.push({tick:n,deckY:deck.getLocalPosition().y,gearY:gear.getLocalPosition().y,leafY:leaf.getLocalPosition().y,roots:slot.mounted!.roots.length,surfaces:support.diagnostics.analyticSurfaces});
  }
  if(loader.applyD19Prelaunch(source,landing,hatch,frame(0)))throw Error('D19 stale frame rewound actual roots');
  if(!loader.retireD19Moving({missionId:'d19-render-fixture',hostTick:1800,missionTick:0}))throw Error('D19 confirmed handoff retirement failed');
  const terminal={roots:slot.mounted!.roots.length,deckRetained:slot.mounted!.roots[0]===deck,deckY:deck.getLocalPosition().y,surfaces:support.diagnostics.analyticSurfaces};
  loader.removeD09NearChunk(id);
  return {initial:{roots:roots.length,ready,deckY,gearY,leafY},poses,terminal,released:support.diagnostics.analyticSurfaces,scope:'actual browser scene fixture only; no authorization or natural flight'};
 }finally{loader.removeD09NearChunk(id);registry.clear();app.destroy();}
}
Object.assign(window,{runD19BerthPresentation:run});
