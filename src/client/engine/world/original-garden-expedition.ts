import {bindOriginalGardenTreeLod} from './original-garden-tree-lod';
import type {GraphNode,Vec3} from 'playcanvas';
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';
import {supportOnChunk} from '../../../../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';
import {readVerifiedExpeditionAsset,createOriginalGa21Ground,type OriginalExpeditionFetch} from './original-ga21-ground';
import {createOriginalGardenBodyQuery,type OriginalGardenBodies} from '../../../shared/world-v4/space/original-garden-body-query';
import sites from '../../../shared/world-v4/space/original-garden-expedition-pins.json';
export type OriginalGardenDomain=keyof typeof sites;
export const originalGardenDomains=Object.freeze(Object.keys(sites) as OriginalGardenDomain[]);
/** Prepare pinned original V/S only. Existing expedition authority decides entry. */
export async function loadOriginalGardenExpedition(domainId:OriginalGardenDomain,options:OriginalExpeditionFetch={}){
 if(!Object.hasOwn(sites,domainId))throw Error('unknown original garden');
 const {origin,pins}=sites[domainId],{east:E,north:N}=origin,chunkId='original-expedition-'+domainId.slice(6),instanceId=chunkId+'.asset';
 const [groundBytes,bodyBytes]=await Promise.all([readVerifiedExpeditionAsset(pins.ground,options),readVerifiedExpeditionAsset(pins.bodies,options)]);
 const meta=JSON.parse(new TextDecoder().decode(bodyBytes)) as OriginalGardenBodies&{schema:number;domainId:string;source:string;origin:{east:number;north:number}};
 if(meta.schema!==1||meta.domainId!==domainId||meta.source!=='ga21-terrain-v1'||meta.origin.east!==E||meta.origin.north!==N||!meta.grove.length||!meta.wetland.length||
    (domainId==='alien-garden-dome'?!meta.props?.length:!meta.floating||!meta.returnGate))throw Error('incomplete original Garden body pin');
 const tiles=createOriginalGa21Ground(groundBytes,'floating-garden',meta.source,true);
 const ground=(e:number,n:number)=>{const c=tiles(e,n)[0];return c?supportOnChunk(c,e,n):undefined;};
 const query=createOriginalGardenBodyQuery(meta,(e,n)=>ground(e,n)?.height);
 function sample(e:number,n:number,maxH=Infinity){
  e-=E;n-=N;const floating=query.aboveGround(e,n);
  if(floating!==undefined&&floating<=maxH+1e-6)return {heightH:floating,normal:[0,0,1] as const};
  const g=ground(e,n);return g&&g.height<=maxH+1e-6?{heightH:g.height,normal:[g.normalEast,g.normalNorth,g.normalUp] as const}:null;
 }
 const surface:SupportSurfaceProvider={id:chunkId+'.support',chunkId,instanceId,domainId,sourceResource:pins.ground,centreFootOnly:true,
  bounds:{west:E,east:E+512,south:N,north:N+512,bottomH:0,topH:512},sample,sampleAtOrBelow:sample,
  walkSupport(q){const e=q.east-E,n=q.north-N,h=query.footSurface(e,n,q.standH);
   return h!==undefined&&h-q.standH<=Math.min(.22,q.maxStep)+1e-8&&q.standH-h<=Math.min(.35,q.maxStep)+1e-8&&
    !query.blocked(e,n,h,Math.max(.28,q.radius),1.7)?h:null;},
  blocksBody:q=>query.blocked(q.east-E,q.north-N,q.standH,Math.max(.28,q.radius),q.bodyHeight),
 };
 const asset=pins.visual;
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId,domainId,bounds:{min:[E,N,0],max:[E+512,N+512,512]},assets:[{
  assetId:instanceId,kind:'fixed-static',revision:asset.sha256,visual:{materialFamily:'original-ga21-'+domainId,lods:[{level:0,uri:asset.uri,sha256:asset.sha256,byteLength:asset.bytes}]},
  collision:{uri:'source-grid://'+chunkId,supportRequired:true,sha256:pins.ground.sha256,byteLength:pins.ground.bytes},
 }],instances:[{instanceId,assetId:instanceId,domainId,chunkId,transform:{position:[E,N,0],rotation:[0,0,0,1],scale:[1,1,1]}}]}]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>([[asset.uri,[{...asset,kind:'V'}]]]),sourceGridSurfaces:new Map([[chunkId,surface]]),
  bindTreeLod:(roots:readonly GraphNode[],camera:Readonly<Vec3>)=>bindOriginalGardenTreeLod(domainId,roots,camera)};
}
