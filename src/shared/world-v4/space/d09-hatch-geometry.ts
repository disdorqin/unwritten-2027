/** Exact reviewed four-hatch candidate geometry. No default mount or dock grant. */
import {d07BodyHitsBox,type D07Body} from './d07-joint-geometry.js';
type Vec=readonly [number,number,number];
type Box=Readonly<{min:Vec;max:Vec}>;
export const d09Ships=['interceptor','escort','expedition','transport-engineering'] as const;
export type D09Ship=typeof d09Ships[number];
const basePositions:Readonly<Record<D09Ship,Vec>>={
 interceptor:[201.1499999761581,436.69000005722046,-6],
 escort:[237.1499999761581,436.69000005722046,-6],
 expedition:[273.14999997615814,436.69000005722046,-6],
 'transport-engineering':[309.14999997615814,436.69000005722046,-6],
};
export const d09HatchSteps=20;
const folder='assets-source/world-v4/space/d09-hatch-mount/';
export const d09Pins={
 variant:{path:folder+'variant.json',bytes:2545,sha256:'f0abd341f167f63a1eb7178c1bb7d955352101015d3bf40fc0ebc1d3239aa8ed'},
 registry:{path:'assets-source/world-v4/review-d6-pre/registry-candidate.json',bytes:9271792,sha256:'e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16'},
 receipt:{path:'assets-source/world-v4/review-d6-pre/d09-four-ship-receipt.json',bytes:3323,sha256:'b9042a1234054fe6178a7d0463786ad8363a8e354855b06f7fe16d6e0fd7306d'},
 leaf:{assetId:'uw.space.d09-hatch.leaf',uri:'/models/world-v4/space/tls-v1/boarding-v1/aft-pressure-leaf.glb',bytes:205460,sha256:'8452f85ac4d256927042252c24d602f6dbed4e20bd2b6ee0190dbae4a05a57d2',sidecar:folder+'leaf-collision.json',sidecarBytes:1151,sidecarSha256:'590e66cc7fb6ab8142a8061f7177f828b17ec1a304a298a421a07426a581a4f0'},
 mount:{assetId:'uw.space.d09-hatch.mount',uri:'/models/world-v4/space/d09-hatch-mount/mount.glb',bytes:2072,sha256:'ddccabfb7af20fc5ece1930fa3fc0725eae2c150a843dcfb02ef8e4e574444bb',sidecar:folder+'mount-collision.json',sidecarBytes:885,sidecarSha256:'766fe3f620e8259bcbbc0972cfa6497a01b00d1e76f95a9a7d09d306a6c5d95c'},
} as const;
const brand:unique symbol=Symbol('verified-D09-hatch-candidate');
export type D09Verified=Readonly<{[brand]:true;leaf:readonly Box[];mount:readonly Box[]}>;
export function isD09Verified(v:unknown):v is D09Verified{return !!v&&typeof v==='object'&&(v as D09Verified)[brand]===true;}
const vec=(v:unknown):v is Vec=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function parse(raw:unknown,k:'leaf'|'mount'){
 const r=raw as {schemaVersion?:number;assetId?:string;source?:string;frame?:{space:string;axes:string};colliders?:{min:Vec;max:Vec}[]};
 if(r?.schemaVersion!==2||r.assetId!==d09Pins[k].assetId||r.source!==d09Pins[k].uri||r.frame?.space!=='instance-local'||r.frame.axes!=='ENH'||!Array.isArray(r.colliders)||!r.colliders.length)throw Error('D09 collision source mismatch');
 return r.colliders.map(b=>{if(!vec(b.min)||!vec(b.max)||b.min.some((x,i)=>x>b.max[i]))throw Error('D09 invalid collider');return {min:b.min,max:b.max};});
}
/** All four poses come from the exact candidate registry; no suffix guess. */
export async function readVerifiedD09Candidate(read:(p:string)=>Promise<ArrayBuffer>):Promise<D09Verified>{
 const pin=async(p:{path:string;bytes:number;sha256:string}|{uri:string;bytes:number;sha256:string})=>{
  const b=await read('path' in p?p.path:p.uri);
  if(b.byteLength!==p.bytes||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')!==p.sha256)throw Error('D09 exact resource mismatch');
  return b;
 };
 const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
 const [v,r,receipt]=await Promise.all([pin(d09Pins.variant),pin(d09Pins.registry),pin(d09Pins.receipt)]).then(a=>a.map(json));
 if(v.candidateOnly!==true||v.mountAllowed!==false||v.closedDefault!==true||v.binding!==null||v.sourceLeaf.sha256!==d09Pins.leaf.sha256||
    JSON.stringify(v.shipIds)!==JSON.stringify(d09Ships)||JSON.stringify(v.shiftInAssemblyWorldENH)!=='[0,-0.06,0]'||
    receipt.candidateOnly!==true||receipt.mountAllowed!==false)throw Error('D09 original candidate policy mismatch');
 for(const id of d09Ships){const p=r.placements?.['port-'+id+'-cabin-17']?.compiledTransform;
  if(JSON.stringify(p?.position)!==JSON.stringify(basePositions[id])||JSON.stringify(p?.scale)!=='[1,1,1]')throw Error('D09 exact source placement mismatch');}
 const shapes=await Promise.all((['leaf','mount'] as const).map(async k=>{
  const p=d09Pins[k];await pin(p);return parse(json(await pin({path:p.sidecar,bytes:p.sidecarBytes,sha256:p.sidecarSha256})),k);
 }));
 return {[brand]:true,leaf:shapes[0]!,mount:shapes[1]!};
}
export function d09HatchPose(ship:D09Ship,step:number){
 if(!d09Ships.includes(ship)||!Number.isInteger(step)||step<0||step>d09HatchSteps)throw RangeError('D09 pose outside exact hatch progression');
 const p=basePositions[ship];
 return {mount:{position:p,yaw:0},leaf:{position:[p[0],p[1]-.06,p[2]] as Vec,yaw:-Math.PI/2*step/d09HatchSteps}};
}
const validBody=(b:D07Body)=>[b.east,b.north,b.height,b.radius,b.bodyHeight].every(Number.isFinite)&&b.radius>=.28&&b.bodyHeight>=1.8;
export function d09HatchBlocks(v:D09Verified,ship:D09Ship,step:number,b:D07Body){
 if(!isD09Verified(v)||!validBody(b))return true;
 const p=d09HatchPose(ship,step);
 return v.mount.some(x=>d07BodyHitsBox(x,p.mount,b))||v.leaf.some(x=>d07BodyHitsBox(x,p.leaf,b));
}
export function d09HatchSweepClear(v:D09Verified,ship:D09Ship,from:number,to:number,bodies:readonly D07Body[]){
 if(!isD09Verified(v)||bodies.some(x=>!validBody(x))||Math.abs(from-to)!==1)return false;
 const a=d09HatchPose(ship,from).leaf,b=d09HatchPose(ship,to).leaf,delta=b.yaw-a.yaw;
 return v.leaf.every(box=>{
  const r=Math.hypot(Math.max(Math.abs(box.min[0]),Math.abs(box.max[0])),Math.max(Math.abs(box.min[1]),Math.abs(box.max[1])));
  const margin=r*Math.abs(delta)/4;
  for(let i=0;i<=4;i++)if(bodies.some(body=>d07BodyHitsBox(box,{position:a.position,yaw:a.yaw+delta*i/4},body,margin)))return false;
  return true;
 });
}