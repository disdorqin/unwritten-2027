/** Host frame-loop bridge for the fixed Friend Q2 first-turn module.
 * Only run under a real loading cover/input lock. No additional Application,
 * no direct app.render call outside the existing tick, no physics changes. */
import type {Application} from 'playcanvas';
import {collectSceneDrawInstances,planFirstTurnPrewarm,planMountedDelta,plannedInstances,createPrewarmSession,extendPrewarmSession,stepPrewarm,stepTextureUpload,type PrewarmBudget,type PrewarmStepResult,type TextureUploadBudget,type TextureUploadStepResult} from './q2/first-turn-prewarm';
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
 // Adaptive step width: total cover time is dominated by the step count, and each step also
 // waits a frame. Start at the caller's budget and widen while steps stay cheap.
 const adaptiveMaxGroups=Math.max(2, Math.min(16, budget.maxGroups*4));
 // Judge cost by the step's own render time, not the frame interval: the interval always
 // includes at least one rAF wait (~16.7 ms) and so can never look cheap.
 const adaptiveCheapMs=4, adaptiveExpensiveMs=14;
 let adaptiveGroups=budget.maxGroups;
 const guard=()=>{signal.throwIfAborted();if(owner.covered!==covered||!isLoadingCovered()||app.graphicsDevice.contextLost||performance.now()>=deadline)throw Error('covered prewarm guard lost or timed out')};
 guard();
 const started=performance.now(),instances=collectSceneDrawInstances(app),initialInstances=new Set(instances);
 const previous=options.mountedDelta?instances.filter(i=>covered.has(i)):[];
 const plan=options.mountedDelta?planMountedDelta(instances,covered):planFirstTurnPrewarm(instances),session=createPrewarmSession(plan);
 // Do not submit the already-warm scene once per delta group. Restore immediately after each synchronous draw.
 const renderDelta=(draw:()=>void)=>{const visible=previous.filter(i=>i.visible);try{for(const i of visible)i.visible=false;draw()}finally{for(const i of visible)i.visible=true}};
 const steps:Array<PrewarmStepResult & {draws:number|null;frameWallMs:number;driver:ReturnType<ReturnType<typeof observeDriverCalls>>;driverSites:DriverDelta;stepDrainMs?:number|null}>=[];
 const textureSteps:Array<TextureUploadStepResult & {driverSites:DriverDelta;stepDrainMs?:number|null}>=[];
 const drainStep=async()=>{const r=await drainCoveredGpu(app,{signal,isLoadingCovered,timeoutMs:Math.max(1,deadline-performance.now())});guard();absorb(true);return r.drainedMs};
 const beforeAuto=app.autoRender,beforeNext=app.renderNextFrame;
 // A streamed scene grows while this runs. Absorbing the growth keeps every finished group and
 // warms only the new instances. The previous guard threw here, which failed the whole prewarm
 // and left the first turn cold: on the real entry it reported "draw set changed" after 47.9 ms
 // with zero steps. `scheduled` is everything the plan already covers.
 const scheduled=new Set<Instance>(plan.groups.flatMap(g=>g.instances));
 let absorbedGroups=0;
 const absorb=(verifyOnly=false):number=>{
  const current=collectSceneDrawInstances(app);
  // Growth is normal: chunks mount progressively. Shrinking is not — an instance leaving the
  // draw set during the warm means it was unloaded or replaced, so continuing would warm
  // objects that no longer exist. Keep rejecting that, exactly as before, but only for
  // instances this run is responsible for.
  const live=new Set(current);
  for(const i of scheduled)if(!live.has(i))throw Error('prewarm draw set changed; retry with current workset');
  // An instance already covered by an earlier successful warm is not new work. Without this a
  // mounted-delta run would re-warm every resident instance instead of just the arrival.
  const fresh=current.filter(i=>!scheduled.has(i)&&!covered.has(i));
  if(fresh.length===0)return 0;
  if(verifyOnly)return fresh.length;
  const delta=planFirstTurnPrewarm(fresh);
  for(const g of delta.groups)for(const i of g.instances)scheduled.add(i);
  absorbedGroups+=extendPrewarmSession(session,delta).groups;
  return delta.groups.length;
 };
 app.autoRender=false;app.renderNextFrame=false;
 try{
  // Use the existing no-render host ticks. Q2's locked-engine Texture.upload
  // calls the real immediate backend upload; already-settled textures skip.
  while(!session.texturesDone){
   guard();absorb();if(textureSteps.length+steps.length>=maxSteps)throw Error('covered prewarm step cap reached');
   const row=await new Promise<(typeof textureSteps)[number]>((resolve,reject)=>{
    let pending=true;
    const cleanup=()=>{app.off('frameend',onEnd);signal.removeEventListener('abort',onAbort);clearTimeout(timer)};
    const fail=(e:unknown)=>{if(pending){pending=false;cleanup();reject(e)}};
    const onAbort=()=>fail(signal.reason??new DOMException('Aborted','AbortError'));
    const onEnd=()=>{
     if(!pending)return;
     let stop:ReturnType<typeof observeDriverCalls>|undefined;
     try{
      guard();absorb();stop=observeDriverCalls(app.graphicsDevice);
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
   guard();absorb();if(textureSteps.length+steps.length>=maxSteps)throw Error('covered prewarm step cap reached');
   const mark=performance.now();
   const stepBudget={...budget,maxGroups:adaptiveGroups};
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
      try{guard();absorb();stop=observeDriverCalls(app.graphicsDevice);result=stepPrewarm(session,{render:()=>renderDelta(()=>original.call(app)),budget:stepBudget});driverSites=stop.mark();driver=stop()}
      catch(e){stop?.();fail(e)}
    };
    const timer=setTimeout(()=>fail(new Error('covered prewarm frame timed out')),Math.max(1,deadline-performance.now()));
    signal.addEventListener('abort',onAbort,{once:true});app.on('frameend',onEnd);app.render=wrapped;app.renderNextFrame=true;
   });
   steps.push(row);options.onStep?.(row);
   // Widen while the step's own render stays cheap, shrink when it gets expensive. The frame
   // interval is useless here: it always contains an rAF wait, so it never looks cheap.
   if(row.renderMs<adaptiveCheapMs)adaptiveGroups=Math.min(adaptiveMaxGroups,adaptiveGroups+1);
   else if(row.renderMs>adaptiveExpensiveMs)adaptiveGroups=Math.max(1,Math.floor(adaptiveGroups/2));
   if(options.drainEachStep)row.stepDrainMs=await drainStep();
  }
  guard();
  // Settling passes: the last mounts can arrive while the final drain runs. Up to three rounds
  // absorb what appeared and warm it. This is topping up, not the main warm, so running out of
  // deadline here stops the top-up and reports the remainder instead of failing the whole warm —
  // the groups already covered are valid and the rest is picked up as a later mount delta.
  const liveGuard=()=>!signal.aborted&&owner.covered===covered&&isLoadingCovered()&&!app.graphicsDevice.contextLost&&performance.now()<deadline;
  let uncovered=absorb(true);
  for(let pass=0;uncovered>0&&pass<3&&liveGuard();pass++){
   absorb();
   while((!session.texturesDone||!session.done)&&liveGuard()){
    absorb();
    if(textureSteps.length+steps.length>=maxSteps)break;
    await new Promise<void>(resolve=>{const done=()=>{app.off('frameend',done);resolve()};app.on('frameend',done);app.renderNextFrame=true});
   }
   uncovered=absorb(true);
  }
  guard();
  const completion=await drainCoveredGpu(app,{signal,isLoadingCovered,timeoutMs:Math.max(1,deadline-performance.now())});
  guard();
  for(const i of plannedInstances(session.plan))covered.add(i);
  return {groups:session.plan.groups.length,instances:session.plan.totalInstances,skipped:session.plan.skipped,geometryBytes:session.plan.geometryBytes,textureBytes:session.plan.textureBytes,textureSteps,steps,drain:completion,wallMs:performance.now()-started,absorbedGroups,uncoveredAtEnd:uncovered};
 }finally{app.autoRender=beforeAuto;app.renderNextFrame=beforeNext}
}
