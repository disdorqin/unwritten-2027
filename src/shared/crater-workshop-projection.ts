/** Read-only projections of the original one-writer ledger. Never create a bag or credit an item. */
const minerals=['stardust','scrap','rubble'] as const;
type Kind=typeof minerals[number];
type Bag={cores:Readonly<Record<string,number>>};
export function originalCraterPack(owned:Bag|undefined,held:{id:number;kind:Kind}|null){
 const cores={stardust:0,scrap:0,rubble:0};
 for(const k of minerals){const v=owned?.cores[k]??0;if(!Number.isSafeInteger(v)||v<0)return;cores[k]=v;}
 if(held&&(!Number.isSafeInteger(held.id)||held.id<=0||!minerals.includes(held.kind)))return;
 return {cores,held:held?{...held}:null,canEquip:minerals.filter(k=>!held&&cores[k]>0)};
}
type Foot={east:number;north:number;height:number};
type Observer={domain:string;certified:boolean;receivedAt:number;foot:Foot};
type Shared={revision:number;thrown:boolean};
/** Observer visibility is not action eligibility. No session, bag, opaque revision token
 * or held-item id is disclosed; spectator cannot obtain an input lease from this call. */
export function observeOriginalTurnout(s:Shared,peer:Observer,now:number,visibleRange:number,site:Foot){
 if(peer.domain!=='west'||peer.certified!==true||!Number.isSafeInteger(s.revision)||s.revision<0||typeof s.thrown!=='boolean'||
 ![now,peer.receivedAt,visibleRange,peer.foot.east,peer.foot.north,peer.foot.height,site.east,site.north,site.height].every(Number.isFinite)||
 visibleRange<=0||now-peer.receivedAt<0||now-peer.receivedAt>1000||Math.hypot(peer.foot.east-site.east,peer.foot.north-site.north,peer.foot.height-site.height)>visibleRange)return;
 return {station:'turnout' as const,revision:s.revision,thrown:s.thrown};
}
