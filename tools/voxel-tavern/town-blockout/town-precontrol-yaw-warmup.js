/**
 * Before-control diagnostic warmup for the main town render scene only.
 * The caller owns the entry overlay, initial-stream readiness, and the *same*
 * ordinary opaque renderer.render(scene,camera) path and viewport/settings.
 * No benchmark camera hook, new render target, shader-quiet rendering or
 * mandatory entry state is introduced here. The caller owns normal handoff.
 */
function yawOrder(count){
  const result=[0];
  while(result.length<count){
    let best=-1,spread=-1;
    for(let i=1;i<count;i++){
      if(result.includes(i))continue;
      const d=Math.min(...result.map(q=>Math.min(Math.abs(i-q),count-Math.abs(i-q))));
      if(d>spread){best=i;spread=d;}
    }
    result.push(best);
  }
  return result;
}

/**
 * @param {{
 *   camera:any, render:(yawRadians:number)=>void, canRender?:()=>boolean, isVisible?:()=>boolean,
 *   onProgress?:(state:any)=>void, signal?:AbortSignal, budgetMs?:number, headings?:number,
 *   now?:()=>number, requestFrame?:(cb:FrameRequestCallback)=>number, cancelFrame?:(id:number)=>void,
 *   delay?:(cb:()=>void,ms:number)=>any, clearDelay?:(id:any)=>void
 * }} options
 * @returns {Promise<any>}
 */
export function runTownPrecontrolYawWarmup(options){
  const {
    camera,render,canRender=()=>true,isVisible=()=>!document.hidden,onProgress=()=>{},
    signal,budgetMs=45000,headings=16,
    now=()=>performance.now(),requestFrame=cb=>window.requestAnimationFrame(cb),
    cancelFrame=id=>window.cancelAnimationFrame(id),
    delay=(cb,ms)=>window.setTimeout(cb,ms),clearDelay=id=>window.clearTimeout(id),
  }=options;
  if(!Number.isFinite(budgetMs)||budgetMs<=0||budgetMs>120000)throw new RangeError('budgetMs must be within 1 to 120000 ms');
  if(!Number.isInteger(headings)||headings<1||headings>24)throw new RangeError('headings must be within 1 to 24');
  const started=now(),order=yawOrder(headings),passes=[];
  let raf=null,timer=null,done=false;
  function status(reason, error){
    const elapsedMs=now()-started;
    return {reason,completed:passes.length,planned:headings,elapsedMs,budgetMs,
      overrunMs:Math.max(0,elapsedMs-budgetMs),passes:passes.slice(),...(error?{error}:{}),
      coverage:'fixed spawn yaw samples of the supplied scene; does not cover unseen regions, streamed content, or other render passes'};
  }
  if(signal?.aborted)return Promise.resolve(status('aborted'));
  if(!camera?.isPerspectiveCamera||camera.children?.length||!camera.matrixAutoUpdate)
    return Promise.resolve(status('unsupported-camera'));
  const basePosition=camera.position.clone(),baseQuaternion=camera.quaternion.clone();
  const yaw=camera.quaternion.clone();
  return new Promise(resolve=>{
    function notify(s){try{onProgress(s);}catch{/* UI callback cannot strand entry */}}
    function finish(reason,error){
      if(done)return;
      done=true;
      if(raf!==null)cancelFrame(raf);
      if(timer!==null)clearDelay(timer);
      signal?.removeEventListener('abort',abort);
      const report=status(reason,error);
      notify(report);resolve(report);
    }
    function abort(){finish('aborted');}
    function queue(){if(!done)raf=requestFrame(step);}
    function step(){
      raf=null;
      if(done)return;
      if(signal?.aborted){finish('aborted');return;}
      if(!isVisible()){finish('hidden');return;}
      const nowMs=now(),remaining=budgetMs-(nowMs-started);
      if(remaining<=0){finish('deadline');return;}
      // Native GL cannot be pre-empted. Avoid starting an obviously expensive
      // next pass near the deadline; still record any single-call overrun.
      const prev=passes.at(-1);
      if(prev&&remaining<Math.max(24,prev.ms)){finish('budget-reserve');return;}
      let allowed=false;
      try{allowed=canRender();}catch(error){finish('invalidated',String(error));return;}
      if(!allowed){finish('invalidated');return;}
      const angle=order[passes.length]*2*Math.PI/headings;
      const oldPosition=camera.position.clone(),oldQuaternion=camera.quaternion.clone();
      const oldMatrix=camera.matrix.clone(),oldWorld=camera.matrixWorld.clone();
      const oldInverse=camera.matrixWorldInverse.clone(),oldDirty=camera.matrixWorldNeedsUpdate;
      let failure;
      try{
        camera.position.copy(basePosition);
        yaw.set(0,Math.sin(angle*.5),0,Math.cos(angle*.5));
        camera.quaternion.copy(yaw).multiply(baseQuaternion);
        camera.updateMatrixWorld(true);
        render(angle);
      }catch(error){failure=String(error);}
      finally{
        camera.position.copy(oldPosition);camera.quaternion.copy(oldQuaternion);
        camera.matrix.copy(oldMatrix);camera.matrixWorld.copy(oldWorld);
        camera.matrixWorldInverse.copy(oldInverse);camera.matrixWorldNeedsUpdate=oldDirty;
      }
      if(done)return;
      passes.push({yawRad:angle,ms:now()-nowMs});
      if(failure){finish('render-error',failure);return;}
      if(now()-started>=budgetMs){finish('deadline');return;}
      if(passes.length===headings){finish('complete');return;}
      notify(status('running'));queue();
    }
    signal?.addEventListener('abort',abort,{once:true});
    timer=delay(()=>finish('deadline'),budgetMs);
    if(signal?.aborted){finish('aborted');return;}
    notify(status('running'));queue();
  });
}
