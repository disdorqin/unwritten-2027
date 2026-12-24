import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {d07NativeServiceCandidate} from '../../../src/client/engine/world/d07-native-service-candidate';
import {Application,Color,Entity,Vec3,createGraphicsDevice,DEVICETYPE_WEBGL2} from 'playcanvas';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {readVerifiedD07Candidate,d07NativeApproachCandidate,createD07CandidatePresentation} from '../../../src/client/engine/world/d07-native-approach-candidate';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim} from '../../../src/client/engine/player/walk-sim';
import {createD07CanonicalJoint} from '../../../src/presence/d07-canonical-joint';
import {d07JointSweepClear} from '../../../src/shared/world-v4/space/d07-joint-geometry';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const read=async(name:string)=>{const r=await fetch(name.startsWith('/models/')?name:'/__d07_source/'+name);if(!r.ok)throw Error('candidate fixture resource '+name);return r.arrayBuffer();};
async function run(){
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;document.body.append(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const gl=(device as any).gl as WebGL2RenderingContext,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.65,.65,.65);
 const camera=new Entity('d07-candidate-review');camera.addComponent('camera',{clearColor:new Color(.025,.03,.04),nearClip:.05,farClip:120,fov:75});app.root.addChild(camera);
 const light=new Entity('review-light');light.addComponent('light',{type:'directional',intensity:.8,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const base=await loadOriginalWeiyangRooms(),v=await readVerifiedD07Candidate(read);
 let motion:ReturnType<typeof createD07CandidatePresentation>|undefined;
 const service=await readVerifiedD07ServiceRoute(read);
 const selection=d07NativeServiceCandidate(d07NativeApproachCandidate(base,v,()=>motion?.pair()),service,()=>0);
 // Match the ordinary original host: no global preconfigured texture pool.
 const mountWeights:{id:string;bytes:number;maxAtomicBytes?:number}[]=[];
 const loader=new DomainLoader({app,support,containers,scheduleVisualInstance:async task=>{mountWeights.push({id:task.id,bytes:task.bytes,maxAtomicBytes:task.maxAtomicBytes});return task.run();},planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set(selection.registry.chunks.map(c=>c.chunkId)),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);app.start();
 const draw=()=>new Promise<{draws:number;pixels:Uint8Array}>(resolve=>{app.once('frameend',()=>{const b=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,b);resolve({draws:(device as any)._drawCallsPerFrame,pixels:b});});app.renderNextFrame=true;});
 const id='original-weiyang-ring-lower',initialContent=app.root.children.length;
 try{
  const lease=await loader.stageWorkset([id]);
  try{
   check(lease.ready(),'candidate chunk did not mount '+JSON.stringify(loader.getSlot(id)?.error));const slot=loader.getSlot(id)!.mounted!;
   check(support.diagnostics.analyticSurfaces===1,'duplicate candidate support owner');
   motion=createD07CandidatePresentation(n=>slot.roots.find(r=>r.name===n),7);
   camera.setPosition(256,-4.4,-294.25);camera.lookAt(new Vec3(256,-4.4,-300));
   const closed=await draw();check(closed.draws>0,'closed candidate blank');
   const body={east:256,north:296.42,standH:-6,radius:.28,domainId:'weiyang-hub'};
   check(support.bodyBlocked(body),'closed leaf collision absent');
   const walk=(targetN:number)=>{
    const sim=new LocalWalkSim({east:256,north:294,height:-6},support);sim.setDomainId('weiyang-hub');
    for(let i=0;i<320;i++){
     const d=targetN-sim.pose.north;if(Math.abs(d)<.01)break;
     const amp=Math.sqrt(Math.min(1,Math.abs(d)/.125));
     sim.update(1/60,{forward:Math.sign(d)*amp,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    }
    return {pose:sim.pose,blocked:sim.blockedCount};
   };
   const stopped=walk(298);check(stopped.pose.north<296.42,'closed ordinary sim crossed');
   // Isolated fixture port (not a real guest): real mounted V/S, the shared
   // swept obstacle query and the source reducer, no production server grant.
   const contact=(now:number)=>({principal:'isolated-fixture',domain:'weiyang-hub',revision:7,foot:{east:256,north:295.53,height:-6},grounded:true,acceptedAt:now});
   const fixtureBody={east:256,north:295.53,height:-6,radius:.28,bodyHeight:1.8};
   const r=createD07CanonicalJoint({mounted:()=>lease.ready(),current:()=>true,atValve:()=>true,
    balance:(c,t)=>({principal:c.principal,domainRevision:c.revision,balancedAt:t}),pressureStillValid:()=>true,
    sweepClear:(a,b)=>d07JointSweepClear(v.parts,a,b,[fixtureBody]),acceptedSweep:()=>false});
   check(r.balance(contact(0),0)&&r.open(contact(1),1),'fixture pressure/open failed');
   for(let i=1;i<=40;i++){
    const t=i*100+1;check(r.tick(contact(t),t),'fixture sweep blocked '+i);
    const s=r.snapshot();check(motion.apply({domain:'weiyang-hub',domainRevision:7,revision:s.revision,left:s.left,right:s.right}),'native V/S commit failed '+i);
   }
   check(r.snapshot().phase==='open','fixture did not open');
   for(const name of ['df2-joint-left','df2-joint-right']){const q=slot.roots.find(x=>x.name===name)!.getLocalRotation();check(Math.abs(q.y-Math.SQRT1_2)<1e-5&&Math.abs(q.x)<1e-5&&Math.abs(q.z)<1e-5,'leaf must rotate around actual render Y, not roll');}
   const open=await draw();check(open.draws>0&&open.pixels.some((x,i)=>x!==closed.pixels[i]),'native draw did not change');
   check(!support.bodyBlocked(body),'open leaf collision remained');
   const traveled=walk(318.9);check(traveled.pose.north>318.8&&traveled.pose.grounded&&traveled.blocked===0,'opened candidate ordinary sim route stopped '+JSON.stringify(traveled));
   return {renderer,oversize:mountWeights.filter(x=>x.bytes>(x.maxAtomicBytes??Infinity)),largestMount:Math.max(...mountWeights.map(x=>x.bytes)),ao:containers.d07ServiceAOTextureDiagnostics,closedDraws:closed.draws,openDraws:open.draws,closedBlocked:stopped.blocked,closedNorth:stopped.pose.north,openedNorth:traveled.pose.north,openedBlocked:traveled.blocked,supportOwners:support.diagnostics.analyticSurfaces,steps:40,authority:'isolated fixture only; no real player admission or production mount'};
  }finally{lease.release();containers.clear();await draw();check(support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&containers.d07ServiceAOTextureDiagnostics?.textures===0&&app.root.children.length===initialContent,'candidate retirement leaked');}
 }finally{loader.exitDomain('weiyang-hub');containers.clear();app.destroy();canvas.remove();}
}
(window as any).runD07NativeService=run;