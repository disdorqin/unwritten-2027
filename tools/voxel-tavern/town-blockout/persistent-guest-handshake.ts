/** Same-origin, opaque HttpOnly credentials only. No localStorage identity.
 * A 404 is a legacy deployment, while all other errors fail closed. */
export function createPersistentGuestHandshake(request:typeof fetch=fetch,deadlineMs=4000){
 let pending:Promise<'persistent'|'legacy'>|undefined;
 let mode:'persistent'|'legacy'|undefined;
 async function ensure(){
  if(pending)return pending;
  pending=(async()=>{
   const result=await request('/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'},credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(deadlineMs)});
   if(result.status===204){mode='persistent';return mode;}
   if(result.status===404&&mode!=='persistent'){mode='legacy';return mode;}
   throw Error('Anonymous guest authority unavailable');
  })();
  try{return await pending;}finally{pending=undefined;}
 }
 return {ensure,mode:()=>mode};
}
