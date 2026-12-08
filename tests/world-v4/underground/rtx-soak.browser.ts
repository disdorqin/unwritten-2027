/** First-hand RTX candidate workset evidence. Real PlayCanvas frame loop,
 * actual source route and Q2 native instancing/HLOD; not formal input/network
 * or mobile certification. Fresh Application/device is not driver-cache cold. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateHlod,loadCandidatePartition,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry,configureDecoders} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {FrameSampler} from '../../../src/client/engine/rendering/pipeline';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const root='/models/world-v4/underground/runtime/',domainId='underground/mine';
const foot=(p:readonly number[])=>({east:p[0],north:p[1],height:p[2]});
const summary=(values:number[])=>{const a=[...values].sort((a,b)=>a-b),p=(q:number)=>a[Math.max(0,Math.ceil(q*a.length)-1)]??null;return {n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1)??null}};
export async function runRtxSoak(route:number[][],cycle:number,soakMs=0){
 const {registry,envelope}=await loadCandidateRegistry({envelopeUri:root+'c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'});
 const partition=await loadCandidatePartition({uri:root+'c-p01-closed.partition-v3.json',sha256:'425b127f56c7e30b4bcf13d4c0b9ca50dcac58fe32f9254516213fa6631d0fb2'},envelope);
 const visualDependencies=await loadCandidateVisualDependencies({uri:root+'c-p01-closed.visual-dependencies.json',sha256:'0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8'},envelope);
 const hlod=await loadCandidateHlod({uri:root+'c-p01-closed.hlod-meshopt.json',sha256:'e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4'},envelope);
 await configureDecoders({meshopt:{bundled:true}});
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;canvas.style.cssText='width:1920px;height:1080px;display:block';document.body.style.margin='0';document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:true,alpha:false,powerPreference:'high-performance'});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer),'not target RTX '+renderer);
 check(gl.drawingBufferWidth===1920&&gl.drawingBufferHeight===1080,'unexpected render size '+gl.drawingBufferWidth+'x'+gl.drawingBufferHeight);
 const camera=new Entity('rtx-route-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('rtx-route-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0),sampler=new FrameSampler(app);
 containers.enableVerifiedTextureSharing(envelope.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true,preferStaticReplacementMembers:hlod.groups.flatMap(g=>g.members.map(m=>m.instanceId)),visualDependencies,worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);loader.indexPartition(partition);
 const stats=()=>{const s=app.stats as unknown as {cpuRenderTime:number;cpuUpdateTime:number;drawCallCount:number;frameTime:number};return {cpuRenderMs:s.cpuRenderTime,cpuUpdateMs:s.cpuUpdateTime,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame,frameMs:s.frameTime}};
 const draw=()=>new Promise<{wallMs:number;cpuRenderMs:number;cpuUpdateMs:number;draws:number;frameMs:number}>(resolve=>{const start=performance.now();app.once('frameend',()=>resolve({wallMs:performance.now()-start,...stats()}));app.renderNextFrame=true});
 const setCamera=(p:{east:number;north:number;height:number},angle:number)=>{camera.setPosition(p.east,p.height+1.6,-p.north);camera.lookAt(new Vec3(p.east+Math.cos(angle),p.height+1.6,-p.north-Math.sin(angle)))};
 const base=foot(route[0]),yaw=Math.atan2(route[1][1]-route[0][1],route[1][0]-route[0][0]);
 const cleanup=()=>{check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&loader.instancingDiagnostics.bufferBytes===0,'RTX owner teardown leak')};
 app.start();
 try{
  await draw();const buffers=new Set(device.buffers),textures=new Set(device.textures);
  const loadingStart=performance.now(),lease=await loader.stageWorkset(envelope.chunkIds),mountMs=performance.now()-loadingStart;
  check(lease.ready()&&support.size===1027&&containers.residencyDiagnostics.liveInstances===322,'RTX source workset mismatch');
  let cold,warm,active,peak,hlodCount=0,reentries:number[]=[];
  try{
   setCamera(base,yaw);await draw();setCamera(base,yaw+Math.PI);cold=await draw();check(cold.draws>0,'RTX cold view empty');
   const warmRows=[];for(let i=0;i<12;i++){setCamera(base,yaw+(i%2?Math.PI:0));warmRows.push(await draw())}
   warm={wallMs:summary(warmRows.map(x=>x.wallMs)),cpuRenderMs:summary(warmRows.map(x=>x.cpuRenderMs)),draws:summary(warmRows.map(x=>x.draws))};
   if(soakMs>0){
    const parents:Array<{group:typeof hlod.groups[number];h:Awaited<ReturnType<DomainLoader['prepareHlodGroup']>>}>=[];
    for(const group of hlod.groups){
     const warm=async(p:Entity,signal:AbortSignal)=>{p.enabled=true;await draw();p.enabled=false;signal.throwIfAborted();return true};
     const h=await loader.prepareHlodGroup(group,warm);parents.push({group,h});
    }
    hlodCount=parents.length;
    check(hlodCount===12,'RTX HLOD selection incomplete');
    const sim=new LocalWalkSim(base,support);sim.setDomainId(domainId);
    let at=1,steps=0,metres=0,cycles=0,err:string|undefined,carry=0,frames=0;
    const times:number[]=[],renderTimes:number[]=[],draws:number[]=[],poseSamples:number[]=[];
    let previous=performance.now(),start=previous;
    const update=(dt:number)=>{
     if(err)return;
     try{
      carry+=Math.min(.1,Math.max(0,dt));while(carry>=1/60){
       const p=sim.pose,goal=route[at],dx=goal[0]-p.east,dn=goal[1]-p.north,d=Math.hypot(dx,dn);
       if(d<.005){at++;if(at>=route.length){at=1;cycles++}continue}
       const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
       const q=sim.update(1/60,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});carry-=1/60;steps++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
       if(!q.grounded||sim.blockedCount>0)throw Error('RTX actual walk blocked '+JSON.stringify({at,q}));
      }
      const p=sim.pose,goal=route[at],angle=Math.atan2(goal[1]-p.north,goal[0]-p.east)+.9*Math.sin((performance.now()-start)/1700);
      setCamera(p,angle);
      for(const {group,h} of parents){const distance=Math.min(...group.members.map(m=>Math.hypot(m.transform.position[0]-p.east,m.transform.position[1]-p.north,m.transform.position[2]-p.height)));h.update({distance:Math.max(.1,distance),fovY:75*Math.PI/180,viewportHeight:1080,forceChildren:distance<2})}
      poseSamples.push(p.height);
     }catch(e){err=String(e)}
    };
    sampler.reset();sampler.setPhase('active');
    const ended=new Promise<void>(resolve=>{
     const frame=()=>{const now=performance.now(),s=stats();times.push(now-previous);previous=now;renderTimes.push(s.cpuRenderMs);draws.push(s.draws);frames++;
      if(err||now-start>=soakMs){app.off('frameend',frame);app.off('update',update);app.autoRender=false;resolve()}};
     app.on('update',update);app.on('frameend',frame);app.autoRender=true;
    });
    await ended;if(err)throw Error(err);
    const elapsedMs=previous-start,metrics=sampler.summarize('webgl2',false);
    check(elapsedMs>=soakMs&&frames>60&&draws.some(x=>x>0)&&steps>0&&sim.blockedCount===0,'RTX soak missing active frames');
    active={elapsedMs,frames,fps:frames*1000/elapsedMs,wallFrameMs:summary(times.slice(1)),renderCpuMs:summary(renderTimes),draws:summary(draws),walkedM:metres,walkSteps:steps,cycles,blocked:sim.blockedCount,heights:[Math.min(...poseSamples),Math.max(...poseSamples)],engine:{frames:metrics.frames,frameMs:metrics.frameMs,cpuRenderMs:metrics.cpuRenderMs,gpuMsUnpaired:metrics.gpuMs,gpuSamples:metrics.gpuSamples,vramEstimatedBytes:metrics.vramEstimatedBytes}};
    peak=containers.decodedResidencyDiagnostics;
    for(const p of parents.reverse())p.h.release();
   }
  }finally{lease.release();containers.clear();await draw();cleanup()}
  // 5 genuine workset reentries and render/retire on the last cycle.
  if(soakMs>0)for(let i=0;i<5;i++){
   const t=performance.now(),l=await loader.stageWorkset(envelope.chunkIds);
   try{check(l.ready()&&support.size===1027,'RTX reentry readiness');setCamera(base,yaw+(i%2?Math.PI:0));const f=await draw();check(f.draws>0,'RTX reentry invisible '+JSON.stringify({i,f}));reentries.push(performance.now()-t)}
   finally{l.release();containers.clear();await draw();cleanup()}
  }
  check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'RTX GPU object residual');
  return {cycle,renderer,resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],samples:'fresh app/device, driver cache not cleared',mountMs,cold,warm,active,hlodCount,peak,reentries,after:0,scope:'isolated real hardware 9-chunk candidate, no formal authority/mobile claim'};
 }finally{sampler.destroy();containers.clear();app.destroy();canvas.remove()}
}
