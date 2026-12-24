/** The exact original canonical lower approach in its frozen service frame.
 * Geometry only; callers must mount V and S atomically with the D07 runtime.
 */
import {d07BodyHitsBox,d07JointBlocks,type D07Body,type D07LeafPair,type D07Parts} from './d07-joint-geometry.js';
type Vec=readonly [number,number,number];
type Obstacle=Readonly<{min:Vec;max:Vec;position:Vec;yaw:number}>;
export type D07ApproachSupport=Readonly<{obstacles:readonly Obstacle[]}>;
export const d07ApproachPins={
 frames:{path:'assets-source/world-v4/space/weiyang-expedition-r3/r4-joint-frames.json',bytes:3499,sha256:'2471585cf4689973855f949bb3cd2d966b383289ebcf5c26688e0a95c8021e87'},
 lower:{path:'assets-source/world-v4/space/weiyang-expedition-r3/r4-lower-approach.support.json',bytes:14273,sha256:'5cae9506a4bcc7fc0835b5ddd672daa035a5d3029c3efe37aa5d596a82684f7d'},
 vestibule:{path:'assets-source/world-v4/space/weiyang-expedition-r3/r4-west-vestibule.support.json',bytes:1430,sha256:'ecbcfb187b251189d54515dac13d1627e55549119261f24d44b0678e152025e8'},
 selection:{path:'assets-source/world-v4/space/d07-joint-leaves/native-service-approach-candidate.json',bytes:6363,sha256:'8e05bcf33bdf093a5acd505c7b4f61036bd7475e237c615cf7544d9181478893'},
} as const;
const validVec=(a:unknown):a is Vec=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const sideRect=(w:number,l:number)=>[[0,-w,0],[l,-w,0],[l,w,0],[0,w,0]];
type Sidecar={kind:string;floorPolygonENH:unknown;obstacles:unknown};
function exactFloor(v:unknown,w:number,l:number){
 return JSON.stringify(v)===JSON.stringify(sideRect(w,l));
}
/** Hash all four reviewed pins before calling. Retain every authored obstacle,
 * excluding only the separately pinned cap instance from the V/S selection. */
export function parseD07ApproachSupport(lower:unknown,vestibule:unknown,frames:unknown,selection:unknown):D07ApproachSupport{
 const frame=(frames as {service?:{translationENH?:unknown;yawRadians?:unknown;scale?:unknown}})?.service;
 if(JSON.stringify(frame?.translationENH)!=='[256,344,0]'||frame?.yawRadians!==Math.PI/2||JSON.stringify(frame?.scale)!=='[1,1,1]')throw Error('D07 service rigid frame mismatch');
 const sel=selection as {candidateOnly?:boolean;mountAllowed?:boolean;excluded?:{instanceId?:string};selection?:{instances?:{instanceId?:string}[]}};
 if(sel?.candidateOnly!==true||sel.mountAllowed!==false||sel.excluded?.instanceId!=='r4-canonical-cap'||sel.selection?.instances?.map(x=>x.instanceId).join(',')!=='r4-west-vestibule--6,r4-lower-approach')throw Error('D07 service selection mismatch');
 const obstacles:Obstacle[]=[];
 for(const [raw,kind,w,l,originN] of [[lower,'local-enclosed-corridor',2,20.2,317],[vestibule,'local-enclosed-vestibule',4,3,320]] as const){
  const s=raw as Sidecar;
  if(s?.kind!==kind||!exactFloor(s.floorPolygonENH,w,l)||!Array.isArray(s.obstacles))throw Error('D07 authored support mismatch');
  for(const x of s.obstacles){
   if(!x||!validVec(x.centerENH)||!validVec(x.sizeENH)||x.sizeENH.some((a:number)=>a<=0)||!Number.isFinite(x.yawRadians))throw Error('D07 malformed obstacle');
   // Source instance yaw pi, multiplied exactly once by service yaw pi/2.
   const [e,n,h]=x.centerENH,[a,b,c]=x.sizeENH.map((v:number)=>v/2);
   obstacles.push({min:[-a,-b,-c],max:[a,b,c],position:[256+n,originN-e,-6+h],yaw:Math.PI*1.5+x.yawRadians});
  }
 }
 return {obstacles};
}
const rim=Array.from({length:16},(_,i)=>[Math.cos(Math.PI*i/8),Math.sin(Math.PI*i/8)] as const);
const ringOuter=40*Math.cos(Math.PI/192);
export function d07ApproachRawFloor(e:number,n:number){
 const r=Math.hypot(e-256,n-256);
 let h=-Infinity;
 if(r>=36&&r<=ringOuter&&n>=293.5)h=-6;
 // Original independent support polygon: N295.88 at -6.015, N296.82 at -6.
 if(Math.abs(e-256)<=2&&n>=295.88&&n<=296.82)h=Math.max(h,-6.015+.015*(n-295.88)/.94);
 if(Math.abs(e-256)<=2&&n>=296.8&&n<=317)h=Math.max(h,-6);
 if(Math.abs(e-256)<=4&&n>=317&&n<=320)h=Math.max(h,-6);
 return Number.isFinite(h)?h:undefined;
}
/** Undefined = outside this source-owner region; null = owned but no support.
 * Test the complete capsule rim across the exact ring/threshold/approach union,
 * not competing isolated rectangle providers at the 20 mm seam. */
export function d07ApproachFloor(e:number,n:number,standH:number,maxStep:number,radius:number):number|null|undefined{
 if(![e,n,standH,maxStep,radius].every(Number.isFinite)||radius<.28||maxStep<0)return null;
 if(Math.abs(standH+6)>maxStep+.02||n<293.5||n>320||Math.abs(e-256)>4.3)return undefined;
 const h=d07ApproachRawFloor(e,n);
 if(h===undefined||Math.abs(h-standH)>maxStep)return null;
 for(const [a,b] of rim){const q=d07ApproachRawFloor(e+a*radius,n+b*radius);if(q===undefined||Math.abs(q-standH)>maxStep)return null;}
 return h;
}
export function d07ApproachBodyBlocked(s:D07ApproachSupport,joint:D07Parts,leaves:D07LeafPair,b:D07Body){
 return d07JointBlocks(joint,leaves,b)||s.obstacles.some(x=>d07BodyHitsBox(x,x,b));
}
// Candidate-only speed/sample envelope starts slightly before the exact
// narrow support boundary so an ordinary 10 Hz foot never overshoots .7 m.
export function d07NarrowMotionAt(p:{east:number;north:number;height:number}){
 return [p.east,p.north,p.height].every(Number.isFinite)&&Math.abs(p.height+6)<=.05&&
  Math.abs(p.east-256)<=4.5&&p.north>=293.1&&p.north<=320.3;
}