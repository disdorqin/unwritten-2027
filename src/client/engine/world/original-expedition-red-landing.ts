import type {CompiledAsset,CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';
import {blocked,supportAt,supportSurfacesAt,validateTerrainCollider,type TerrainCollider} from '../../../../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';
import {createOriginalGa21Ground,readVerifiedExpeditionAsset as readVerified} from './original-ga21-ground';
import redPins from '../../../shared/world-v4/space/original-expedition-red-landing-pins.json';
import otherSites from '../../../shared/world-v4/space/original-ga21-expedition-pins.json';

export const originalRedLandingDomain='alien-red-landing';
export const originalRedLandingChunk='original-expedition-red-landing';
export const originalRedLandingPins=redPins;
const sites={'alien-red-landing':{origin:{east:0,north:0},pins:redPins},...otherSites} as const;
export type OriginalGa21ExpeditionDomain=keyof typeof sites;
export const originalGa21ExpeditionDomains=Object.freeze(Object.keys(sites) as OriginalGa21ExpeditionDomain[]);
const sourceRevision='ga21-terrain-v1';
/** Visual geometry and colliders come from the same original GA21 scene.
 * This only registers downloadable V/S. It grants no entry, reward or movement. */
export function loadOriginalExpeditionRedLanding(options:{signal?:AbortSignal;fetchBytes?:(uri:string)=>Promise<ArrayBuffer>}={}){
 return loadOriginalGa21Expedition(originalRedLandingDomain,options);
}
export async function loadOriginalGa21Expedition(domainId:OriginalGa21ExpeditionDomain,options:{signal?:AbortSignal;fetchBytes?:(uri:string)=>Promise<ArrayBuffer>}={}){
 if(!Object.hasOwn(sites,domainId))throw Error('unknown original expedition domain');
 const {pins,origin}=sites[domainId],chunkId='original-expedition-'+domainId.slice(6),E=origin.east,N=origin.north;
 const [heightBytes,colliderBytes]=await Promise.all([readVerified(pins.heights,options),readVerified(pins.colliders,options)]);
 const data=JSON.parse(new TextDecoder().decode(colliderBytes)) as {domainId?:string;sourceRevision?:string;colliders?:TerrainCollider[]};
 if(data.domainId!==domainId||data.sourceRevision!==sourceRevision||!Array.isArray(data.colliders)||!data.colliders.length)throw Error('invalid original expedition source');
 const colliders=data.colliders;colliders.forEach(validateTerrainCollider);
 const tile=createOriginalGa21Ground(heightBytes,domainId.startsWith('alien-red-')?'red-gravel':'silent-signal',sourceRevision);
 const surface:SupportSurfaceProvider={id:chunkId+'.support',chunkId:chunkId,instanceId:chunkId+'.terrain',domainId:domainId,
  sourceResource:pins.heights,centreFootOnly:true,bounds:{west:E,east:E+512,south:N,north:N+512,bottomH:0,topH:512},
  sample(e,n){e-=E;n-=N;const t=tile(e,n),s=t.length?supportSurfacesAt(t,colliders,e,n)[0]:undefined;return s?{heightH:s.height,normal:[s.normalEast,s.normalNorth,s.normalUp]}:null;},
  walkSupport(q){const e=q.east-E,n=q.north-N,t=tile(e,n);if(!t.length)return null;
   const selected=supportAt(t,colliders,e,n,{footHeight:q.standH,maxRise:Math.min(q.maxStep,.22),maxDrop:Math.min(q.maxStep,.35)});
   return selected&&!blocked(colliders,{east:e,north:n,height:selected.height},Math.max(.28,q.radius),1.7,true,.22)?selected.height:null;},
  blocksBody:q=>blocked(colliders,{east:q.east-E,north:q.north-N,height:q.standH},Math.max(.28,q.radius),q.bodyHeight,true,.22),
 };
 const assets:CompiledAsset[]=(['terrain','art'] as const).map((name)=>{
  const p=pins[name];return {assetId:chunkId+'.'+name,kind:'fixed-static',revision:p.sha256,
   visual:{materialFamily:'original-ga21-'+domainId,lods:[{level:0,uri:p.uri,byteLength:p.bytes,sha256:p.sha256}]},
   collision:name==='terrain'?{uri:'source-grid://'+chunkId,supportRequired:true,sha256:pins.heights.sha256,byteLength:pins.heights.bytes}:{uri:'unresolved://art-only',supportRequired:false}};
 });
 const registry:CompiledRegistry={schemaVersion:1,domainId:domainId,chunks:[{
  chunkId:chunkId,domainId:domainId,bounds:{min:[E,N,0],max:[E+512,N+512,512]},assets,
  instances:assets.map(a=>({instanceId:a.assetId,assetId:a.assetId,domainId:domainId,chunkId:chunkId,transform:{position:[E,N,0],rotation:[0,0,0,1],scale:[1,1,1]}})),
 }]};
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>([pins.terrain,pins.art].map(p=>[p.uri,[{...p,kind:'V'}]]));
 return {registry,visualDependencies,sourceGridSurfaces:new Map([[chunkId,surface]])};
}
