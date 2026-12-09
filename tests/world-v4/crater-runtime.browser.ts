/** Isolated actual PlayCanvas crater V/S regression; never authority. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {loadCraterIntake} from '../../src/client/engine/world/crater-intake';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {initialPerfPolicy} from '../../tools/voxel-tavern/town-blockout/engine-perf/residency';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const stats=(v:number[])=>{const a=[...v].sort((x,y)=>x-y),p=(q:number)=>a[Math.max(0,Math.ceil(a.length*q)-1)]??0;return {n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1)??0,over25:a.filter(n=>n>25).length,over100:a.filter(n=>n>100).length}};
async function runCrater(route:{east:number;north:number;height:number}[],soakMs:number){
 const selected=await loadCraterIntake(),canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;document.body.append(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false,powerPreference:'high-performance'});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.65,.65,.65);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer),'not actual RTX '+renderer);
 const cam=new Entity('crater-camera');cam.addComponent('camera',{clearColor:new Color(.62,.72,.82),nearClip:.05,farClip:1000,fov:70});app.root.addChild(cam);
 const sun=new Entity('crater-light');sun.addComponent('light',{type:'directional',intensity:1,castShadows:false});sun.setEulerAngles(45,35,0);app.root.addChild(sun);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing(selected.envelope.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner({...initialPerfPolicy,near:96,middle:192,far:768}),assetBaseUrl:'/models',yieldFrame:()=>new Promise(r=>requestAnimationFrame(()=>r())),worksetBudget:{visualBytes:64*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.indexVerifiedSelection(selected);
 const draw=()=>new Promise<number>(r=>{app.once('frameend',()=>r((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame));app.renderNextFrame=true});
 const point=(p:{east:number;north:number;height:number},yaw:number)=>{cam.setPosition(p.east,p.height+1.6,-p.north);cam.lookAt(new Vec3(p.east+Math.cos(yaw),p.height+1.5,-p.north-Math.sin(yaw)))};
 app.start();
 try{
  await draw();const roots=app.root.children.length,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures);
  const start=performance.now();
  // Complete far silhouette + exact S, then replace only locally relevant V.
  // Not ordinary-entry latency; explicit isolated whole-region baseline.
  for(const c of selected.registry.chunks){const r=await loader.mountChunk(c.chunkId,{lod:2,requireReady:true});check(r.state==='mounted',JSON.stringify(r));}
  const mountMs=performance.now()-start;
  const near=selected.registry.chunks.filter(c=>c.bounds.min[0]<-20&&c.bounds.max[0]>-180&&c.bounds.min[1]<245&&c.bounds.max[1]>125);
  for(const c of near){const r=await loader.mountChunk(c.chunkId,{lod:0,requireReady:true});check(r.state==='mounted',JSON.stringify(r));}
  const budget=loader.worksetBudgetDiagnostics,peak=containers.decodedResidencyDiagnostics;
  check(support.size===3703&&support.diagnostics.analyticSurfaces===38,'real S counts');
  const sim=new LocalWalkSim(route[0],support);sim.setDomainId('crater');
  point(sim.pose,Math.PI);check(await draw()>0,'no actual crater render');
  const intervals:number[]=[],draws:number[]=[];let previous=performance.now(),began=previous,at=1,walked=0,frames=0,carry=0,roundTrips=0,furthestIndex=0,minHeight=sim.pose.height,blocked:unknown;
  const update=(dt:number)=>{
   if(blocked)return;
   carry+=Math.min(.1,Math.max(0,dt));
   while(carry>=1/60){
    const p=sim.pose,t=route[at],dx=t.east-p.east,dn=t.north-p.north,d=Math.hypot(dx,dn);
    if(d<.005){furthestIndex=Math.max(furthestIndex,at);if(at+1===route.length){roundTrips++;at=1}else at++;continue}
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
    const q=sim.update(1/60,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    carry-=1/60;walked+=Math.hypot(q.east-p.east,q.north-p.north);minHeight=Math.min(minHeight,q.height);
    if(sim.blockedCount||!q.grounded){blocked={at,from:p,to:q,target:t,count:sim.blockedCount};break;}
   }
   const p=sim.pose,t=route[at];point(p,Math.atan2(t.north-p.north,t.east-p.east)+.8*Math.sin((performance.now()-began)/1700));
  };
  await new Promise<void>(resolve=>{const frame=()=>{const now=performance.now();intervals.push(now-previous);previous=now;draws.push((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame);frames++;
   if(blocked||now-began>=soakMs){app.off('frameend',frame);app.off('update',update);app.autoRender=false;resolve()}};
   app.on('update',update);app.on('frameend',frame);app.autoRender=true;});
  const elapsed=previous-began;
  loader.exitDomain('crater');containers.clear();await draw();
  check(support.size===0&&support.diagnostics.analyticSurfaces===0&&loader.worksetBudgetDiagnostics!.reservations===0&&app.root.children.length===roots,'exit leak');
  check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'device leak');
  return {renderer,resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],chunks:50,near:near.length,mountMs,budget,peak,elapsed,frames,fps:frames*1000/elapsed,wall:stats(intervals.slice(1)),draws:stats(draws),walked,roundTrips,furthestIndex,minHeight,blocked:blocked??null,after:0,authority:'none'};
 }finally{loader.exitDomain('crater');containers.clear();app.destroy();canvas.remove()}
}
(window as unknown as {runCrater:typeof runCrater}).runCrater=runCrater;
