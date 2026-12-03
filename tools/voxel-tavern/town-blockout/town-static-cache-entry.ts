import {isTownPortable,townPreloadBudget} from './town-preload-budget';
export type TownCacheProgress={done:number;total:number;cached:number;failed:number};

function message(
  worker:ServiceWorker, data:{type:string;release:string;[k:string]:unknown}, timeoutMs:number,
  onProgress?:(value:TownCacheProgress)=>void, signal?:AbortSignal,
):Promise<Record<string,unknown>|undefined>{
  if(signal?.aborted)return Promise.resolve(undefined);
  const channel=new MessageChannel();
  return new Promise(resolve=>{
    let done=false;
    let timer=0;
    const finish=(r:Record<string,unknown>|undefined)=>{
      if(done)return;done=true;window.clearTimeout(timer);signal?.removeEventListener('abort',cancel);
      channel.port1.close();resolve(r);
    };
    function cancel(){
      if(data.type==='town-cache:prefetch'){
        try{channel.port1.postMessage({type:'town-cache:cancel',release:data.release});}catch{/* no live worker */}
      }
      finish(undefined);
    }
    signal?.addEventListener('abort',cancel,{once:true});
    timer=window.setTimeout(cancel,timeoutMs);
    channel.port1.onmessage=(e:MessageEvent)=>{
      const r=e.data;
      if(!r||r.release!==data.release)return;
      if(r.type==='town-cache:ready'||r.type==='town-cache:complete')finish(r);
      else if(r.type==='town-cache:progress'&&['done','total','cached','failed'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0))onProgress?.(r);
    };
    try{worker.postMessage(data,[channel.port2]);}catch{finish(undefined);}
  });
}
const exactWorker=(worker:ServiceWorker|null,build:string)=>{
  if(!worker)return undefined;
  const u=new URL(worker.scriptURL);
  return u.origin===location.origin&&u.pathname==='/town-static-cache-sw.js'&&
    u.searchParams.get('release')===build?worker:undefined;
};

function bounded<T>(job:Promise<T>, ms:number):Promise<T|undefined> {
  return new Promise(resolve=>{
    const timer=window.setTimeout(()=>resolve(undefined),ms);
    void job.then(value=>{window.clearTimeout(timer);resolve(value);},()=>{
      window.clearTimeout(timer);resolve(undefined);
    });
  });
}

function awaitFirstActivation(reg:ServiceWorkerRegistration,build:string,signal?:AbortSignal):Promise<ServiceWorker|undefined> {
  const worker=exactWorker(reg.installing??reg.waiting,build);
  // An older worker still controlling a client can prevent activation; don't replace it.
  if(!worker||reg.active||signal?.aborted)return Promise.resolve(undefined);
  return new Promise(resolve=>{
    let timer=0;
    function finish(result:ServiceWorker|undefined) {
      window.clearTimeout(timer);worker?.removeEventListener('statechange',observe);
      signal?.removeEventListener('abort',cancel);resolve(result);
    }
    function observe(){
      if(worker?.state==='activated')finish(worker);
      else if(worker?.state==='redundant')finish(undefined);
    }
    function cancel(){finish(undefined);}
    signal?.addEventListener('abort',cancel,{once:true});
    worker.addEventListener('statechange',observe);
    timer=window.setTimeout(()=>finish(undefined),1800);
    observe();
  });
}

/** Bounded, optional first-party static prefetch; failure falls back to normal network. */
export async function prepareTownDiskAssets(
  build:string, mode:'entry'|'full', onProgress:(value:TownCacheProgress)=>void, signal?:AbortSignal,
) {
  if(signal?.aborted)return;
  if(!/^[a-f0-9]{40}$/.test(build)||!['localhost','127.0.0.1'].includes(location.hostname)||
    !window.isSecureContext||!navigator.serviceWorker) return;
  const extended=navigator as Navigator&{deviceMemory?:number;connection?:{saveData?:boolean}};
  const mobile=isTownPortable(navigator.userAgent,navigator.maxTouchPoints);
  if(extended.connection?.saveData===true)return;
  const estimate=(navigator.storage&&await bounded(navigator.storage.estimate(),500))??{};
  const plan=townPreloadBudget({mobile,deviceMemoryGiB:extended.deviceMemory,quotaBytes:estimate.quota,usageBytes:estimate.usage});
  if(plan.diskBytes===0||signal?.aborted)return;
  const reg=await bounded(navigator.serviceWorker.register('/town-static-cache-sw.js?release='+build,{scope:'/',updateViaCache:'none'}),2000);
  if(!reg||signal?.aborted)return;
  // Do not take control away from an open game tab. When the worker is waiting
  // behind an older live version, defer this step to the next normal navigation.
  const worker=exactWorker(reg.active,build)??exactWorker(navigator.serviceWorker.controller,build)??await awaitFirstActivation(reg,build,signal);
  if(!worker||signal?.aborted)return;
  const ready=await message(worker,{type:'town-cache:status',release:build},1600,undefined,signal);
  if(signal?.aborted||ready?.ok!==true||typeof ready.maxBytes!=='number'||ready.maxBytes<=0)return;
  const budgetMs=mode==='full'?(mobile?16000:42000):9000;
  await message(worker,{type:'town-cache:prefetch',release:build,scope:mode==='full'?'full-static':'entry',
    maxBytes:Math.min(plan.diskBytes,ready.maxBytes),budgetMs},budgetMs+1200,onProgress,signal);
}
