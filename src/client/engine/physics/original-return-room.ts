/** Isolated original receiving-room support. Not an entrance, lift owner or
 * replacement for the rest of the first mine. Requires a matching V lease. */
import type {SupportIndex,SupportSurfaceProvider} from './support';
import {r30ReturnBayFloor,r30ReturnBayBlocks} from '../../../shared/town-c-r30-return-bay';
type Rect={minX:number;maxX:number;minZ:number;maxZ:number};
type Point={east:number;north:number;height:number};
type Vec=readonly [number,number,number];
export interface OriginalReturnRoomPolicy{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';q1:string;
 datum:{landing:Point;localPool:Vec;yaw:number};
 plan:{rooms:Rect[];offset:Vec;path:readonly (readonly [number,number])[];approach:Vec;ceiling:number};
 xs:number[];zs:number[];parts:{x:number;y:number;z:number;w:number;h:number;d:number}[];
 anchors:Record<string,Point>;
}
export const originalReturnRoomPin=Object.freeze({sha256:'6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8',bytes:15245});
export async function verifyOriginalReturnRoom(bytes:ArrayBuffer):Promise<OriginalReturnRoomPolicy>{
 if(bytes.byteLength!==originalReturnRoomPin.bytes)throw Error('return room byte length mismatch');
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(sha!==originalReturnRoomPin.sha256)throw Error('return room hash mismatch');
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function createOriginalReturnRoom(raw:OriginalReturnRoomPolicy){
 if(raw.schemaVersion!==1||!raw.candidateOnly||raw.mountAllowed!==false||raw.entryAllowed!==false||raw.authority!=='none'||raw.q1!=='c71d1549a3034087df9352ad4adb532ecdde3fa6')throw Error('unreviewed return room');
 const p=structuredClone(raw),{landing,localPool,yaw}=p.datum,c=Math.cos(yaw),s=Math.sin(yaw),[dx,dy,dz]=p.plan.offset;
 const toWorld=(x:number,z:number,y=r30ReturnBayFloor(z)):Point=>({east:landing.east+c*(x-localPool[0])+s*(z-localPool[2]),north:landing.north+s*(x-localPool[0])-c*(z-localPool[2]),height:landing.height+y-localPool[1]});
 const toLocal=(e:number,n:number)=>{const a=e-landing.east,b=n-landing.north;return {x:c*a+s*b+localPool[0],z:s*a-c*b+localPool[2]}};
 const contains=(x:number,z:number)=>p.plan.rooms.some(r=>x>=r.minX-1e-8&&x<=r.maxX+1e-8&&z>=r.minZ-1e-8&&z<=r.maxZ+1e-8);
 function passageAt(x:number,z:number,r=.27,h=1.8){
  if(![x,z,r,h].every(Number.isFinite)||r<0||h<=0||h+2*r*.05>p.plan.ceiling)return;
  for(const ox of [-r,0,r])for(const oz of [-r,0,r])if(!contains(x+ox,z+oz))return;
  const xe=[x-r,...p.xs.filter(v=>v>x-r&&v<x+r),x+r],ze=[z-r,...p.zs.filter(v=>v>z-r&&v<z+r),z+r];
  for(let i=1;i<xe.length;i++)for(let j=1;j<ze.length;j++)if(!contains((xe[i-1]!+xe[i]!)/2,(ze[j-1]!+ze[j]!)/2))return;
  const floor=r30ReturnBayFloor(z);
  if(r30ReturnBayBlocks(x-dx,z-dz,r,h,floor-dy))return;
  let clearance=p.plan.ceiling-2*r*.05;
  for(const b of p.parts){
   if(Math.hypot(Math.max(0,Math.abs(x-b.x)-b.w/2),Math.max(0,Math.abs(z-b.z)-b.d/2))>=r)continue;
   const bottom=b.y-b.h/2,top=b.y+b.h/2;
   if(top<=floor+.025)continue;
   if(bottom<=floor+.025)return;
   clearance=Math.min(clearance,bottom-floor);
  }
  if(clearance<h)return;
  return {floor,clearance,requiresCrouch:false,waterDepth:0};
 }
 function provider(chunkId:string):SupportSurfaceProvider{
  const corners=p.plan.rooms.flatMap(r=>[r.minX,r.maxX].flatMap(x=>[r.minZ,r.maxZ].map(z=>toWorld(x,z))));
  const h0=Math.min(...corners.map(p=>p.height)),h1=Math.max(...corners.map(p=>p.height));
  const owns=(x:number,z:number)=>x<-2.27&&p.plan.rooms.some(r=>x>=r.minX-.27&&x<=r.maxX+.27&&z>=r.minZ-.27&&z<=r.maxZ+.27);
  return {id:'original-return-room:'+chunkId,domainId:'underground/mine',chunkId,bounds:{west:Math.min(...corners.map(p=>p.east))-.4,east:Math.max(...corners.map(p=>p.east))+.4,south:Math.min(...corners.map(p=>p.north))-.4,north:Math.max(...corners.map(p=>p.north))+.4,bottomH:h0,topH:h1},
   sample(e,n){const {x,z}=toLocal(e,n);if(!owns(x,z))return null;const q=passageAt(x,z,0,1.8);if(!q)return null;const k=Math.hypot(.05,1);return {heightH:q.floor+landing.height-localPool[1],normal:[.05*s/k,-.05*c/k,1/k]}},
   walkSupport(q){const {x,z}=toLocal(q.east,q.north);if(!owns(x,z))return undefined;const h=passageAt(x,z,q.radius,1.8);return h?h.floor+landing.height-localPool[1]:null},
   blocksBody(q){const {x,z}=toLocal(q.east,q.north);if(!owns(x,z))return false;const h=passageAt(x,z,q.radius,q.bodyHeight);return !h||q.standH<h.floor-.025||q.standH+q.bodyHeight>h.floor+h.clearance+.025}
  };
 }
 return {toWorld,toLocal,passageAt,provider};
}
export function leaseOriginalReturnRoom(index:SupportIndex,data:OriginalReturnRoomPolicy,chunkId:string){
 return index.registerSurface(createOriginalReturnRoom(data).provider(chunkId));
}
