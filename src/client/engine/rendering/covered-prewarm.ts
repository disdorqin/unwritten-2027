/** Host frame-loop bridge for the fixed Friend Q2 first-turn module.
 * Only run under a real loading cover/input lock. No additional Application,
 * no direct app.render call outside the existing tick, no physics changes. */
import type {Application} from 'playcanvas';
import {collectSceneDrawInstances,planFirstTurnPrewarm,planMountedDelta,plannedInstances,createPrewarmSession,stepPrewarm,stepTextureUpload,type PrewarmBudget,type PrewarmStepResult,type TextureUploadBudget,type TextureUploadStepResult} from './q2/first-turn-prewarm';
import {createGpuDrain,awaitGpuDrain,type DrainableDevice} from './q2/gpu-drain';
import {observeDriverCalls,type DriverDelta} from './q2/driver-observer';

export interface CoveredPrewarmOptions {
 /** True only for newly mounted resources under the same pass/quality settings. */
 mountedDelta?:boolean;
 signal:AbortSignal;
 isLoadingCovered:()=>boolean;
 budget?:PrewarmBudget;
 textureBudget?:TextureUploadBudget;
 /** Optional attribution: settle each submitted step before the next. */
 drainEachStep?:boolean;
 onTextureStep?:(step:TextureUploadStepResult)=>void;
 maxSteps?:number;
 timeoutMs?:number;
 onStep?:(step:PrewarmStepResult)=>void;
}
/** Fence submitted work, even after the ordinary full frame. Yield without
 * rendering extra frames; hidden tabs must still honour the timeout. */
