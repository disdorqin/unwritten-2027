/** V1 unsigned centimetres may round a foot across an original stair edge.
 * Select only a representable neighbouring point on the SAME real deck,
 * using C's already-mounted source support. This changes the transmitted
 * sample by < one wire cell per axis, never the local simulation or authority.
 * No new collision provider, tolerance expansion or server bypass. */
import {defaultPresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../presence/world-domain-registry';
import type {SupportIndex} from '../physics/support';
const domain=defaultPresenceWorldDomains.find(d=>d.id==='sky')!;
type Foot={east:number;north:number;height:number};
const hit=(support:SupportIndex,p:Foot)=>support.query({east:p.east,north:p.north,heightH:p.height+.0051,maxDrop:.0102,domainId:'sky'});
function sourceOwner(support:SupportIndex,p:Foot){
 const h=hit(support,p);
 return h?.surfaceId?.startsWith('original-sky:')&&h.chunkId&&h.surfaceId.startsWith('original-sky:'+h.chunkId+':')&&Math.abs(h.topH-p.height)<=.0051?h.chunkId:undefined;
}
export function originalSkyWireFoot(p:Foot,support:SupportIndex):{original:boolean;foot?:Foot}{
 const owner=sourceOwner(support,p);
 if(!owner)return {original:false,foot:p};
 const local=worldFootToPresenceLocal(domain,p);
 if(!local)return {original:true};
 const cells=(v:number)=>[...new Set([Math.floor(v*100+1e-9),Math.ceil(v*100-1e-9)])];
 const candidates:Foot[]=[];
 for(const e of cells(local.east))for(const n of cells(local.north)){
  const w=presenceLocalFootToWorld(domain,{east:e/100,north:n/100,height:Math.round(local.height*100)/100});
  if(!w||Math.abs(w.east-p.east)>(domain.scale?.east??1)/100+1e-8||Math.abs(w.north-p.north)>.01000001||Math.abs(w.height-p.height)>.0051)continue;
  candidates.push(w);
 }
 candidates.sort((a,b)=>Math.hypot(a.east-p.east,a.north-p.north)-Math.hypot(b.east-p.east,b.north-p.north)||a.east-b.east||a.north-b.north);
 for(const w of candidates){
  if(sourceOwner(support,w)!==owner)continue;
  const floor=support.queryAuthoredWalk({east:w.east,north:w.north,standH:w.height,radius:.28,maxStep:.42,domainId:'sky'});
  if(typeof floor!=='number'||Math.abs(floor-w.height)>.0051||support.bodyBlocked({east:w.east,north:w.north,standH:floor,supportHeight:floor,radius:.28,domainId:'sky'}))continue;
  return {original:true,foot:w};
 }
 return {original:true,foot:undefined};
}
