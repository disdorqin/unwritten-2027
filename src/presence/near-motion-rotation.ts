/** Existing near-wire records are atomic 12B poses. Do not split fields or
 * invent acknowledgements. Keep two closest dirty records responsive and
 * rotate the remaining capacity through other dirty, visible actors. */
export function planNearMotion<T extends {id:number;rank:number}>(dirty:readonly T[],cursor:number|undefined,limit:number){
 if(!Number.isInteger(limit)||limit<1)throw Error('invalid near limit');
 if(dirty.length<2)return {selected:dirty.slice(),nextCursor:cursor};
 const cmp=(a:T,b:T)=>a.rank-b.rank||a.id-b.id;
 let first:T|undefined,second:T|undefined;
 for(const row of dirty){
  if(!first||cmp(row,first)<0){second=first;first=row;}
  else if(!second||cmp(row,second)<0)second=row;
 }
 const priority=limit===1?[first!]:[first!,second!];
 if(limit<=priority.length)return {selected:priority,nextCursor:cursor};
 // The original sorted-then-rotated selection is exactly the smallest
 // remaining IDs in cyclic cursor order. Select only the required slots,
 // rather than fully sorting and copying the complete dirty set twice.
 const rotated:T[]=[],slots=limit-priority.length;
 const cyclic=(a:T,b:T)=>{
  const aw=cursor!==undefined&&a.id<=cursor,bw=cursor!==undefined&&b.id<=cursor;
  return Number(aw)-Number(bw)||a.id-b.id;
 };
 for(const row of dirty){
  if(row===first||row===second)continue;
  let i=rotated.length;while(i>0&&cyclic(row,rotated[i-1]!)<0)i--;
  if(i>=slots)continue;
  rotated.splice(i,0,row);if(rotated.length>slots)rotated.pop();
 }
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
