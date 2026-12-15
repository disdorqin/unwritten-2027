/** Host-owned retry of a changed mounted draw set. The shared pipeline still
 * owns actual work and GPU fences. One deadline covers all attempts. */
export async function retryHostStartup<T>(run:(remainingMs:number)=>Promise<T>,options:{
 signal:AbortSignal;guard:()=>boolean;timeoutMs:number;now?:()=>number;
}):Promise<T>{
 const now=options.now??(()=>performance.now()),end=now()+options.timeoutMs;
 for(let attempt=0;;attempt++){
  options.signal.throwIfAborted();
  const remaining=end-now();
  if(!options.guard()||remaining<=0)throw Error('covered startup retry guard lost or timed out');
  try{return await run(remaining)}
  catch(e){
   // Never retry cancellation, driver error, or an unproven GPU fence.
   if(attempt>=3||options.signal.aborted||!options.guard()||
     !isCoveredDrawSetChanged(e))throw e;
  }
 }
}

/** A streamed instance replacement invalidates this warm candidate, not the playable world. */
export function isCoveredDrawSetChanged(error:unknown):boolean{
 return error instanceof Error&&error.message==='prewarm draw set changed; retry with current workset';
}
