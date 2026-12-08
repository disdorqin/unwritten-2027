import {runCosmosGpu} from './cosmos-gpu-runtime.browser';
import {runLightmap} from './lightmap-runtime.browser';
import {runHybridVisuals} from './hybrid-visual-runtime.browser';
import {runDecodedBudget} from './decoded-budget-runtime.browser';
import {runVerifiedTextures} from './verified-texture-runtime.browser';
import {runFullTextures} from './full-texture-runtime.browser';
import {runCampDoors} from './camp-door-runtime.browser';
import {runScaleHlod} from './scale-hlod-runtime.browser';
import {runApertureReview} from './aperture-runtime.browser';
import {runJoinedUndergroundSelection} from './joined-selection-runtime.browser';
import {runRtxFullDomain} from './rtx-full-domain.browser';
import {runRtxSoak} from './rtx-soak.browser';
import {runFullRoutes} from './full-route-runtime.browser';
import {runX02Walkway} from './x02-walkway-runtime.browser';
import {runLegacyTownRoute} from './legacy-town-route.browser';
import {runMirrorLake} from './mirror-lake-runtime.browser';
import {runIcePalace} from './ice-palace-runtime.browser';
import {runOriginalSkyCore} from './original-sky-core-runtime.browser';
import {runOriginalReturnShaft} from './original-return-shaft-runtime.browser';
import {runOriginalR30Corridors} from './original-r30-corridors.browser';
import {runOriginalTownOffice} from './original-town-office.browser';
import {runJointOriginalRuntime} from './joint-original-runtime.browser';
import {runQ2PublicPipeline} from './q2-public-pipeline.browser';
import {runOriginalFirstShaft} from './original-first-shaft-runtime.browser';
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateHlod} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry,configureDecoders} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
async function runPixels(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});
 app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('parity-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('parity-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;check(gl,'WebGL context required');
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const hlod=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-first.json',sha256:'2da7fb5aadb1198d0342bb194ccf7ec35951606cece7bd2244ec4a9123f4e238'},envelope);
 const chunkId='uw.c.connected.mine-m1';
 // Three fixed actual mine viewpoints. Coordinate conversion E/H/-N.
 const views=[{pos:[-46,-89.4,38],target:[-43,-89.6,15]},
  {pos:[-43,-88.2,12],target:[-48,-90,35]},
  {pos:[-40,-78,28],target:[-45,-90,23]}];
 const capture=async()=>{
  return new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
   app.once('frameend',()=>{
    const p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);
    resolve({pixels:p,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame});
   });app.renderNextFrame=true;
  });
 };
 app.start();
 async function variant(enabled:boolean){
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:enabled});
  loader.index(registry);
  const lease=await loader.stageWorkset([chunkId]);
  try{
   const stats=loader.instancingDiagnostics,frames=[];
   for(const v of views){
    camera.setPosition(...v.pos as [number,number,number]);camera.lookAt(new Vec3(...v.target));
    await capture(); // warm same camera before measurement
    frames.push(await capture());
   }
   return {frames,stats,colliders:support.size};
  }finally{lease.release();containers.clear()}
 }
 async function hlodVariant(){
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
    worksetBudget:{visualBytes:8*1024*1024,supportBytes:1024*1024,predictedBytes:0,predictedChunks:0}});
  loader.index(registry);
  const lease=await loader.stageWorkset([chunkId]);const s=support.size,sourceV=containers.residencyDiagnostics.liveInstances;
  const group=hlod.groups[0];
  try{
   camera.setPosition(...views[0].pos as [number,number,number]);camera.lookAt(new Vec3(...views[0].target));
   await capture();
   const baseBytes=loader.worksetBudgetDiagnostics!.visualBytes;
   let rejected=false;
   try{await loader.prepareHlodGroup(group,async()=>false)}catch{rejected=true}
   check(rejected&&support.size===s&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'failed HLOD warmup damaged source');
   const aborter=new AbortController();let cancelled=false;
   try{await loader.prepareHlodGroup(group,async(parent)=>{parent.enabled=true;aborter.abort();return true},aborter.signal)}catch{cancelled=true}
   check(cancelled&&support.size===s&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'cancelled HLOD warmup damaged source');
   const candidate=await loader.prepareHlodGroup(group,async(parent,signal)=>{
    // Isolated test loading frame: render the real parent with original
    // coverage retained. No production camera or pointer lock.
    parent.enabled=true;const frame=await capture();parent.enabled=false;
    signal.throwIfAborted();
    const program=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;
    return frame.draws>0&&!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)===true;
   });
   check(candidate.mode==='children'&&support.size===s,'HLOD staging changed source');
   check(loader.worksetBudgetDiagnostics!.visualBytes===baseBytes+group.bytes,'HLOD overlap not reserved');
   const frameInput={distance:30,fovY:75*Math.PI/180,viewportHeight:180};
   check(candidate.update(frameInput)==='parent','HLOD parent not selected by real SSE');
   const frames=[];
   for(const v of views){camera.setPosition(...v.pos as [number,number,number]);camera.lookAt(new Vec3(...v.target));await capture();frames.push(await capture())}
   check(support.size===s&&containers.residencyDiagnostics.liveInstances===sourceV+1,'HLOD changed S/semantic child leases');
   check(candidate.update({...frameInput,distance:1e-6})==='children','HLOD high SSE did not restore children');
   check(candidate.update(frameInput)==='parent'&&candidate.update({...frameInput,forceChildren:true})==='children','HLOD explicit near protection failed');
   camera.setPosition(...views[0].pos as [number,number,number]);camera.lookAt(new Vec3(...views[0].target));await capture();const restored=await capture();
   candidate.update(frameInput); // exercise automatic release while parent selected
   return {frames,restored,colliders:s,group:{members:group.members.length,primitivesBefore:group.primitivesBefore,primitivesAfter:group.primitivesAfter,worldErrorM:group.worldErrorM}};
  }finally{lease.release();containers.clear();check(support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'HLOD exit leaked')}
 }
 try{
  const baseline=await variant(false),optimized=await variant(true),parent=await hlodVariant();
  check(optimized.stats.clusters>0,'no actual GPU instance batch');
  check(baseline.colliders===optimized.colliders&&support.size===0,'physics changed');
  const results=baseline.frames.map((b,i)=>{
   const a=optimized.frames[i];let changed=0,big=0,sum=0,nonBackground=0;
   for(let j=0;j<b.pixels.length;j+=4){
    const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));
    if(d)changed++;if(d>8)big++;sum+=d;
    if(Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-b.pixels[k])))>8)nonBackground++;
   }
   const total=b.pixels.length/4;return {baselineDraws:b.draws,optimizedDraws:a.draws,changedFraction:changed/total,largeDiffFraction:big/total,meanMaxChannelDelta:sum/total,nonBackground};
  });
  check(results.some(r=>r.optimizedDraws<r.baselineDraws&&r.nonBackground>500),'no observable draw reduction on rendered geometry');
  check(results.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5),'pixel parity failed '+JSON.stringify(results));
  const parentResults=baseline.frames.map((b,i)=>{
   const a=parent.frames[i];let big=0,sum=0;
   for(let j=0;j<b.pixels.length;j+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));if(d>8)big++;sum+=d}
   const total=b.pixels.length/4;return {baselineDraws:b.draws,parentDraws:a.draws,largeDiffFraction:big/total,meanMaxChannelDelta:sum/total};
  });
  check(parentResults.some(r=>r.parentDraws<r.baselineDraws),'no HLOD real draw reduction');
  check(parentResults.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5),'HLOD pixel parity failed '+JSON.stringify(parentResults));
  check(parent.restored.pixels.every((v,i)=>v===baseline.frames[0].pixels[i]),'restored children pixels differ');
  return {renderer,backend:device.deviceType,stats:optimized.stats,results,hlod:{group:parent.group,results:parentResults,restoredExact:true},colliders:optimized.colliders,after:support.size};
 }finally{app.destroy()}
}
/** All 13 source-matched P01 groups, isolated per chunk. A failed pixel
 * or culling gate is an explicit hold, not an automatic selection. */
