/** Whole-domain four-open candidate soak. Exact original scoped seam source
 * and all selected chunks in the domain, one app and ledger. No player grant.
 * Run on physical RTX only, not software or mobile emulation. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadJoinedUndergroundSelection,prepareJoinedApertureSource} from '../../../src/client/engine/world/joined-underground-selection';
import {loadJoinedUndergroundPartition} from '../../../src/client/engine/world/joined-underground-partition';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {FrameSampler} from '../../../src/client/engine/rendering/pipeline';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const foot=(p:readonly number[])=>({east:p[0],north:p[1],height:p[2]});
const summary=(v:number[])=>{const a=[...v].sort((x,y)=>x-y),p=(q:number)=>a[Math.max(0,Math.ceil(a.length*q)-1)]??null;return {n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1)??null}};
export async function runRtxFullDomain(domainId:string,crystalRoute:number[][],soakMs=60000){
 const selection=await loadJoinedUndergroundSelection(['mine','river','city','palace']);
 const partition=await loadJoinedUndergroundPartition(selection);
 const source=selection.oldSources.find(s=>s.domainId===domainId),route=source?.worldRoute??crystalRoute;
 const ids=selection.registry.chunks.filter(c=>c.domainId===domainId).map(c=>c.chunkId);
 check(ids.length>0&&route.length>1&&JSON.stringify(route[0])===JSON.stringify(route.at(-1))&&(source||domainId==='underground/crystal'),'domain soak route missing');
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;canvas.style.cssText='width:1920px;height:1080px;display:block';document.body.style.margin='0';document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false,powerPreference:'high-performance'});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer)&&gl.drawingBufferWidth===1920&&gl.drawingBufferHeight===1080,'not target RTX 1080p');
 const camera=new Entity('whole-domain-camera');camera.addComponent('camera',{clearColor:new Color(.02,.03,.04),nearClip:.05,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('whole-domain-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0),sampler=new FrameSampler(app);
 containers.enableVerifiedTextureSharing(selection.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',visualDependencies:selection.visualDependencies,yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true,worksetBudget:{visualBytes:64*1024*1024,supportBytes:16*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(selection.registry);loader.indexPartition(partition);
 const draw=()=>new Promise<number>(resolve=>{app.once('frameend',()=>resolve((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame));app.renderNextFrame=true});
 const setCamera=(p:{east:number;north:number;height:number},angle:number)=>{camera.setPosition(p.east,p.height+1.6,-p.north);camera.lookAt(new Vec3(p.east+Math.cos(angle),p.height+1.6,-p.north-Math.sin(angle)))};
 const controller=new AbortController();app.start();
 try{
  await draw();const initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures),roots=app.root.children.length;
  const startMount=performance.now();
  const companion=source?await prepareJoinedApertureSource({source,app,loader,containers,support,signal:controller.signal}):undefined;
  try{
   const lease=await loader.stageWorkset(ids,controller.signal);
   try{
    companion?.activateIsolatedReview(lease);check(lease.ready(),'whole domain not ready');
    const mountMs=performance.now()-startMount,stats=loader.report().chunks.filter(c=>ids.includes(c.chunkId));
    const instances=stats.reduce((n,c)=>n+c.runtime.sceneEntities,0),colliders=stats.reduce((n,c)=>n+c.runtime.colliders+c.runtime.blockers,0);
    check(stats.every(c=>c.state==='mounted')&&instances===selection.registry.chunks.filter(c=>ids.includes(c.chunkId)).reduce((n,c)=>n+c.instances.length,0),'whole domain count mismatch');
    const base=foot(route[0]),sim=new LocalWalkSim(base,support);sim.setDomainId(domainId);
    setCamera(base,Math.atan2(route[1][1]-base.north,route[1][0]-base.east));check(await draw()>0,'initial route invisible');
    const budget={...loader.worksetBudgetDiagnostics!},peak=containers.decodedResidencyDiagnostics,instancing=loader.instancingDiagnostics;
    const times:number[]=[],cpu:number[]=[],draws:number[]=[];
    let at=1,steps=0,metres=0,cycles=0,carry=0,frames=0,err:string|undefined;
    let previous=performance.now(),start=previous;
    const update=(dt:number)=>{
     if(err)return;
     try{
      carry+=Math.min(.1,Math.max(0,dt));while(carry>=1/60){
       const p=sim.pose,t=route[at],dx=t[0]-p.east,dn=t[1]-p.north,d=Math.hypot(dx,dn);
       if(d<.005){at++;if(at>=route.length){at=1;cycles++}continue}
       const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
       const q=sim.update(1/60,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
       carry-=1/60;steps++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
       check(q.grounded&&sim.blockedCount===0,'walk blocked '+JSON.stringify({domainId,at,q}));
      }
      const p=sim.pose,t=route[at];setCamera(p,Math.atan2(t[1]-p.north,t[0]-p.east)+.9*Math.sin((performance.now()-start)/1700));
     }catch(e){err=String(e)}
    };
    sampler.reset();sampler.setPhase('active');
    await new Promise<void>(resolve=>{
     const frame=()=>{const now=performance.now();times.push(now-previous);previous=now;cpu.push((app.stats as unknown as {cpuRenderTime:number}).cpuRenderTime);draws.push((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame);frames++;
      if(err||now-start>=soakMs){app.off('frameend',frame);app.off('update',update);app.autoRender=false;resolve()}};
     app.on('update',update);app.on('frameend',frame);app.autoRender=true;
    });
    if(err)throw Error(err);
    const elapsedMs=previous-start,engine=sampler.summarize('webgl2',false);
    check(elapsedMs>=soakMs&&frames>60&&steps>0&&draws.some(d=>d>0)&&sim.blockedCount===0,'soak missing activity');
    const active={elapsedMs,frames,fps:frames*1000/elapsedMs,wallFrameMs:summary(times.slice(1)),renderCpuMs:summary(cpu),draws:summary(draws),walkedM:metres,walkSteps:steps,cycles,blocked:sim.blockedCount,gpuMsUnpaired:engine.gpuMs,gpuSamples:engine.gpuSamples};
    lease.release();containers.clear();await draw();
    check(support.size===0&&support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&loader.instancingDiagnostics.bufferBytes===0&&app.root.children.length===roots,'whole domain resource leak');
    check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'whole domain device leak');
    return {renderer,resolution:[1920,1080],domainId,chunks:ids.length,instances,colliders,companion:!!source,mountMs,budget,peak,instancing,active,after:0,authority:'none'};
   }finally{lease.release()}
  }finally{companion?.release()}
 }finally{controller.abort();sampler.destroy();containers.clear();app.destroy();canvas.remove()}
}
