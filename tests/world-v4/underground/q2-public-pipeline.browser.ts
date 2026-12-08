/** Same public RenderPipeline and FrameSampler used by the candidate host.
 * Actual PC frame/driver evidence and source-preserving warm views; no separate renderer. */
import {Application,Color,Entity,Vec3,createGraphicsDevice,DEVICETYPE_WEBGL2,DEVICETYPE_WEBGPU} from 'playcanvas';
import {collectSceneDrawInstances} from '../../../src/client/engine/rendering/q2/first-turn-prewarm';
import {RenderPipeline,FrameSampler} from '../../../src/client/engine/rendering/pipeline';
import {loadCandidateRegistry,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const path='/models/world-v4/underground/runtime/';
export async function runQ2PublicPipeline(backend:'webgl2'|'webgpu'='webgl2',hardware=false,prewarmEnabled=false){
 const t0=performance.now(),canvas=document.createElement('canvas');
 canvas.width=hardware?1920:320;canvas.height=hardware?1080:180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[backend==='webgpu'?DEVICETYPE_WEBGPU:DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 check(backend==='webgpu'?device.isWebGPU:device.isWebGL2,'requested Q2 backend unavailable');
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;
 const render=new RenderPipeline(app,{backend,clusteredLighting:false,shadows:false,dayNight:false,weather:'none'}),sampler=new FrameSampler(app);
 app.scene.ambientLight=new Color(.7,.7,.7);
 const camera=new Entity('public-q2-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('public-q2-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const {registry,envelope}=await loadCandidateRegistry({envelopeUri:path+'c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'});
 const dependencies=await loadCandidateVisualDependencies({uri:path+'c-p01-closed.visual-dependencies.json',sha256:'0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8'},envelope);
 const containers=new ContainerRegistry(app,0,0),support=new SupportIndex();containers.enableVerifiedTextureSharing(envelope.resources);
 const loader=new DomainLoader({app,containers,support,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',visualDependencies:dependencies,yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true,worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});loader.index(registry);
 const tick=()=>new Promise<void>(resolve=>{app.once('frameend',()=>resolve());app.renderNextFrame=true});
 const views=[{p:[-46,-89.4,38],q:[-43,-89.6,15]},{p:[-43,-88.2,12],q:[-48,-90,35]},{p:[-40,-78,28],q:[-45,-90,23]}];
 const pose=(i:number)=>{const v=views[i];camera.setPosition(...v.p as [number,number,number]);camera.lookAt(new Vec3(...v.q as [number,number,number]))};
 const snapshot=()=>({v:containers.residencyDiagnostics.liveInstances,s:support.size,res:loader.worksetBudgetDiagnostics!.reservations});
 app.start();
 try{
  await tick();const baseBuffers=new Set(device.buffers),baseTextures=new Set(device.textures),rootCount=app.root.children.length;
  const endLoading=sampler.beginLoading();const tStage=performance.now();
  const lease=await loader.stageWorkset(['uw.c.connected.mine-m1']);
  try{
   const stageMs=performance.now()-tStage,source=snapshot(),rows=[];
   const origDraw=device.draw,origRender=app.render;
   let prewarm:Awaited<ReturnType<RenderPipeline['warmCoveredFirstTurn']>>|undefined;
   let cancelled=false;
   if(prewarmEnabled){
    pose(0);
    const captureState=()=>collectSceneDrawInstances(app).map(m=>[m,m.visible,m.cull] as const);
    const before=captureState();
    const verifyState=()=>check(before.every(([m,v,c])=>m.visible===v&&m.cull===c)&&app.render===origRender&&device.draw===origDraw&&JSON.stringify(snapshot())===JSON.stringify(source),'prewarm changed source or leaked hook');
    const abort=new AbortController();
    try{await render.warmCoveredFirstTurn(camera,{signal:abort.signal,isLoadingCovered:()=>true,maxSteps:256,onStep:()=>abort.abort()})}catch(e){cancelled=abort.signal.aborted}
    check(cancelled,'covered prewarm did not cancel');verifyState();
    prewarm=await render.warmCoveredFirstTurn(camera,{signal:new AbortController().signal,isLoadingCovered:()=>true,maxSteps:256});
    verifyState();check(prewarm.ready&&prewarm.prewarm.drain.status==='drained'&&prewarm.prewarm.steps.length>0,'covered prewarm not verified '+JSON.stringify(prewarm));
   }
   // Only run on the same camera before any player input; target views are
   // fixed by the source reviewer, not guessed or a teleport.
   for(const phase of ['cold','hot'] as const){
    pose(0);const savedPos=camera.getLocalPosition().clone(),savedRot=camera.getLocalRotation().clone(),times:number[]=[];
    let start=performance.now();
    const coverage=await render.warmShaderCoverage(camera,views.map(v=>({position:v.p as [number,number,number],target:v.q as [number,number,number]})),{signal:new AbortController().signal,isLoadingCovered:()=>true,onViewReady:()=>{const now=performance.now();times.push(now-start);start=now}});
    check(camera.getLocalPosition().equals(savedPos)&&camera.getLocalRotation().equals(savedRot),'warm coverage camera not restored');
    for(let i=0;i<coverage.rows.length;i++){
    const r=coverage.rows[i],wallMs=times[i];
    check(r.status==='rendered'&&r.q2?.nativeFrame&&r.q2.backend===backend&&r.q2.variants>0&&r.q2.ready>0,'native Q2 evidence missing '+JSON.stringify(r));
    check(r.q2!.failed===0&&device.draw===origDraw,'shader evidence failed or hook leaked '+JSON.stringify(r));
    check(JSON.stringify(snapshot())===JSON.stringify(source),'warm view changed V/S');
    rows.push({phase,view:i,wallMs,result:r});
    }
   }
   pose(0);const readyMs=performance.now()-t0;endLoading();
   sampler.reset();sampler.setPhase('active');app.autoRender=true;
   const activeStart=performance.now();
   for(let i=0;i<30;i++){pose(i%views.length);await new Promise<void>(resolve=>app.once('frameend',()=>resolve()))}
   app.autoRender=false;
   const scenario=sampler.captureScenario({phase:'hot-turn',iteration:1,sessionId:'C-Q2-public',conditionId:backend+'-mine-m1-'+canvas.width+'x'+canvas.height});
   check(scenario.active.count>=30,'missing actual active samples');
   const activeMs=performance.now()-activeStart;
   lease.release();containers.clear();await tick();
   const after=snapshot(),extraBuffers=[...device.buffers].filter(b=>!baseBuffers.has(b)),extraTextures=[...device.textures].filter(t=>!baseTextures.has(t));
   check(after.v===0&&after.s===0&&after.res===0&&app.root.children.length===rootCount&&extraTextures.length===0,'Q2 release leak');
   const parsers=app.loader.getHandler('container')?.parsers??[];
   const defaultBuffers=new Set(parsers.map(p=>(p as unknown as {_defaultMaterial?:{uniformBuffer:unknown}})._defaultMaterial?.uniformBuffer));
   const nonDefault=extraBuffers.filter(b=>!defaultBuffers.has(b));
   // WebGPU view and dynamic allocators can remain app-owned; disclose
   // exact count separately from per-asset registry residues.
   if(backend==='webgl2')check(nonDefault.length===0,'unexpected WebGL2 buffer after release '+JSON.stringify(nonDefault.map(b=>b.constructor.name)));
   return {backend,hardware,stageMs,readyMs,rows,prewarm,cancelled,source,scenario,activeMs,after,extraBuffers:extraBuffers.length,extraTextures:extraTextures.length,parserDefaultBuffers:extraBuffers.length-nonDefault.length};
  }finally{endLoading();lease.release();containers.clear()}
 }finally{sampler.destroy();render.destroy();app.destroy();canvas.remove()}
}