async function runHlodSet(route:number[][]){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});
 app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('hlod-set-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('hlod-set-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const manifest=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-review.json',sha256:'07564c749693f4cec51edf273d19bb76aea19f9da296f1ac37efe23a05ca39b1'},envelope);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
  worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);app.start();
 const capture=async()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const rows:{id:string;pass:boolean;parity:boolean;benefit:boolean;restoredExact:boolean;members:number;primitivesBefore:number;primitivesAfter:number;worldErrorM:number;sourceS:number;results:{before:number;after:number;largeDiffFraction:number;meanMaxChannelDelta:number;nonBackground:number}[]}[]=[];
 try{
  for(const group of manifest.groups){
   const lease=await loader.stageWorkset([group.chunkId]);const sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances,base=loader.worksetBudgetDiagnostics!.visualBytes;
   try{
    const roots=loader.getSlot(group.chunkId)!.mounted!.roots.filter(r=>group.members.some(m=>m.instanceId===r.name));
    const meshes=roots.flatMap(r=>(r.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]));
    check(meshes.length===group.primitivesBefore,'unexpected source primitive count '+group.id);
    const bounds=meshes.reduce((b,m)=>{b.add(m.aabb);return b},meshes[0].aabb.clone());
    const center=bounds.center,half=bounds.halfExtents,floor=bounds.getMin().y;
    const x=Math.max(2,half.x*.7),z=Math.max(2,half.z*.7),y=floor+1.55;
    const views=[
      {pos:new Vec3(center.x-x,y,center.z+z*.2),target:new Vec3(center.x+x,y-.1,center.z-z*.2)},
      {pos:new Vec3(center.x+x*.2,y,center.z-z),target:new Vec3(center.x-x*.2,y-.2,center.z+z)},
      {pos:new Vec3(center.x+x*1.25,center.y+Math.max(2,half.y*.8),center.z+z*1.25),target:center.clone()}
    ];
    const frameAt=async(v:typeof views[number])=>{camera.setPosition(v.pos);camera.lookAt(v.target);await capture();return capture()};
    const before:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)before.push(await frameAt(v));
    const candidate=await loader.prepareHlodGroup(group,async(parent,signal)=>{
     parent.enabled=true;const frame=await capture();parent.enabled=false;signal.throwIfAborted();
     const program=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;
     return frame.draws>0&&!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)===true;
    });
    const selected=candidate.update({distance:30,fovY:75*Math.PI/180,viewportHeight:180});
    check(selected==='parent','parent did not select '+group.id);
    const after:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)after.push(await frameAt(v));
    candidate.update({distance:30,fovY:75*Math.PI/180,viewportHeight:180,forceChildren:true});
    const restored=await frameAt(views[0]);
    const exact=restored.pixels.every((v,i)=>v===before[0].pixels[i]);
    const results=before.map((b,i)=>{
     let big=0,sum=0,nonBackground=0;const a=after[i];
     for(let j=0;j<b.pixels.length;j+=4){
      const diff=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));if(diff>8)big++;sum+=diff;
      if(Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-b.pixels[k])))>8)nonBackground++;
     }
     return {before:b.draws,after:a.draws,largeDiffFraction:big/(b.pixels.length/4),meanMaxChannelDelta:sum/(b.pixels.length/4),nonBackground};
    });
    const parity=exact&&results.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5);
    const beforeDraws=results.reduce((n,r)=>n+r.before,0),afterDraws=results.reduce((n,r)=>n+r.after,0);
    const benefit=beforeDraws>afterDraws&&results.some(r=>r.before>r.after&&r.nonBackground>500);
    check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV+1,'HLOD changed source S/V');
    check(loader.worksetBudgetDiagnostics!.visualBytes===base+group.bytes,'HLOD budget not counted');
    candidate.release();
    check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===base,'HLOD release damaged source');
    rows.push({id:group.id,pass:parity&&benefit,parity,benefit,restoredExact:exact,members:group.members.length,primitivesBefore:group.primitivesBefore,primitivesAfter:group.primitivesAfter,worldErrorM:group.worldErrorM,sourceS,results});
   }finally{lease.release();containers.clear();check(support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0,'HLOD set exit leaked')}
  }
  const selected=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json',sha256:'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e'},envelope);
  check(selected.groups.length===12&&selected.groups.every(g=>rows.some(r=>r.id===g.id&&r.pass)),'selected HLOD group lost its pixel gate');
  const workset=await loader.stageWorkset(envelope.chunkIds);
  let combined:unknown;
  try{
   const sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances,baseBytes=loader.worksetBudgetDiagnostics!.visualBytes;
   const views=[0,2,4,6,8,10].map(i=>{const a=route[i],b=route[i+1];return {pos:new Vec3(a[0],a[2]+1.6,-a[1]),target:new Vec3(b[0],b[2]+1.6,-b[1])}});
   const at=async(v:typeof views[number])=>{camera.setPosition(v.pos);camera.lookAt(v.target);await capture();return capture()};
   const before:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)before.push(await at(v));
   const leases=[];
   for(const g of selected.groups)leases.push(await loader.prepareHlodGroup(g,async(parent,signal)=>{
     parent.enabled=true;const frame=await capture();parent.enabled=false;signal.throwIfAborted();
     const program=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;
     return frame.draws>0&&!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)===true;
   }));
   const view={distance:30,fovY:75*Math.PI/180,viewportHeight:180};
   check(leases.every(l=>l.update(view)==='parent'),'combined HLOD selection incomplete');
   const after:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)after.push(await at(v));
   for(const l of leases)l.update({...view,forceChildren:true});
   const restored=await at(views[0]);
   const results=before.map((b,i)=>{
    let big=0,sum=0;const a=after[i];
    for(let j=0;j<b.pixels.length;j+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));if(d>8)big++;sum+=d}
    return {before:b.draws,after:a.draws,largeDiffFraction:big/(b.pixels.length/4),meanMaxChannelDelta:sum/(b.pixels.length/4)};
   });
   const restoredExact=restored.pixels.every((v,i)=>v===before[0].pixels[i]);
   check(sourceS===1027&&sourceV===322&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV+12,'combined HLOD source V/S mismatch');
   check(loader.worksetBudgetDiagnostics!.visualBytes===baseBytes+selected.groups.reduce((n,g)=>n+g.bytes,0),'combined parent overlap budget');
   const pass=restoredExact&&results.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5)&&results.reduce((n,r)=>n+r.after,0)<results.reduce((n,r)=>n+r.before,0);
   combined={pass,restoredExact,sourceS,sourceV,parentCount:leases.length,extraEncodedBytes:loader.worksetBudgetDiagnostics!.visualBytes-baseBytes,results};
   for(const l of leases)l.update(view); // release while selected
  }finally{workset.release();containers.clear();check(support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'combined HLOD exit leaked')}
  return {renderer,groups:rows,combined,after:support.size};
 }finally{app.destroy()}
}
async function runDeviceRecovery(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});
 app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('recovery-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 camera.setPosition(-46,-89.4,38);camera.lookAt(new Vec3(-43,-89.6,15));
 const light=new Entity('recovery-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const lose=gl.getExtension('WEBGL_lose_context');check(lose,'WEBGL_lose_context unavailable');
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 let epoch=0;
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true,
   resourceIdentity:()=>({backendGeneration:'webgl2',deviceGeneration:epoch}),worksetBudget:{visualBytes:8*1024*1024,supportBytes:1024*1024,predictedBytes:0,predictedChunks:0}});
 const {registry}=await loadCandidateRegistry(pin);loader.index(registry);
 const chunkId='uw.c.connected.mine-m1',domain='underground/mine';
 const snapshot=()=>({s:support.size,v:containers.residencyDiagnostics.liveInstances,bytes:loader.worksetBudgetDiagnostics!.visualBytes,
  buffer:loader.instancingDiagnostics.bufferBytes,resources:containers.loadedCount});
 const capture=async()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const event=(name:string)=>new Promise<void>((resolve,reject)=>{
  const on=()=>{clearTimeout(timer);resolve()};const timer=setTimeout(()=>{device.off(name,on);reject(Error('device event timed out: '+name))},12000);
  device.once(name,on);
 });
 app.start();
 try{
  const mounted=await loader.mountChunk(chunkId,{requireReady:true});check(mounted.state==='mounted','initial V/S unavailable');
  await capture();const before=await capture(),initial=snapshot();
  const lost=event('devicelost');lose!.loseContext();await lost;
  check(gl.isContextLost(),'actual context was not lost');epoch++;loader.cancelVisualRecovery();
  check(support.size===initial.s,'S disappeared on device loss');
  const restored=event('devicerestored');
  // Restore only after the actual engine loss callback completed.
  await new Promise(r=>setTimeout(r,100));lose!.restoreContext();await restored;
  check(!gl.isContextLost(),'actual context was not restored');
  const reports=await loader.refreshMountedResources();
  check(reports.length===1&&reports[0].state==='mounted'&&!reports[0].error,'actual restored V tier failed '+JSON.stringify(reports));
  await capture();const after=await capture(),recovered=snapshot();
  check(JSON.stringify(initial)===JSON.stringify(recovered),'device recovery resources did not return to steady state');
  let big=0,sum=0;for(let j=0;j<before.pixels.length;j+=4){
   const d=Math.max(...[0,1,2].map(k=>Math.abs(before.pixels[j+k]-after.pixels[j+k])));if(d>8)big++;sum+=d;
  }
  const largeDiffFraction=big/(before.pixels.length/4),meanMaxChannelDelta=sum/(before.pixels.length/4);
  check(largeDiffFraction<.005&&meanMaxChannelDelta<.5,'recovered pixel parity failed');
  loader.exitDomain(domain);containers.clear();
  const released=snapshot();check(Object.values(released).every(x=>x===0),'device recovery exit leak');
  return {renderer,epoch,lost:true,restored:true,initial,recovered,released,drawsBefore:before.draws,drawsAfter:after.draws,largeDiffFraction,meanMaxChannelDelta};
 }finally{loader.cancelVisualRecovery();loader.exitDomain(domain);containers.clear();app.destroy()}
}
async function runMeshoptSet(route:number[][]){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});
 app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('meshopt-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('meshopt-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const raw=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json',sha256:'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e'},envelope);
 const compressed=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-meshopt.json',sha256:'e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4'},envelope);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
  worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);app.start();
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const views=[0,2,4,6,8,10].map(i=>{const a=route[i],b=route[i+1];return {pos:new Vec3(a[0],a[2]+1.6,-a[1]),target:new Vec3(b[0],b[2]+1.6,-b[1])}});
 const at=async(v:typeof views[number])=>{camera.setPosition(v.pos);camera.lookAt(v.target);await capture();return capture()};
 const warm=async(parent:Entity,signal:AbortSignal)=>{
   parent.enabled=true;const frame=await capture();parent.enabled=false;signal.throwIfAborted();
   const program=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;
   return frame.draws>0&&!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)===true;
 };
 const workset=await loader.stageWorkset(envelope.chunkIds);
 const baseBytes=loader.worksetBudgetDiagnostics!.visualBytes,sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances;
 try{
  const baseline=await at(views[0]);
  const validGroup=raw.groups[0];
  check(validGroup.images.length>0,'fixture missing external HLOD images');
  const invalidGroups=[
   {...validGroup,images:validGroup.images.slice(1)},
   {...validGroup,images:validGroup.images.map((p,i)=>i===0?{...p,sha256:'0'.repeat(64)}:p)},
  ];
  const closureRejects:string[]=[];
  for(const g of invalidGroups){
   try{const invalid=await loader.prepareHlodGroup(g,warm);invalid.release()}catch(e){closureRejects.push(String(e))}
  }
  check(closureRejects.length===2&&closureRejects[0].includes('unverified external GLB image')&&closureRejects[1].includes('integrity mismatch'),'HLOD closure not enforced '+JSON.stringify(closureRejects));
  check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'HLOD closure refusal damaged source');
  let decoderDenied=false;
  try{const unsupported=await loader.prepareHlodGroup(compressed.groups[0],warm);unsupported.release()}catch{decoderDenied=true}
  check(decoderDenied,'compressed HLOD decoded without configured decoder');
  check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'decoder failure damaged source');
  const baselineAfter=await at(views[0]);check(baselineAfter.pixels.every((v,i)=>v===baseline.pixels[i]),'decoder failure changed original pixels');
  async function variant(manifest:typeof raw){
   const leases=[],start=performance.now();
   for(const group of manifest.groups)leases.push(await loader.prepareHlodGroup(group,warm));
   const stageMs=performance.now()-start;
   const view={distance:30,fovY:75*Math.PI/180,viewportHeight:180};
   check(leases.every(l=>l.update(view)==='parent'),'HLOD selection incomplete');
   const frames:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)frames.push(await at(v));
   const extraBytes=loader.worksetBudgetDiagnostics!.visualBytes-baseBytes;
   check(sourceS===1027&&sourceV===322&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV+12,'V/S changed');
   check(extraBytes===manifest.groups.reduce((n,g)=>n+g.bytes,0),'wrong encoded-byte accounting');
   for(const l of leases)l.release();
   check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'release leaked parent');
   const restored=await at(views[0]);
   check(restored.pixels.every((v,i)=>v===baseline.pixels[i]),'original V did not restore');
   return {frames,extraBytes,stageMs};
  }
  const uncompressed=await variant(raw);
  await configureDecoders({meshopt:{bundled:true}});
  const encoded=await variant(compressed);
  const parity=uncompressed.frames.map((f,i)=>({drawsRaw:f.draws,drawsMeshopt:encoded.frames[i].draws,exact:f.pixels.every((v,j)=>v===encoded.frames[i].pixels[j])}));
  check(parity.every(p=>p.exact&&p.drawsRaw===p.drawsMeshopt),'compressed actual pixels or draw count changed');
  return {renderer,decoderDenied,closureRejects,sourceS,sourceV,rawBytes:uncompressed.extraBytes,meshoptBytes:encoded.extraBytes,stageMsRaw:uncompressed.stageMs,stageMsMeshopt:encoded.stageMs,parity};
 }finally{workset.release();containers.clear();check(support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'meshopt exit leaked');app.destroy()}
}
Object.assign(window,{runInstancingPixels:runPixels,runHlodSet,runDeviceRecovery,runCosmosGpu,runMeshoptSet,runLightmap,runHybridVisuals,runDecodedBudget,runVerifiedTextures,runFullTextures,runCampDoors,runScaleHlod,runApertureReview,runJoinedUndergroundSelection,runRtxSoak,runRtxFullDomain,runFullRoutes,runX02Walkway,runLegacyTownRoute,runMirrorLake,runIcePalace,runOriginalSkyCore,runOriginalReturnShaft,runOriginalFirstShaft,runOriginalR30Corridors,runOriginalTownOffice,runJointOriginalRuntime,runQ2PublicPipeline});
