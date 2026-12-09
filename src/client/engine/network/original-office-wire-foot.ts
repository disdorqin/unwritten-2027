/** The original office's real stair/body contact can cross a tread edge
 * when the v1 wire rounds a legal local foot to centimetres. Select the
 * nearest representable point on the same mounted floor, never move the
 * local player, expand reach or change server authority. */
import type {SupportIndex} from '../physics/support';
import {BODY_RADIUS} from '../player/walk-sim';
type Foot={east:number;north:number;height:number};
const owner='uw.c.legacy.town-office';
function floor(support:SupportIndex,p:Foot){
 const query={east:p.east,north:p.north,heightH:p.height+.0051,maxDrop:.0102,domainId:'town'};
 const original=(h:ReturnType<SupportIndex['query']>)=>h?.chunkId===owner&&h.canonicalId.startsWith('uw.c.legacy.town-office.original.i00:uw.c.legacy.town-office.original:floor:')&&Math.abs(h.topH-p.height)<=.0051?h:undefined;
 // Centre contact is stable when the last tread overlaps a coplanar slab.
 return original(support.query(query))??original(support.queryWalkableContact({...query,radius:BODY_RADIUS}));
}
export function originalOfficeWireFoot(p:Foot,support:SupportIndex):{original:boolean;foot?:Foot}{
 // Cheap rejection outside the original building and its cellar.
 if(![p.east,p.north,p.height].every(Number.isFinite)||p.east<179||p.east>201||p.north<216||p.north>236||p.height<8.6||p.height>12.9)return {original:false,foot:p};
 const hit=floor(support,p);
 if(!hit)return {original:false,foot:p};
 const blocked=(w:Foot,h:number)=>support.bodyBlocked({east:w.east,north:w.north,standH:h,supportHeight:h,radius:BODY_RADIUS,domainId:'town'});
 if(blocked(p,hit.topH))return {original:true};
 const cells=(v:number)=>[...new Set([Math.floor(v*100+1e-9),Math.ceil(v*100-1e-9)])];
 const height=Math.round(p.height*100)/100;
 if(Math.abs(height-p.height)>.0051)return {original:true};
 const candidates:Foot[]=[];
 for(const e of cells(p.east))for(const n of cells(p.north)){
  const w={east:e/100,north:n/100,height};
  if(Math.abs(w.east-p.east)>.01000001||Math.abs(w.north-p.north)>.01000001)continue;
  candidates.push(w);
 }
 // Rank the same four wire cells before querying S. Once the nearest legal
 // cell is found, farther cells cannot change the original selected foot.
 candidates.sort((a,b)=>Math.hypot(a.east-p.east,a.north-p.north)-Math.hypot(b.east-p.east,b.north-p.north)||a.east-b.east||a.north-b.north);
 for(const w of candidates){
  const h=floor(support,w);
  if(h&&h.canonicalId===hit.canonicalId&&!blocked(w,h.topH))return {original:true,foot:w};
 }
 return {original:true,foot:undefined};
}
