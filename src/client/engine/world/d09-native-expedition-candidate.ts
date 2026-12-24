/** Single original expedition berth selection. No default loader wiring or
 * game movement grant; prepare separately only when approaching the berth. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';
import {enToRender,quatToRender} from '../../../shared/world-v4/coordinates';
import {d09ExpeditionFloor,d09ExpeditionBodyBlocked,type D09ExpeditionVerified} from '../../../shared/world-v4/space/d09-expedition-support';
import {d09HatchPose,type D09Verified} from '../../../shared/world-v4/space/d09-hatch-geometry';
import type {D07ServiceVerified} from '../../../shared/world-v4/space/d07-service-route-support';
export const d09NativeExpeditionChunk='original-weiyang-d09-expedition';
export const d09NativeExpeditionLeaf='port-expedition-cabin-17';
export function d09NativeExpeditionSelection(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,readStep:()=>number){
 const domainId='weiyang-hub',chunkId=d09NativeExpeditionChunk,registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]};
 const assets:NonNullable<CompiledRegistry['chunks'][number]['assets']>=[],instances:CompiledRegistry['chunks'][number]['instances']=[],visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 const owner=v.placements.find(p=>p.instanceId==='port-dock-expedition');if(!owner?.visual.uri)throw Error('D09 source support owner missing');
 for(const p of v.placements){
  const pin=p.visual,uri=pin.uri,assetId='d09-expedition:'+p.assetId;
  const deps=uri&&v.visualDependencies.get(uri);if(!uri||!deps)throw Error('D09 exact visual closure unavailable');
  if(!assets.some(a=>a.assetId===assetId))assets.push({assetId,kind:p.dynamic?'dynamic-interactive':'fixed-static',revision:pin.sha256,visual:{materialFamily:'original-weiyang-expedition',lods:[{level:0,uri,sha256:pin.sha256,byteLength:pin.bytes}]},
   collision:p.instanceId===owner.instanceId?{uri:'source-grid://'+chunkId,supportRequired:true}:{uri:'unresolved://d09-expedition-exact-source-grid',supportRequired:false}});
  instances.push({instanceId:p.instanceId,assetId,domainId,chunkId,transform:{position:[...p.transform.position],rotation:[...p.transform.rotation],scale:[...p.transform.scale]}});
  visualDependencies.set(uri,deps.map(x=>({uri:x.uri!,sha256:x.sha256,bytes:x.bytes})));
 }
 registry.chunks.push({chunkId,domainId,bounds:{min:[258,422,-9],max:[290,464,-2]},assets,instances});
 const owns=(e:number,n:number)=>e>260.3&&e<=275.5&&n>=421.7&&n<=449;
 const surface:SupportSurfaceProvider={id:chunkId+'.exact-route',domainId,chunkId,instanceId:owner.instanceId,
  sourceResource:{uri:owner.visual.uri,bytes:owner.visual.bytes,sha256:owner.visual.sha256},
  bounds:{west:260.3,east:275.5,south:421.7,north:449,bottomH:-6.22,topH:-5.75},
  sample:(e,n)=>{if(!owns(e,n))return null;const q=d09ExpeditionFloor(v,s,e,n,-6,.22,.28);return typeof q==='number'?{heightH:q,normal:[0,0,1]}:null;},
  walkSupport:q=>owns(q.east,q.north)?d09ExpeditionFloor(v,s,q.east,q.north,q.standH,q.maxStep,Math.max(.28,q.radius)):undefined,
  blocksBody:q=>owns(q.east,q.north)&&Math.abs(q.standH+6)<.25&&d09ExpeditionBodyBlocked(v,h,readStep(),{east:q.east,north:q.north,height:q.standH,radius:Math.max(.28,q.radius),bodyHeight:Math.max(1.8,q.bodyHeight)}),
 };
 return {registry,visualDependencies,sourceGridSurfaces:new Map([[chunkId,surface]])};
}
type Root={setLocalPosition(x:number,y:number,z:number):unknown;setLocalRotation(x:number,y:number,z:number,w:number):unknown};
export function createD09ExpeditionPresentation(find:(id:string)=>Root|undefined,revision:number){
 let step=0,serial=-1,last:Root|undefined;
 return {step:()=>last&&last===find(d09NativeExpeditionLeaf)?step:0,revision:()=>serial,
  apply(raw:unknown){
   if(!raw||typeof raw!=='object')return false;const p=raw as Record<string,unknown>;
   if(Object.keys(p).sort().join(',')!=='domain,domainRevision,phase,revision,ship,step'||p.domain!=='weiyang-hub'||p.ship!=='expedition'||p.domainRevision!==revision||
     !Number.isSafeInteger(p.revision)||Number(p.revision)<serial||!Number.isInteger(p.step)||Number(p.step)<0||Number(p.step)>20)return false;
   const n=Number(p.step),r=Number(p.revision);
   if(p.phase==='closed'?n!==0:p.phase==='open'?n!==20:p.phase==='opening'||p.phase==='closing'?false:true)return false;
   if(r===serial&&n!==step)return false;
   const root=find(d09NativeExpeditionLeaf);if(!root)return false;
   if(root===last&&r===serial)return true;
   try{const t=d09HatchPose('expedition',n).leaf;root.setLocalPosition(...enToRender([...t.position]));root.setLocalRotation(...quatToRender([0,0,Math.sin(t.yaw/2),Math.cos(t.yaw/2)]));}
   catch{return false;}
   last=root;step=n;serial=r;return true;
  }};
}
