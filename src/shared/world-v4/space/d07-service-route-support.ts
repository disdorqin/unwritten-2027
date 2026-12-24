/** Exact reviewed first-piece service route source provider. Still a
 * candidate: no main router, mount flag, pressure or dock authority here. */
import {d07BodyHitsBox,type D07Body} from './d07-joint-geometry.js';
import {d07ApproachRawFloor} from './d07-approach-support.js';
type Vec=readonly [number,number,number];
type Box=Readonly<{min:Vec;max:Vec;position:Vec;yaw:number}>;
export type D07ServicePin=Readonly<{path?:string;uri?:string;bytes:number;sha256:string}>;
type Pin=D07ServicePin;
type RawBox=Readonly<{centerENH:Vec;sizeENH:Vec;yawRadians:number}>;
export type D07ServicePlacement=Readonly<{instanceId:string;assetId:string;visual:Pin;transform:{position:Vec;rotation:readonly [number,number,number,number];scale:Vec};collision:Pin|null}>;
type Placement=D07ServicePlacement;
type Leaf=Readonly<{instanceId:string;closed:Vec;open:Vec;rotation:readonly [number,number,number,number]}>;
export const d07ServiceRoutePin={path:'assets-source/world-v4/space/d07-pressure-leaves/native-service-route-candidate.json',bytes:52879,sha256:'0e341278054208f5b6e92d4f435eb561fd39f1a2a5822daf475af18e8932186a'} as const;
const centerIds=['spine--6','landing--6','core-catwalk--6','expedition-outfit-airlock','port-connector','port-dock-spine'] as const;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const vec=(a:unknown):a is Vec=>Array.isArray(a)&&a.length===3&&a.every(finite);
const yaw=(q:readonly number[])=>2*Math.atan2(q[2]!,q[3]!);
const transform=(v:Vec,p:Vec,a:number):Vec=>[p[0]+v[0]*Math.cos(a)-v[1]*Math.sin(a),p[1]+v[0]*Math.sin(a)+v[1]*Math.cos(a),p[2]+v[2]];
const brand:unique symbol=Symbol('verified service route source');
export type D07ServiceVerified=Readonly<{[brand]:true;floors:readonly (readonly Vec[])[];staticBoxes:readonly Box[];leaves:ReadonlyMap<string,{pose:Leaf;local:readonly {min:Vec;max:Vec;offset?:Vec;yaw?:number}[]}>;placements:number;visual:number;sidecars:number;rows:readonly Placement[];resources:readonly Pin[];collisionPins:readonly Pin[];visualDependencies:ReadonlyMap<string,readonly Pin[]>}>;
type Verified=D07ServiceVerified;
const leafIds=['west-leaf--6--1','west-leaf--6-1','outfit-airlock-left','outfit-airlock-right','dock-outer-airlock-left','dock-outer-airlock-right'];
export const d07ServiceLeafSteps=20;
function parseBox(x:RawBox,p:Vec,a:number):Box{
 if(!vec(x.centerENH)||!vec(x.sizeENH)||x.sizeENH.some(n=>n<=0)||!finite(x.yawRadians))throw Error('invalid service obstacle');
 const [e,n,h]=x.sizeENH.map(n=>n/2);return {min:[-e,-n,-h],max:[e,n,h],position:transform(x.centerENH,p,a),yaw:a+x.yawRadians};
}
const polygon=(v:unknown):v is Vec[]=>Array.isArray(v)&&v.length>=3&&v.every(vec);
const hex=(b:ArrayBuffer)=>crypto.subtle.digest('SHA-256',b).then(a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join(''));
export async function readVerifiedD07ServiceRoute(read:(p:string)=>Promise<ArrayBuffer>):Promise<Verified>{
 const pin=async(p:Pin)=>{const b=await read(p.path??p.uri!);if(b.byteLength!==p.bytes||await hex(b)!==p.sha256)throw Error('service route exact pin mismatch '+(p.path??p.uri));return b;};
 const manifest=JSON.parse(new TextDecoder().decode(await pin(d07ServiceRoutePin)));
 if(manifest.candidateOnly!==true||manifest.mountAllowed!==false||manifest.authority!==null||manifest.placements.length!==32||manifest.resources.length!==24||manifest.sidecars.length!==21)throw Error('service route candidate manifest mismatch');
 const rows=manifest.placements as Placement[],resources=manifest.resources as Pin[],sides=manifest.sidecars as Pin[];
 const sources=new Map<string,any>();
 const visualDependencies=new Map<string,readonly Pin[]>();
 await Promise.all(resources.map(async p=>{
  const b=await pin(p);if(!p.uri?.endsWith('.glb'))return;
  const view=new DataView(b);if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==b.byteLength||view.getUint32(16,true)!==0x4e4f534a)throw Error('service GLB header');
  const j=JSON.parse(new TextDecoder().decode(b.slice(20,20+view.getUint32(12,true))));
  const deps=[p];for(const x of [...(j.images??[]),...(j.buffers??[])])if(x.uri){
   const u=new URL(x.uri,'https://source.invalid'+p.uri);
   const dep=u.origin==='https://source.invalid'&&!u.search&&!u.hash&&resources.find(r=>r.uri===u.pathname);
   if(!dep)throw Error('service external resource not pinned '+x.uri);deps.push(dep);
  }
  visualDependencies.set(p.uri,deps);
 }));
 await Promise.all(sides.map(async p=>sources.set(p.path!,JSON.parse(new TextDecoder().decode(await pin(p))))));
 const floors:Vec[][]=[],staticBoxes:Box[]=[];
 for(const id of centerIds){
  const p=rows.find(r=>r.instanceId===id),s=p?.collision&&sources.get(p.collision.path!);
  if(!p||!s||!p.transform.scale.every(x=>x===1))throw Error('service center provider missing '+id);
  const origin=p.transform.position,a=yaw(p.transform.rotation);
  const boxRows=(s.boxes??s.obstacles??s.guards??[]) as RawBox[];
  let paths:unknown[]=s.floorPolygons??[s.floorPolygonENH??s.polygon];
  if(id==='landing--6'){
   const floor=boxRows[0];if(JSON.stringify(floor.centerENH)!=='[1.5,0,-0.15]'||JSON.stringify(floor.sizeENH)!=='[3,7,0.3]')throw Error('landing floor changed');
   paths=[[[0,-3.5,0],[3,-3.5,0],[3,3.5,0],[0,3.5,0]]];
  }
  for(const path of paths){if(!polygon(path)||path.some(v=>v[2]!==0))throw Error('service floor not the authored planar polygon '+id);floors.push(path.map(v=>transform(v,origin,a)));}
  // Source floor slab itself is not a wall; retain every above-floor obstacle.
  for(const b of boxRows){if(!vec(b.centerENH)||!vec(b.sizeENH))throw Error('invalid raw box');
   if(b.centerENH[2]+b.sizeENH[2]/2<=1e-8)continue;staticBoxes.push(parseBox(b,origin,a));}
 }
 const leaves=new Map<string,{pose:Leaf;local:{min:Vec;max:Vec;offset?:Vec;yaw?:number}[]}>();
 for(const pose of [...manifest.gates.west,...manifest.gates.pressureLeaves] as Leaf[]){
  const p=rows.find(x=>x.instanceId===pose.instanceId),s=p?.collision&&sources.get(p.collision.path!);
  if(!p||!s||!leafIds.includes(pose.instanceId)||!vec(pose.closed)||!vec(pose.open))throw Error('service leaf binding missing');
  const local=s.colliders?(s.colliders as {min:Vec;max:Vec}[]).map(b=>{if(!vec(b.min)||!vec(b.max))throw Error('leaf collider');return {min:b.min,max:b.max};}):
   (s.boxes as RawBox[]).map(b=>{const box=parseBox(b,[0,0,0],0);return {min:box.min,max:box.max,offset:box.position,yaw:box.yaw};});
  leaves.set(pose.instanceId,{pose,local});
 }
 if(leaves.size!==6)throw Error('service leaf cardinality');
 return {[brand]:true,floors,staticBoxes,leaves,placements:rows.length,visual:resources.length,sidecars:sides.length,rows,resources,collisionPins:sides,visualDependencies};
}
function inside(poly:readonly Vec[],e:number,n:number){
 let pos=false,neg=false;
 for(let i=0;i<poly.length;i++){const a=poly[i]!,b=poly[(i+1)%poly.length]!,d=(b[0]-a[0])*(n-a[1])-(b[1]-a[1])*(e-a[0]);if(d>1e-7)pos=true;if(d< -1e-7)neg=true;}
 return !(pos&&neg);
}
const rim=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)] as const);
export function d07ServiceRawFloor(v:Verified,e:number,n:number){return v?.[brand]&&v.floors.some(p=>inside(p,e,n))?-6:d07ApproachRawFloor(e,n);}
export function d07ServiceRouteFloor(v:Verified,e:number,n:number,standH:number,maxStep:number,radius:number){
 if(!v?.[brand]||![e,n,standH,maxStep,radius].every(finite)||radius<.28||maxStep<0)return null;
 if(n<319||n>425||Math.abs(standH+6)>.045)return undefined;
 const raw=(a:number,b:number)=>d07ServiceRawFloor(v,a,b);
 const h=raw(e,n);if(h===undefined||Math.abs(h-standH)>maxStep)return null;
 for(const [a,b] of rim){const q=raw(e+a*radius,n+b*radius);if(q===undefined||Math.abs(q-standH)>maxStep)return null;}
 return h;
}
function leafPose(l:Leaf,step:number){
 if(!Number.isInteger(step)||step<0||step>d07ServiceLeafSteps)throw RangeError('service leaf step');
 const f=step/d07ServiceLeafSteps,p=l.closed.map((x,i)=>x+(l.open[i]!-x)*f) as unknown as Vec;
 return {position:p,yaw:yaw(l.rotation)};
}
function leafBoxes(row:{pose:Leaf;local:readonly {min:Vec;max:Vec;offset?:Vec;yaw?:number}[]},step:number){
 const p=leafPose(row.pose,step);
 return row.local.map(b=>({min:b.min,max:b.max,position:b.offset?transform(b.offset,p.position,p.yaw):p.position,yaw:p.yaw+(b.yaw??0)}));
}
export function d07ServiceRouteBodyBlocked(v:Verified,readStep:(id:string)=>number,b:D07Body){
 if(!v?.[brand]||![b.east,b.north,b.height,b.radius,b.bodyHeight].every(finite)||b.radius<.28||b.bodyHeight<1.8)return true;
 return v.staticBoxes.some(x=>d07BodyHitsBox(x,x,b))||[...v.leaves.entries()].some(([id,row])=>leafBoxes(row,readStep(id)).some(x=>d07BodyHitsBox(x,x,b)));
}
export function d07ServiceLeafSweepClear(v:Verified,id:string,from:number,to:number,bodies:readonly D07Body[]){
 const l=v?.leaves.get(id);if(!v?.[brand]||!l||Math.abs(from-to)!==1||bodies.some(b=>![b.east,b.north,b.height,b.radius,b.bodyHeight].every(finite)||b.radius<.28||b.bodyHeight<1.8))return false;
 const a=leafPose(l.pose,from),b=leafPose(l.pose,to),margin=Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1]);
 return [...leafBoxes(l,from),...leafBoxes(l,to)].every(x=>bodies.every(body=>!d07BodyHitsBox(x,x,body,margin)));
}
/** Render and physics consume the same exact leaf interpolation. */
export function d07ServiceLeafTransform(v:D07ServiceVerified,id:string,step:number){
 const l=v?.leaves.get(id);if(!v?.[brand]||!l)return;
 const p=leafPose(l.pose,step);return {position:p.position,rotation:l.pose.rotation};
}
/** This is a selection envelope, not a floor grant. The original port
 * spine polygon is E184..328/N419..425; only the surveyed berth-center
 * corridor E201.55..310.45/N421.7..422.5 is added for fleet opt-in. Every
 * foot still passes the original full-capsule source polygon and blockers. */
export function d07FleetSpineRegion(p:{east:number;north:number;height:number}){
 return [p.east,p.north,p.height].every(finite)&&Math.abs(p.height+6)<=.045&&
  p.east>=201.55&&p.east<=310.45&&p.north>=421.7&&p.north<=422.5;
}
export function d07ServiceRegion(p:{east:number;north:number;height:number},fullPortSpine=false){
 return [p.east,p.north,p.height].every(finite)&&Math.abs(p.height+6)<=.045&&
  (Math.abs(p.east-256)<=4.3&&p.north>=319&&p.north<=(fullPortSpine?422.5:425)||fullPortSpine&&d07FleetSpineRegion(p));
}
