/** Existing near-wire records are atomic 12B poses. Do not split fields or
 * invent acknowledgements. Keep two closest dirty records responsive and
 * rotate the remaining capacity through other dirty, visible actors. */
export function planNearMotion<T extends {id:number;rank:number}>(dirty:readonly T[],cursor:number|undefined,limit:number){
 if(!Number.isInteger(limit)||limit<1)throw Error('invalid near limit');
 if(dirty.length<2)return {selected:dirty.slice(),nextCursor:cursor};
 const byRank=[...dirty].sort((a,b)=>a.rank-b.rank||a.id-b.id);
 const priority=byRank.slice(0,Math.min(2,limit));
 const others=byRank.slice(priority.length).sort((a,b)=>a.id-b.id);
 const start=cursor===undefined?0:others.findIndex(a=>a.id>cursor);
 const i=start<0?0:start;
 const rotated=[...others.slice(i),...others.slice(0,i)].slice(0,limit-priority.length);
 return {selected:[...priority,...rotated],nextCursor:rotated.at(-1)?.id??cursor};
}

/** The old 100 ms publication period alone consumes the entire near-latency
 * target before socket delivery. At dense load trade records per frame for
 * lower queueing time; complete AOI and legacy wire remain unchanged.
 * Egress-pressure fallback retains the original 100 ms ceiling and never
 * relaxes the existing server demotion/backpressure limits. */
export function nearMotionBudget(bytesPerSecond:number,forced:boolean,online:number){
 if(forced||bytesPerSecond>=340000)return {intervalMs:80,limit:3};
 if(online>=49||bytesPerSecond>=250000)return {intervalMs:65,limit:4};
 return {intervalMs:50,limit:6};
}
