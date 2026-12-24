import {D19_LANDING_DECK_PIN,D19_LANDING_GEAR_PIN,D19_LANDING_RAMP_PIN,d19LandingProviders,type D19LandingSource} from '../../../shared/world-v4/space/d19-landing-source';
import {D19_THRESHOLD_ASSET,D19_THRESHOLD_INSTANCE,D19_THRESHOLD_SUPPORT} from '../../../shared/world-v4/space/d19-threshold-source';
/** Reusable exact single-ship V/S staging. Source-only, not connected to the
 * current main loader. Caller must hold one authorized berth lease. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';
import {enToRender,quatToRender} from '../../../shared/world-v4/coordinates';
import {d09ExpeditionFloor,d09ExpeditionBodyBlocked,type D09ExpeditionVerified} from '../../../shared/world-v4/space/d09-expedition-support';
import {readD09ShipPacket} from '../../../shared/world-v4/space/d09-ship-selection';
import {d09HatchPose,type D09Ship,type D09Verified} from '../../../shared/world-v4/space/d09-hatch-geometry';
import type {D07ServiceVerified} from '../../../shared/world-v4/space/d07-service-route-support';
export const d09NativeShipChunk=(ship:D09Ship)=>'original-weiyang-d09-'+ship;
export const d09NativeShipLeaf=(ship:D09Ship)=>'port-'+ship+'-cabin-17';
export function d09NativeShipSelection(v:D09ExpeditionVerified,h:D09Verified,s:D07ServiceVerified,readStep:()=>number,sharedSpine=false,landing?:D19LandingSource){
 const ship=v.ship,domainId='weiyang-hub',chunkId=d09NativeShipChunk(ship),registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]};
 const assets:NonNullable<CompiledRegistry['chunks'][number]['assets']>=[],instances:CompiledRegistry['chunks'][number]['instances']=[],visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 const owner=v.placements.find(p=>p.instanceId==='port-dock-'+ship);if(!owner?.visual.uri)throw Error('D09 source support owner missing');
 for(const p of v.placements){
  const pin=p.visual,uri=pin.uri,threshold=p.instanceId===D19_THRESHOLD_INSTANCE,assetId=threshold?D19_THRESHOLD_ASSET.assetId:'d09-'+ship+':'+p.assetId;
  const deps=uri&&v.visualDependencies.get(uri);if(!uri||!deps)throw Error('D09 exact visual closure unavailable');
  if(!assets.some(a=>a.assetId===assetId))assets.push({assetId,kind:p.dynamic?'dynamic-interactive':'fixed-static',revision:pin.sha256,visual:{materialFamily:'original-weiyang-'+ship,lods:[{level:0,uri,sha256:pin.sha256,byteLength:pin.bytes}]},
   collision:threshold?{uri:'/__uw4/native-d07-source/'+D19_THRESHOLD_SUPPORT.path,sha256:D19_THRESHOLD_SUPPORT.sha256,byteLength:D19_THRESHOLD_SUPPORT.bytes,supportRequired:true}:p.instanceId===owner.instanceId?{uri:'source-grid://'+chunkId,supportRequired:true}:{uri:'unresolved://d09-'+ship+'-exact-source-grid',supportRequired:false}});
  instances.push({instanceId:p.instanceId,assetId,domainId,chunkId,transform:{position:[...p.transform.position],rotation:[...p.transform.rotation],scale:[...p.transform.scale]}});
  visualDependencies.set(uri,deps.map(x=>({uri:x.uri!,sha256:x.sha256,bytes:x.bytes})));
 }
 if(landing){
  if(ship!=='expedition'||!v.threshold||!('berth' in v)||!v.berth||owner.visual.sha256!==D19_LANDING_DECK_PIN.sha256)throw Error('D19 revised deck source not exclusively selected');
  const stage=d19LandingProviders(landing,0,(v.berth as {initialFold:Parameters<typeof d19LandingProviders>[2]}).initialFold);
  for(const [id,pin,t] of [['d19-expedition-stowed-gear',D19_LANDING_GEAR_PIN,stage.gearTransform],['d19-expedition-folding-ramp',D19_LANDING_RAMP_PIN,stage.rampTransform]] as const){
   const assetId='d09-expedition:'+id;
   assets.push({assetId,kind:'dynamic-interactive',revision:pin.sha256,visual:{materialFamily:'original-weiyang-expedition',lods:[{level:0,uri:pin.uri,sha256:pin.sha256,byteLength:pin.bytes}]},collision:{uri:'unresolved://d19-selected-landing-source-grid',supportRequired:false}});
   instances.push({instanceId:id,assetId,domainId,chunkId,transform:{position:[...t.position],rotation:[...t.rotation],scale:[...t.scale]}});
   visualDependencies.set(pin.uri,[pin]);
  }
 }
 const eastbound=v.centerE>256;
 const west=eastbound?260.3:v.centerE-.45,east=eastbound?v.centerE+.92+.58:251.7;
 registry.chunks.push({chunkId,domainId,bounds:{min:[Math.min(west,v.centerE-16),421.7,-9],max:[Math.max(east,v.centerE+16),464,-2]},assets,instances});
 const owns=(e:number,n:number)=>(eastbound?e>west&&e<=east:e>=west&&e<east)&&(sharedSpine?n>422.5:n>=421.7)&&n<=449;
 const surface:SupportSurfaceProvider={id:chunkId+'.exact-route',domainId,chunkId,instanceId:owner.instanceId,
  sourceResource:{uri:owner.visual.uri,bytes:owner.visual.bytes,sha256:owner.visual.sha256},
  bounds:{west,east,south:421.7,north:449,bottomH:-6.22,topH:-5.75},
  sample:(e,n)=>{if(!owns(e,n))return null;const q=d09ExpeditionFloor(v,s,e,n,-6,.22,.28);return typeof q==='number'?{heightH:q,normal:[0,0,1]}:null;},
  walkSupport:q=>owns(q.east,q.north)?d09ExpeditionFloor(v,s,q.east,q.north,q.standH,q.maxStep,Math.max(.28,q.radius)):undefined,
  blocksBody:q=>owns(q.east,q.north)&&Math.abs(q.standH+6)<.25&&d09ExpeditionBodyBlocked(v,h,readStep(),{east:q.east,north:q.north,height:q.standH,radius:Math.max(.28,q.radius),bodyHeight:Math.max(1.8,q.bodyHeight)}),
 };
 return {registry,visualDependencies,sourceGridSurfaces:new Map([[chunkId,surface]])};
}
type Root={setLocalPosition(x:number,y:number,z:number):unknown;setLocalRotation(x:number,y:number,z:number,w:number):unknown};
export function createD09ShipPresentation(ship:D09Ship,find:(id:string)=>Root|undefined,revision:number){
 let step=0,serial=-1,last:Root|undefined,suspended=false,suspendedRoot:Root|undefined;
 const pose=(root:Root,n:number)=>{const t=d09HatchPose(ship,n).leaf;root.setLocalPosition(...enToRender([...t.position]));root.setLocalRotation(...quatToRender([0,0,Math.sin(t.yaw/2),Math.cos(t.yaw/2)]));};
 return {step:()=>!suspended&&last&&last===find(d09NativeShipLeaf(ship))?step:0,revision:()=>serial,
  suspend(){
   const root=find(d09NativeShipLeaf(ship));suspended=true;if(!root||root===suspendedRoot)return;
   try{pose(root,0);suspendedRoot=root;}catch{/* collision remains closed */}
  },
  apply(raw:unknown){
   const packet=readD09ShipPacket(raw,ship);if(!packet||packet.domainRevision!==revision||packet.revision<serial)return false;
   const n=packet.step,r=packet.revision;
   if(r===serial&&n!==step)return false;
   const root=find(d09NativeShipLeaf(ship));if(!root)return false;
   if(root===last&&r===serial&&!suspended)return true;
   try{pose(root,n);}
   catch{return false;}
   last=root;step=n;serial=r;suspended=false;suspendedRoot=undefined;return true;
  }};
}
