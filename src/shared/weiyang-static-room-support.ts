/** Serializable exact static room description from the original Weiyang
 * builders. Geometry only: no scene/renderer, travel, elevator or story grant.
 * Local "v" is either north or Three +Z, as specified by the source frame. */
export type RoomRect=Readonly<{minX:number;maxX:number;minV:number;maxV:number}>;
export type RoomBlock=RoomRect&Readonly<{bottom?:number;top?:number}>;
export type RoomLocalSupport=Readonly<{
 floor:readonly RoomRect[];
 rule:'union16'|'inset'|'edges'|'entrance'|'expedition-locked';
 blocks:readonly RoomBlock[];
 edges?:readonly (readonly [number,number])[];
 entranceMin?:number;
 entranceHeight?:number;
 roomHeight?:number;
}>;
export type WeiyangStaticRoom=RoomLocalSupport&Readonly<{
 id:string;east:number;north:number;height:number;yaw:number;axis:'north'|'z';
}>;
export const roomRect=(minX:number,maxX:number,minV:number,maxV:number):RoomRect=>({minX,maxX,minV,maxV});
export const cabinRect=(r:{minX:number;maxX:number;minN:number;maxN:number;bottom?:number;top?:number}):RoomBlock=>({
 ...roomRect(r.minX,r.maxX,r.minN,r.maxN),...(r.bottom===undefined?{}:{bottom:r.bottom}),...(r.top===undefined?{}:{top:r.top})
});
export const cabinFixtureRect=(r:{minX:number;maxX:number;minNorth:number;maxNorth:number}):RoomBlock=>
 roomRect(r.minX,r.maxX,r.minNorth,r.maxNorth);
export const localBoxRect=(r:{x:number;z:number;halfX:number;halfZ:number;bottom:number;top:number}):RoomBlock=>({
 ...roomRect(r.x-r.halfX,r.x+r.halfX,r.z-r.halfZ,r.z+r.halfZ),bottom:r.bottom,top:r.top
});
const contains=(r:RoomRect,x:number,v:number)=>x>=r.minX&&x<=r.maxX&&v>=r.minV&&v<=r.maxV;
const distance=(r:RoomRect,x:number,v:number)=>Math.hypot(Math.max(r.minX-x,x-r.maxX,0),Math.max(r.minV-v,v-r.maxV,0));
const rim=Array.from({length:16},(_,i)=>[Math.cos(Math.PI*2*i/16),Math.sin(Math.PI*2*i/16)] as const);
export function staticRoomLocal(p:WeiyangStaticRoom,east:number,north:number){
 const dx=east-p.east,dz=-(north-p.north),c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 return {x:dx*c-dz*s,v:(dx*s+dz*c)*(p.axis==='north'?-1:1)};
}
export function staticRoomFloor(p:RoomLocalSupport,x:number,v:number){
 return Number.isFinite(x)&&Number.isFinite(v)&&p.floor.some(r=>contains(r,x,v));
}
/** Existing source predicates, not a raster or bounding-box replacement
 * for the original room union. Gate leaves remain closed. */
export function staticRoomWalk(p:RoomLocalSupport,x:number,v:number,radius:number){
 if(![x,v,radius].every(Number.isFinite)||radius<0||!staticRoomFloor(p,x,v))return false;
 if(p.rule==='union16'&&!rim.every(([a,b])=>staticRoomFloor(p,x+a*radius,v+b*radius)))return false;
 if(p.rule==='inset'&&!p.floor.some(r=>x>=r.minX+radius&&x<=r.maxX-radius&&v>=r.minV+radius&&v<=r.maxV-radius))return false;
 if(p.rule==='edges'&&p.edges?.some(([ax,av],i)=>{
  const [bx,bv]=p.edges![(i+1)%p.edges!.length]!;
  return distance(roomRect(Math.min(ax,bx),Math.max(ax,bx),Math.min(av,bv),Math.max(av,bv)),x,v)<radius;
 }))return false;
 if(p.rule==='entrance'&&(v<(p.entranceMin??Infinity)+radius||1.8>(v<0?(p.entranceHeight??0):(p.roomHeight??0))))return false;
 if(p.rule==='expedition-locked'){
  // Original GB22 throat, hall, console and locked pressure leaves.
  const throat=Math.abs(x)<=2-radius&&v>=-.6+radius&&v<=7-radius;
  const hall=Math.abs(x)<=7-radius&&v>=6.4-radius&&v<=14-radius&&
   !(Math.abs(x)<1.54+radius&&v>=8.15-radius&&v<=9.62+radius);
  if(!throat&&!hall)return false;
  if(Math.abs(x)<1.4+radius&&v>8.15-radius&&v<9.62+radius)return false;
  if([-4.5,0,4.5].some(g=>Math.abs(x-g)<.91+radius&&Math.abs(v-14.08)<.06+radius))return false;
 }
 return !p.blocks.some(r=>(r.bottom===undefined||r.bottom<1.8)&&(r.top===undefined||r.top>0)&&distance(r,x,v)<=radius);
}
export function staticRoomSupports(p:WeiyangStaticRoom,east:number,north:number,radius:number){
 const {x,v}=staticRoomLocal(p,east,north);return staticRoomWalk(p,x,v,radius);
}
