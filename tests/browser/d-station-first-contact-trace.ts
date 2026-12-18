/** Test-only first motion capture. It never changes the pose, clock, world
 * gates, colliders or an engine method's return value. */
export function observeFirstStationContact(){
 const w=window as any;
 const trace:unknown[]=[];
 let slice:any,installed=false,lastPhase='',started: number|undefined;
 w.__dockFirstContact=trace;
 Object.defineProperty(w,'__uw4Slice',{configurable:true,get:()=>slice,set(value:any){
  slice=value;if(installed||!slice?.sim||!slice?.support)return;installed=true;
  const s=slice,sim=s.sim,index=s.support;
  const original=sim.update;
  sim.update=function(this:any,dt:number,input:any){
   const now=performance.now(),before=sim.pose,saved=s.presence.restoredWorldFoot;
   if(!saved||s.presence.currentDomain!=='town'||Math.abs(saved.height-26)>.04||
      Math.hypot(before.east-saved.east,before.north-saved.north)>.5||
      Math.hypot(saved.east-522.42,saved.north-355.47)>.4) return original.call(this,dt,input);
   started??=now;
   if(now-started>4200||trace.length>=48){sim.update=original;return original.call(this,dt,input);}
   const results:any[]=[];
   const methods=['queryAuthoredWalk','query','queryWalkableContact','bodyBlocked'];
   const originals=methods.map(k=>index[k]);
   for(let i=0;i<methods.length;i++){
    const f=originals[i],name=methods[i]!;
    index[name]=function(this:any,q:any){
     const x=f.call(this,q);
     results.push({name,e:q.east,n:q.north,probe:q.heightH??q.standH,value:x===undefined?'undefined':x===null?null:
      typeof x==='object'?{height:x.topH,chunk:x.chunkId,surface:x.canonicalId}:x});
     return x;
    };
   }
   let after:any;
   try{after=original.call(this,dt,input);}finally{for(let i=0;i<methods.length;i++)index[methods[i]!]=originals[i];}
   const deck=s.loader.getSlot('original-front-base-dock')?.state;
   const phase=JSON.stringify([s.worldGroundReady,before.grounded,after.grounded,Math.round(after.height*100),deck,results.map(x=>x.value)]);
   if(lastPhase!==phase||dt>.06){
    lastPhase=phase;
    trace.push({t:Math.round(now),dt,before,after,device:s.deviceRecovery?.phase,input:{forward:input.forward,right:input.right,jump:input.jumpPressed},deck,results});
   }
   return after;
  };
 }});
}
