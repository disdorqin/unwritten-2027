/** First authored connector toward the eastern island. The selection carries
 * only its reviewed bridge and receiving ground. It grants no sky entry,
 * landing, aircraft authorization or later island admission. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportHit} from '../physics/support';

const base='/models/world-v4/sky/';
const proof='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
const server=base+'east-link-exact-r1/';
export const originalSkyEastLinkPieces=[
 {chunkId:'core-link-r3-0--1-0',id:'uw.sky.core-link-r3.east-overpass',instanceId:'east-overpass',
  position:[43,-5,750],bounds:{min:[42.92,-6.6,749.88],max:[95.16,-3.4,753.12]},
  visual:{uri:base+'core-link-r3/east-overpass-lod0.glb',sha256:'54f8d299a83640c397aa78c6654e2e310740afe5e329fa79baebbcf3e4c0370f',bytes:34448},
  support:{uri:server+'bridge.json',source:proof+'uw.sky.core-link-r3.east-overpass.json',sha256:'a2ea5a334482b44019d64560e058a66febefe2bcf3343608d9f687e768fdab7b',bytes:8571}},
 {chunkId:'main-island-r2-1--1-0',id:'uw.sky.main-island-r2.main-terrain-1--1',instanceId:'main-terrain-1--1',
  position:[64,-64,750],bounds:{min:[63.8686244669144,-64,728.5029560974011],max:[120.18,.005889434907913937,751.14]},
  visual:{uri:base+'main-island-r2/main-terrain-1--1-lod0.glb',sha256:'01bd57ab352f55d182ded6dd674d72e43bc1d0d9600e4d534bae38b571d0ede6',bytes:18612},
  support:{uri:server+'east-apron.json',source:proof+'uw.sky.main-island-r2.main-terrain-1--1.json',sha256:'9e9264be133cec541e08621d933ee3dade9ab06d4ea5dd3daead35714f593c27',bytes:7843}},
] as const;

export function originalSkyEastLinkSelection(){
 const visualDependencies=new Map<string,VerifiedVisualPin[]>();
 const chunks:CompiledRegistry['chunks']=originalSkyEastLinkPieces.map(p=>{
  visualDependencies.set(p.visual.uri,[p.visual]);
  return {chunkId:p.chunkId,domainId:'sky',bounds:{min:[...p.bounds.min],max:[...p.bounds.max]},
   assets:[{assetId:p.id,kind:'fixed-static',revision:p.visual.sha256,visual:{materialFamily:'sky',
    lods:[{level:0,uri:p.visual.uri,sha256:p.visual.sha256,byteLength:p.visual.bytes}]},
    collision:{uri:p.support.uri,sha256:p.support.sha256,byteLength:p.support.bytes,supportRequired:true}}],
   instances:[{instanceId:p.instanceId,assetId:p.id,domainId:'sky',chunkId:p.chunkId,transform:{position:[...p.position],rotation:[0,0,0,1],scale:[1,1,1]}}]};
 });
 return {registry:{schemaVersion:1,domainId:'sky',chunks} satisfies CompiledRegistry,visualDependencies};
}

/** Only a body already standing on the certified bridge can cross the old
 * island's abstract "outside my shell" boundary. The original real rails and
 * walls, the bridge's own guards, and the landing floor still apply. */
export function originalSkyEastLinkOwnsRimFoot(o:{east:number;north:number;standH:number;radius:number;
 bridgeMounted:boolean;apronMounted:boolean;hit?:Pick<SupportHit,'chunkId'|'instanceId'|'topH'>|null}){
 const [bridge]=originalSkyEastLinkPieces;
 return o.bridgeMounted&&o.apronMounted&&!!o.hit&&o.hit.chunkId===bridge.chunkId&&o.hit.instanceId===bridge.instanceId&&
  [o.east,o.north,o.standH,o.radius,o.hit.topH].every(Number.isFinite)&&o.radius>=0&&o.radius<=.33&&
  o.east>=43&&o.east<=95.08&&Math.abs(o.north+5)+o.radius<=1.6&&Math.abs(o.standH-o.hit.topH)<=.035;
}
