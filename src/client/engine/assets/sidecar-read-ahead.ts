// Only one speculative encoded S per loader. A confirmed cache consumer takes
// ownership; never verify/index/publish on the speculative path.
export class SidecarReadAhead {
 private slot?:{key:string;detach:()=>void;controller:AbortController;bytes:Promise<ArrayBuffer>};
 begin(key:string,owner:AbortSignal,fetchBytes:(signal:AbortSignal)=>Promise<ArrayBuffer>):()=>void{
  if(this.slot||owner.aborted)return ()=>{};
  const controller=new AbortController();
  const release=()=>{if(this.slot!==slot)return;this.slot=undefined;slot.detach();controller.abort()};
  const bytes=Promise.resolve().then(()=>{controller.signal.throwIfAborted();return fetchBytes(controller.signal)});
  const slot={key,controller,bytes,detach:()=>owner.removeEventListener('abort',release)};
  this.slot=slot;owner.addEventListener('abort',release,{once:true});void bytes.catch(()=>{});return release;
 }
 take(key:string,consumer:AbortSignal):Promise<ArrayBuffer>|undefined{
  const slot=this.slot;if(slot?.key!==key||!slot)return;
  this.slot=undefined;slot.detach();
  const abort=()=>slot.controller.abort();consumer.addEventListener('abort',abort,{once:true});if(consumer.aborted)abort();
  return slot.bytes.then(b=>{consumer.throwIfAborted();return b}).finally(()=>consumer.removeEventListener('abort',abort));
 }
}
// A low-latency transport can lose throughput when a 5MB V body competes with S.
// Unknown, opaque, cached, or stale link evidence keeps the old serial path.
export function observedSlowSidecar(t:Pick<PerformanceResourceTiming,'requestStart'|'responseStart'|'responseEnd'|'transferSize'>|undefined,now:number):boolean{
 return !!t&&t.transferSize>0&&t.requestStart>0&&t.responseStart-t.requestStart>=15&&t.responseEnd>=t.responseStart&&now>=t.responseEnd&&now-t.responseEnd<=30_000;
}