export async function drainCoveredGpu(app:Application,options:Pick<CoveredPrewarmOptions,'signal'|'isLoadingCovered'|'timeoutMs'>){
 const {signal,isLoadingCovered}=options,deadline=performance.now()+(options.timeoutMs??20000);
 if(typeof requestAnimationFrame!=='function'||typeof cancelAnimationFrame!=='function')throw Error('covered GPU drain requires browser frame scheduling');
 const guard=()=>{signal.throwIfAborted();if(!isLoadingCovered()||app.graphicsDevice.contextLost||performance.now()>=deadline)throw Error('covered GPU drain guard lost or timed out')};
 guard();
 const drain=createGpuDrain(app.graphicsDevice as unknown as DrainableDevice);
 try{
  const completion=await awaitGpuDrain(drain,()=>new Promise<void>((resolve,reject)=>{
   if(signal.aborted){reject(signal.reason);return}
   let id=0;let timer:ReturnType<typeof setTimeout>;
   const clean=()=>{cancelAnimationFrame(id);clearTimeout(timer);signal.removeEventListener('abort',abort)};
   const abort=()=>{clean();reject(signal.reason)};
   signal.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>{clean();reject(Error('covered GPU drain frame timed out'))},Math.max(1,deadline-performance.now()));
   id=requestAnimationFrame(()=>{clean();try{guard();resolve()}catch(e){reject(e)}});
  }),{timeoutMs:Math.max(1,deadline-performance.now())});
  guard();if(completion.status!=='drained')throw Error('actual prewarm GPU drain not confirmed: '+completion.status);
  return completion;
 }finally{drain.cancel()}
}
// Only a completed GPU fence proves coverage. Weak membership never retains unmounted assets.
type Instance=ReturnType<typeof collectSceneDrawInstances>[number];
const byDevice=new WeakMap<Application['graphicsDevice'],{covered:WeakSet<Instance>;busy:boolean}>();
function coverage(app:Application){
 const device=app.graphicsDevice;
 let owner=byDevice.get(device);
 if(!owner){
  const state={covered:new WeakSet<Instance>(),busy:false};
  device.on?.('devicelost',()=>{state.covered=new WeakSet()});
  byDevice.set(device,state);owner=state;
 }
 return owner;
}
export function invalidateCoveredPrewarm(app:Application){coverage(app).covered=new WeakSet()}
export async function runCoveredPrewarm(app:Application,options:CoveredPrewarmOptions){
 const owner=coverage(app);
 if(owner.busy)throw Error('covered prewarm already running');
 owner.busy=true;
 try{return await runExclusive(app,options,owner)}finally{owner.busy=false}
}
async function runExclusive(app:Application,options:CoveredPrewarmOptions,owner:ReturnType<typeof coverage>){
 const {signal,isLoadingCovered}=options;
 const deadline=performance.now()+(options.timeoutMs??20000);
 const maxSteps=options.maxSteps??120;
 const budget={maxGroups:options.budget?.maxGroups??2,maxBytes:options.budget?.maxBytes??8*1024*1024};
 const textureBudget={maxTextures:options.textureBudget?.maxTextures??4,maxBytes:options.textureBudget?.maxBytes??4*1024*1024};
 if(!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>512||!Number.isSafeInteger(budget.maxGroups)||budget.maxGroups<1||!Number.isFinite(budget.maxBytes)||budget.maxBytes<1||!Number.isSafeInteger(textureBudget.maxTextures)||textureBudget.maxTextures<1||!Number.isFinite(textureBudget.maxBytes)||textureBudget.maxBytes<1||!Number.isFinite(deadline))throw Error('invalid covered prewarm limits');
 const covered=owner.covered;
 const guard=()=>{signal.throwIfAborted();if(owner.covered!==covered||!isLoadingCovered()||app.graphicsDevice.contextLost||performance.now()>=deadline)throw Error('covered prewarm guard lost or timed out')};
 guard();
 const started=performance.now(),instances=collectSceneDrawInstances(app),initialInstances=new Set(instances);
 const previous=options.mountedDelta?instances.filter(i=>covered.has(i)):[];
 const plan=options.mountedDelta?planMountedDelta(instances,covered):planFirstTurnPrewarm(instances),session=createPrewarmSession(plan);
 // Do not submit the already-warm scene once per delta group. Restore immediately after each synchronous draw.
 const renderDelta=(draw:()=>void)=>{const visible=previous.filter(i=>i.visible);try{for(const i of visible)i.visible=false;draw()}finally{for(const i of visible)i.visible=true}};
 const steps:Array<PrewarmStepResult & {draws:number|null;frameWallMs:number;driver:ReturnType<ReturnType<typeof observeDriverCalls>>;driverSites:DriverDelta;stepDrainMs?:number|null}>=[];
 const textureSteps:Array<TextureUploadStepResult & {driverSites:DriverDelta;stepDrainMs?:number|null}>=[];
 const drainStep=async()=>{const r=await drainCoveredGpu(app,{signal,isLoadingCovered,timeoutMs:Math.max(1,deadline-performance.now())});guard();sameScene();return r.drainedMs};
 const beforeAuto=app.autoRender,beforeNext=app.renderNextFrame;
 const sameScene=()=>{const current=collectSceneDrawInstances(app);if(current.length!==initialInstances.size||current.some(i=>!initialInstances.has(i)))throw Error('prewarm draw set changed; retry with current workset')};
 app.autoRender=false;app.renderNextFrame=false;
 try{
  // Use the existing no-render host ticks. Q2's locked-engine Texture.upload
  // calls the real immediate backend upload; already-settled textures skip.
  while(!session.texturesDone){
   guard();sameScene();if(textureSteps.length+steps.length>=maxSteps)throw Error('covered prewarm step cap reached');
   const row=await new Promise<(typeof textureSteps)[number]>((resolve,reject)=>{
    let pending=true;
    const cleanup=()=>{app.off('frameend',onEnd);signal.removeEventListener('abort',onAbort);clearTimeout(timer)};
    const fail=(e:unknown)=>{if(pending){pending=false;cleanup();reject(e)}};
    const onAbort=()=>fail(signal.reason??new DOMException('Aborted','AbortError'));
    const onEnd=()=>{
     if(!pending)return;
     let stop:ReturnType<typeof observeDriverCalls>|undefined;
     try{
      guard();sameScene();stop=observeDriverCalls(app.graphicsDevice);
      const result=stepTextureUpload(session,{budget:textureBudget}),driverSites=stop.mark();
      pending=false;cleanup();resolve({...result,driverSites});
     }catch(e){fail(e)}finally{stop?.()}
    };
    const timer=setTimeout(()=>fail(Error('covered texture step timed out')),Math.max(1,deadline-performance.now()));
    signal.addEventListener('abort',onAbort,{once:true});app.on('frameend',onEnd);
   });
   textureSteps.push(row);options.onTextureStep?.(row);
   if(options.drainEachStep&&row.uploaded)row.stepDrainMs=await drainStep();
  }
  while(!session.done){
   guard();sameScene();if(textureSteps.length+steps.length>=maxSteps)throw Error('covered prewarm step cap reached');
   const mark=performance.now();
   const row=await new Promise<(typeof steps)[number]>((resolve,reject)=>{
    const original=app.render,hadOwn=Object.prototype.hasOwnProperty.call(app,'render');
    let pending=true,result:PrewarmStepResult|undefined,driver:ReturnType<ReturnType<typeof observeDriverCalls>>|undefined,driverSites:DriverDelta|undefined;
    const restore=()=>{if(app.render===wrapped){if(hadOwn)app.render=original;else delete (app as unknown as {render?:unknown}).render}};
    const cleanup=()=>{restore();app.off('frameend',onEnd);signal.removeEventListener('abort',onAbort);clearTimeout(timer)};
    const fail=(e:unknown)=>{if(!pending)return;pending=false;cleanup();app.renderNextFrame=false;reject(e)};
    const onAbort=()=>fail(signal.reason??new DOMException('Aborted','AbortError'));
    const onEnd=()=>{if(!pending||!result||!driver||!driverSites)return;pending=false;cleanup();const d=(app.graphicsDevice as unknown as {_drawCallsPerFrame?:number})._drawCallsPerFrame;resolve({...result,draws:typeof d==='number'?d:null,frameWallMs:performance.now()-mark,driver,driverSites})};
    const wrapped=()=>{
      restore();
      let stop:ReturnType<typeof observeDriverCalls>|undefined;
      try{guard();sameScene();stop=observeDriverCalls(app.graphicsDevice);result=stepPrewarm(session,{render:()=>renderDelta(()=>original.call(app)),budget});driverSites=stop.mark();driver=stop()}
      catch(e){stop?.();fail(e)}
    };
    const timer=setTimeout(()=>fail(new Error('covered prewarm frame timed out')),Math.max(1,deadline-performance.now()));
    signal.addEventListener('abort',onAbort,{once:true});app.on('frameend',onEnd);app.render=wrapped;app.renderNextFrame=true;
   });
   steps.push(row);options.onStep?.(row);
   if(options.drainEachStep)row.stepDrainMs=await drainStep();
  }
  guard();sameScene();
  const completion=await drainCoveredGpu(app,{signal,isLoadingCovered,timeoutMs:Math.max(1,deadline-performance.now())});
  guard();sameScene();
  for(const i of plannedInstances(plan))covered.add(i);
  return {groups:plan.groups.length,instances:plan.totalInstances,skipped:plan.skipped,geometryBytes:plan.geometryBytes,textureBytes:plan.textureBytes,textureSteps,steps,drain:completion,wallMs:performance.now()-started};
 }finally{app.autoRender=beforeAuto;app.renderNextFrame=beforeNext}
}
