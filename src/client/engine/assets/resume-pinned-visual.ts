/** One bounded resume for the large original Weiyang life-band asset.
 * The caller must still authenticate the assembled bytes against its pin. */
export async function fetchResumableVisual(url:string,size:number,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<ArrayBuffer>{
 const result=new ArrayBuffer(size),out=new Uint8Array(result);
 let offset=0,tag:string|null=null;
 for(let attempt=0;attempt<2;attempt++){
  signal.throwIfAborted();
  const response:Response=await fetcher(url,{signal,...(offset?{headers:{Range:`bytes=${offset}-`,...(tag?{'If-Range':tag}:{})}}:{})});
  if(response.status===206&&offset){
   const expected=`bytes ${offset}-${size-1}/${size}`;
   if(response.headers.get('content-range')!==expected||(tag!==null&&response.headers.get('etag')!==tag)){
    await response.body?.cancel();throw Error('invalid pinned visual resume response');
   }
  }else if(response.status===200){
   // Older host, or If-Range changed. Never mix representations.
   offset=0;tag=response.headers.get('etag');
  }else{await response.body?.cancel();throw Error('verified visual HTTP '+response.status);}
  if(!response.body)throw Error('missing pinned visual body');
  const reader=response.body.getReader();
  try{
   while(true){
    let part:ReadableStreamReadResult<Uint8Array>;
    try{part=await reader.read()}catch(error){signal.throwIfAborted();if(attempt)throw error;break;}
    if(part.done)break;
    if(part.value.length>size-offset){await reader.cancel();throw Error('pinned visual exceeds expected size');}
    out.set(part.value,offset);offset+=part.value.length;
   }
  }finally{reader.releaseLock();}
  signal.throwIfAborted();
  if(offset===size)return result;
 }
 throw Error('incomplete pinned visual');
}
