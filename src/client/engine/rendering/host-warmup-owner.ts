/** One ordinary warmup observation per live Host generation. The native
 * RenderPipeline still owns all rendering, evidence and cancellation.
 * Do not attach repeated observers to its deduplicated promise. */
export function createHostWarmupOwner<T>(o:{
 beginLoading:()=>()=>void;
 start:()=>Promise<T>;
 cancelNative:()=>void;
 accept:(value:T)=>void;
 error:(error:unknown)=>void;
}){
 let active:{end:()=>void}|undefined;
 function cancel(){
  const task=active;if(!task)return;
  active=undefined;
  // A driver/observer cancellation fault must not abort the Host's device
  // loss, visibility, or authority recovery handler.
  try{o.cancelNative()}catch(error){o.error(error)}finally{task.end()}
 }
 function start(current:()=>boolean){
  if(active||!current())return false;
  const task={end:o.beginLoading()};active=task;
  const settle=()=>{
   if(active!==task)return false;
   active=undefined;task.end();return current();
  };
  try{
   void o.start().then(value=>{if(settle())try{o.accept(value)}catch(error){o.error(error)}},error=>{if(settle())o.error(error)});
  }catch(error){if(settle())o.error(error)}
  return true;
 }
 return {start,cancel,pending:()=>!!active};
}
