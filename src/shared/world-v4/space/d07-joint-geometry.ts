/** Reviewed candidate D07 V/S source. No mount or admission grant here. */
export const d07LeafSteps=20;
export const d07JointSpecPin={path:'assets-source/world-v4/review-d6-pre/d07-canonical-joint-v2.json',bytes:12579,sha256:'2e52036e3633544bf00d04033a41b2944cf339d58cd8171db853438c8f77e8b5'} as const;
const base='assets-source/world-v4/space/d07-joint-leaves/';
export const d07JointPins={
 frame:{assetId:'uw.space.df2-canonical-joint.frame',uri:'/models/world-v4/space/df2-canonical-joint/frame.glb',bytes:4500,sha256:'51166f07ca1c3b3e57ae573b4579838575647e3c9499289661391d7560c02eb4',sidecar:base+'frame-collision.json',sidecarBytes:2480,sidecarSha256:'630f201bb96b663ece4f65d28eec0ca43cbed56eb8c1b974912f415e015950a0'},
 left:{assetId:'uw.space.d07-joint.left',uri:'/models/world-v4/space/d07-joint-leaves/left.glb',bytes:2580,sha256:'e965e520a96dc63148fbb67b9b091d35d84180468f620b845ec9d230c131e7d7',sidecar:base+'left-collision.json',sidecarBytes:1214,sidecarSha256:'6d23ff8cbb83640696c9cdbb24c99034be158588992999d71819801f6b176661'},
 right:{assetId:'uw.space.d07-joint.right',uri:'/models/world-v4/space/d07-joint-leaves/right.glb',bytes:2032,sha256:'31c1bab6d131c5a7e4739441ab695068547710c42968fcde2c998dad9977db15',sidecar:base+'right-collision.json',sidecarBytes:915,sidecarSha256:'d82da05ad3dcec0ee92a2fada7a8848a4b5792410ed8d6ebb68544bd902599c4'},
 mount:{assetId:'uw.space.d07-joint.mount',uri:'/models/world-v4/space/d07-joint-leaves/mount.glb',bytes:2048,sha256:'291e6de41b74705ad30294e9a7ed1989c4a6eff17804f3a60a8f4c81212f4146',sidecar:base+'mount-collision.json',sidecarBytes:889,sidecarSha256:'0608aab907a55d636026ed877b940043b8e661b5280671e183d72ec608f03694'},
} as const;
export type D07Part=keyof typeof d07JointPins;
type ENH=readonly [number,number,number];
type Box=Readonly<{min:ENH;max:ENH}>;
type Placement=Readonly<{position:ENH;yaw:number}>;
export type D07Parts=Readonly<Record<D07Part,readonly Box[]>>;
export type D07LeafPair=Readonly<{left:number;right:number}>;
export type D07Body=Readonly<{east:number;north:number;height:number;radius:number;bodyHeight:number}>;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const vec=(v:unknown):v is ENH=>Array.isArray(v)&&v.length===3&&v.every(finite);
const validStep=(n:number)=>Number.isInteger(n)&&n>=0&&n<=d07LeafSteps;
export function d07JointPlacements(p:D07LeafPair):Readonly<Record<D07Part,Placement>>{
 if(!validStep(p.left)||!validStep(p.right))throw RangeError('D07 leaf step outside reviewed progression');
 return {
  frame:{position:[256,296,-6],yaw:0},mount:{position:[256,296,-6],yaw:0},
  left:{position:[255.1,296.42,-6],yaw:Math.PI/2*p.left/d07LeafSteps},
  right:{position:[256.9,296.42,-6],yaw:Math.PI-Math.PI/2*p.right/d07LeafSteps},
 };
}
/** Host must check sidecar length and SHA against the pin before parsing. */
export function parseD07JointBoxes(raw:unknown,part:D07Part):readonly Box[]{
 if(!raw||typeof raw!=='object')throw Error('invalid D07 sidecar');
 const r=raw as Record<string,unknown>,frame=r.frame as Record<string,unknown>|undefined;
 if(r.schemaVersion!==2||r.assetId!==d07JointPins[part].assetId||r.source!==d07JointPins[part].uri||
    frame?.space!=='instance-local'||frame.axes!=='ENH'||!Array.isArray(r.colliders)||!r.colliders.length)throw Error('D07 sidecar binding mismatch');
 return r.colliders.map(b=>{
  if(!b||typeof b!=='object'||!vec(b.min)||!vec(b.max)||b.min.some((v:number,i:number)=>v>b.max[i]))throw Error('invalid D07 collision box');
  return Object.freeze({min:[...b.min] as unknown as ENH,max:[...b.max] as unknown as ENH});
 });
}
const boxDistance=(a:number,lo:number,hi:number)=>Math.max(lo-a,a-hi,0);
const validBody=(b:D07Body)=>[b.east,b.north,b.height,b.radius,b.bodyHeight].every(finite)&&b.radius>=.28&&b.bodyHeight>=1.8;
export function d07BodyHitsBox(box:Box,p:Placement,b:D07Body,margin=0){
 const [e,n,h]=p.position,dx=b.east-e,dn=b.north-n,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 if(b.height+b.bodyHeight<h+box.min[2]||b.height>h+box.max[2])return false;
 return Math.hypot(boxDistance(dx*c+dn*s,box.min[0],box.max[0]),boxDistance(-dx*s+dn*c,box.min[1],box.max[1]))<=b.radius+margin;
}
export function d07JointBlocks(parts:D07Parts,p:D07LeafPair,b:D07Body){
 if(!validBody(b))return true;
 const poses=d07JointPlacements(p);
 return (Object.keys(poses) as D07Part[]).some(k=>parts[k].some(a=>d07BodyHitsBox(a,poses[k],b)));
}
/** Conservative cover of every intermediate angle; maximum displacement
 * between sampled poses bounds the radius expansion. No wide jump or
 * simultaneous moving leaf is accepted. */
export function d07JointSweepClear(parts:D07Parts,before:D07LeafPair,after:D07LeafPair,bodies:readonly D07Body[]){
 const aa=d07JointPlacements(before),bb=d07JointPlacements(after);
 if(bodies.some(x=>!validBody(x)))return false;
 const moved=(['left','right'] as const).filter(k=>before[k]!==after[k]);
 if(moved.length!==1||Math.abs(before[moved[0]!] - after[moved[0]!])!==1)return false;
 const k=moved[0]!,start=aa[k],end=bb[k],delta=end.yaw-start.yaw,subdivisions=4;
 return parts[k].every(box=>{
  const radius=Math.hypot(Math.max(Math.abs(box.min[0]),Math.abs(box.max[0])),Math.max(Math.abs(box.min[1]),Math.abs(box.max[1])));
  const margin=radius*Math.abs(delta)/subdivisions;
  for(let i=0;i<=subdivisions;i++)if(bodies.some(b=>d07BodyHitsBox(box,{position:start.position,yaw:start.yaw+delta*i/subdivisions},b,margin)))return false;
  return true;
 });
}