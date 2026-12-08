/** Host frame-loop bridge for the fixed Friend Q2 first-turn module.
 * Only run under a real loading cover/input lock. No additional Application,
 * no direct app.render call outside the existing tick, no physics changes. */
import type {Application} from 'playcanvas';
import {collectSceneDrawInstances,planFirstTurnPrewarm,createPrewarmSession,stepPrewarm,type PrewarmBudget,type PrewarmStepResult} from './q2/first-turn-prewarm';
import {createGpuDrain,awaitGpuDrain,type DrainableDevice} from './q2/gpu-drain';
import {observeDriverCalls} from '../../../../tools/voxel-tavern/q2-gpu-harness-frame';

export interface CoveredPrewarmOptions {
 signal:AbortSignal;
 isLoadingCovered:()=>boolean;
 budget?:PrewarmBudget;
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
export async function runCoveredPrewarm(app:Application,options:CoveredPrewarmOptions){
 const {signal,isLoadingCovered}=options;
 const deadline=performance.now()+(options.timeoutMs??20000);
 const maxSteps=options.maxSteps??120;
 const budget={maxGroups:options.budget?.maxGroups??2,maxBytes:options.budget?.maxBytes??8*1024*1024};
 if(!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>512||!Number.isSafeInteger(budget.maxGroups)||budget.maxGroups<1||!Number.isFinite(budget.maxBytes)||budget.maxBytes<1||!Number.isFinite(deadline))throw Error('invalid covered prewarm limits');
 const guard=()=>{signal.throwIfAborted();if(!isLoadingCovered()||app.graphicsDevice.contextLost||performance.now()>=deadline)throw Error('covered prewarm guard lost or timed out')};
 guard();
 const started=performance.now(),plan=planFirstTurnPrewarm(collectSceneDrawInstances(app)),session=createPrewarmSession(plan);
 const initialInstances=new Set(collectSceneDrawInstances(app));
 const steps:Array<PrewarmStepResult & {draws:number|null;frameWallMs:number;driver:ReturnType<ReturnType<typeof observeDriverCalls>>}>=[];
 const beforeAuto=app.autoRender,beforeNext=app.renderNextFrame;
 const sameScene=()=>{const current=collectSceneDrawInstances(app);if(current.length!==initialInstances.size||current.some(i=>!initialInstances.has(i)))throw Error('prewarm draw set changed; retry with current workset')};
 app.autoRender=false;app.renderNextFrame=false;
 try{
  while(!session.done){
   guard();sameScene();if(steps.length>=maxSteps)throw Error('covered prewarm step cap reached');
   const mark=performance.now();
   const row=await new Promise<(typeof steps)[number]>((resolve,reject)=>{
    const original=app.render,hadOwn=Object.prototype.hasOwnProperty.call(app,'render');
    let pending=true,result:PrewarmStepResult|undefined,driver:ReturnType<ReturnType<typeof observeDriverCalls>>|undefined;
    const restore=()=>{if(app.render===wrapped){if(hadOwn)app.render=original;else delete (app as unknown as {render?:unknown}).render}};
    const cleanup=()=>{restore();app.off('frameend',onEnd);signal.removeEventListener('abort',onAbort);clearTimeout(timer)};
    const fail=(e:unknown)=>{if(!pending)return;pending=false;cleanup();app.renderNextFrame=false;reject(e)};
    const onAbort=()=>fail(signal.reason??new DOMException('Aborted','AbortError'));
    const onEnd=()=>{if(!pending||!result||!driver)return;pending=false;cleanup();const d=(app.graphicsDevice as unknown as {_drawCallsPerFrame?:number})._drawCallsPerFrame;resolve({...result,draws:typeof d==='number'?d:null,frameWallMs:performance.now()-mark,driver})};
    const wrapped=()=>{
      restore();
      let stop:ReturnType<typeof observeDriverCalls>|undefined;
      try{guard();sameScene();stop=observeDriverCalls(app.graphicsDevice);result=stepPrewarm(session,{render:()=>original.call(app),budget});driver=stop()}
      catch(e){stop?.();fail(e)}
    };
    const timer=setTimeout(()=>fail(new Error('covered prewarm frame timed out')),Math.max(1,deadline-performance.now()));
    signal.addEventListener('abort',onAbort,{once:true});app.on('frameend',onEnd);app.render=wrapped;app.renderNextFrame=true;
   });
   steps.push(row);options.onStep?.(row);
  }
  guard();sameScene();
  const completion=await drainCoveredGpu(app,{signal,isLoadingCovered,timeoutMs:Math.max(1,deadline-performance.now())});
  guard();sameScene();
  return {groups:plan.groups.length,instances:plan.totalInstances,skipped:plan.skipped,geometryBytes:plan.geometryBytes,textureBytes:plan.textureBytes,steps,drain:completion,wallMs:performance.now()-started};
 }finally{app.autoRender=beforeAuto;app.renderNextFrame=beforeNext}
}
