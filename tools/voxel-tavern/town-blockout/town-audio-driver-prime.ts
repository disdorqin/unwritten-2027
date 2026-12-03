/** Optional entry-time allocation only. No routing, playback, or resume here. */
export function createTownAudioDriverPrime<T>(allocate:()=>T,now:()=>number=()=>performance.now()){
  let idle:T|undefined,active:T|undefined;
  return {
    prime(){
      const before=now();
      if(active!==undefined||idle!==undefined)return {status:'existing' as const,ms:0};
      try{idle=allocate();return {status:'allocated' as const,ms:now()-before};}
      catch{return {status:'unavailable' as const,ms:now()-before};}
    },
    get(){
      if(active!==undefined)return active;
      active=idle??allocate();idle=undefined;return active;
    },
  };
}
