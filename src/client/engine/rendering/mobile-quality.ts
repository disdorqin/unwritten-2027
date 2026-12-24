/** Public consumer of Q2's reviewed mobile policy. The host still owns
 * authority, input, update cadence and covered rendering. This controller
 * only recommends draws and applies a bounded pixel ratio to the real device. */
import {createMobileTierPlan,decideFramePacing,decideRenderScale,handleVisibilityRecovery,
  frameIntervalMs,type MobileCapabilityFactsInput,type MobileBudget,type FrameSample,
  type FramePacingState,type RenderScaleState} from './q2/mobile-tier';

/** Read the already-created engine backend. Do not create a second canvas,
 * request another GPU adapter, or infer capacity from the user agent. */
export function currentMobileFacts(device:{isWebGPU?:boolean;isWebGL2?:boolean;maxTextureSize?:number;renderer?:string}):MobileCapabilityFactsInput{
  const n=typeof navigator==='undefined'?undefined:navigator as Navigator&{deviceMemory?:number;gpu?:unknown};
  const w=typeof window==='undefined'?undefined:window;
  const s=w?.screen;
  return {webgpu:device.isWebGPU===true?true:device.isWebGL2===true?false:null,
    webgpuApiPresent:n?!!n.gpu:null,webgl2:device.isWebGL2===true?true:null,
    rendererString:device.renderer||null,maxTextureSize:device.maxTextureSize??null,
    hardwareConcurrency:n?.hardwareConcurrency??null,deviceMemoryGb:n?.deviceMemory??null,
    coarsePointer:w?.matchMedia?.('(pointer: coarse)').matches??null,
    devicePixelRatio:w?.devicePixelRatio??null,screenWidth:s?.width??null,screenHeight:s?.height??null};
}
export interface MobileQualityPort {
  applyScale(scale:number):void;
}
export interface MobileQualityObservation extends FrameSample {
  /** Whether this tick really rendered. Never treat a skipped tick as 60 FPS. */
  rendered:boolean;
}
export function createMobileQuality(facts:MobileCapabilityFactsInput,port:MobileQualityPort,minimumScale=0){
  const plan=createMobileTierPlan(facts);
  const tier=plan.decision.tier;
  if(!plan.budget||!plan.pacing||!plan.renderScale||!tier||tier==='unsupported')return {decision:plan.decision,controller:undefined};
  // The formal host may enforce a CSS-pixel floor while retaining the same
  // adaptation policy above that floor. Never report an unapplied scale.
  const minScale=Math.min(1,Math.max(plan.renderScale.policy.minScale,Number.isFinite(minimumScale)?minimumScale:0));
  const initialScale=Math.max(minScale,plan.renderScale.policy.initialScale);
  const policy={...plan.renderScale.policy,minScale,initialScale};
  const budget:MobileBudget={...plan.budget,renderScale:{...plan.budget.renderScale,minScale,initialScale}};
  let pacing:FramePacingState=plan.pacing,scale:RenderScaleState={...plan.renderScale,policy,scale:initialScale};
  let hiddenSince:number|null=null,nextDrawAt:number|null=null,lastObservation:number|null=null;
  let samples:FrameSample[]=[];
  let disposed=false;
  port.applyScale(scale.scale);
  const resetWindow=()=>{samples=[];nextDrawAt=null;lastObservation=null;
    pacing={...pacing,slowWindows:0,fastWindows:0};scale={...scale,shrinkWindows:0,growWindows:0}};
  function suspend(now:number){
    if(disposed)return;
    if(hiddenSince===null)hiddenSince=now;
    resetWindow();
  }
  function resume(now:number){
    if(disposed||hiddenSince===null)return;
    const result=handleVisibilityRecovery({pacing,renderScale:scale,samples:[],nowMs:now,hiddenSinceMs:hiddenSince});
    pacing=result.pacing;scale=result.renderScale;hiddenSince=null;resetWindow();
  }
  /** A host may skip only an ordinary visual draw; never skip physics/network
   * updates, and never suppress an explicit warmup or recovery draw. */
  function shouldDraw(now:number):boolean{
    if(disposed||hiddenSince!==null||nextDrawAt===null||!Number.isFinite(now))return true;
    return now>=nextDrawAt-1.5;
  }
  function observe(o:MobileQualityObservation){
    if(disposed)return;
    const now=o.t;
    if(typeof now!=='number'||!Number.isFinite(now))return;
    if(o.phase!=='active'){suspend(now);return;}
    resume(now);
    if(!o.rendered)return;
    const elapsed=lastObservation===null?null:now-lastObservation;
    lastObservation=now;
    const interval=frameIntervalMs(pacing.target);
    nextDrawAt=nextDrawAt===null||now-nextDrawAt>interval?now+interval:Math.max(nextDrawAt+interval,now+1);
    if(elapsed===null||elapsed<=0){samples=[];return;}
    // A single active stall is excluded from adaptation, not the valid draws
    // preceding it. Hidden/loading transitions already reset the whole window.
    if(elapsed>250)return;
    samples.push({frameMs:elapsed,workMs:o.workMs,phase:'active',t:now});
    // Non-overlapping windows avoid counting one slow frame repeatedly.
    if(samples.length<30)return;
    const window=samples;samples=[];
    const nextScale=decideRenderScale(scale,window,now);
    scale=nextScale.state;
    if(nextScale.changed){port.applyScale(scale.scale);pacing={...pacing,slowWindows:0,fastWindows:0};return;}
    // Reduce pixel work before dropping the target cadence. In a 30 Hz mode
    // Q2 requires real work-headroom evidence for a 60 Hz upgrade.
    if(pacing.target===60&&scale.scale>scale.policy.minScale+1e-9)return;
    const nextPacing=decideFramePacing(window,tier,pacing,now);
    pacing=nextPacing.state;
    if(nextPacing.changed){scale={...scale,targetFrameMs:nextPacing.targetFrameMs,shrinkWindows:0,growWindows:0};nextDrawAt=now+nextPacing.targetFrameMs;}
  }
  return {decision:plan.decision,controller:{budget,shouldDraw,observe,suspend,resume,
    diagnostics:()=>({tier,target:pacing.target,scale:scale.scale,scaleChanges:scale.changes,
      pacingSwitches:pacing.switches,pairedWorkRequiredForUpgrade:true,estimateKind:budget.estimateKind}),
    dispose:()=>{disposed=true;resetWindow();}}};
}
export type MobileQualityController=NonNullable<ReturnType<typeof createMobileQuality>['controller']>;
/** Caps apply only to the cooperative prewarm batches: an indivisible
 * oversized texture/group must still make progress and report its true cost. */
export function mobileCoveredLimits(budget:MobileBudget,options:{budget?:{maxGroups?:number;maxBytes?:number};textureBudget?:{maxTextures?:number;maxBytes?:number}}){
  const bytes=budget.upload.maxBytesPerFrame,count=budget.upload.maxUploadsPerFrame;
  return {
    strictGroupBudget:true,
    budget:{maxGroups:Math.min(options.budget?.maxGroups??2,count),maxBytes:Math.min(options.budget?.maxBytes??8*1024*1024,bytes)},
    textureBudget:{maxTextures:Math.min(options.textureBudget?.maxTextures??4,count),maxBytes:Math.min(options.textureBudget?.maxBytes??4*1024*1024,bytes)},
  };
}
