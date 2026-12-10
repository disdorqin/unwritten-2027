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
