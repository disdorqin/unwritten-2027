/** Short-lived preflight V/S pin, distinct from the authenticated transfer.
 * Never commits a foot or converts preparation into an arrival. */
export function createStarportPreviewLease<T extends {ready():boolean;release():void}>(stage:(signal:AbortSignal)=>Promise<T>,now=()=>performance.now()){
 let epoch:number|undefined,c:AbortController|undefined,lease:T|undefined,retry=0;
 function clear(){c?.abort();c=undefined;lease?.release();lease=undefined;epoch=undefined;retry=0;}
 function tick(revision:number|undefined){
  if(epoch!==revision){clear();epoch=revision;}
  if(lease&&!lease.ready()){clear();epoch=revision;retry=now()+2000;}
  if(revision===undefined||c||now()<retry)return;
  const ac=new AbortController();c=ac;
  const timeout=setTimeout(()=>ac.abort(),20000);
  void stage(ac.signal).then(l=>{
   if(ac.signal.aborted||c!==ac||!l.ready()){l.release();throw Error('preflight expired');}
   lease=l;
  }).catch(()=>{if(c===ac){c=undefined;retry=now()+2000;}}).finally(()=>clearTimeout(timeout));
 }
 return {tick,clear,ready:()=>!!lease&&lease.ready()};
}
