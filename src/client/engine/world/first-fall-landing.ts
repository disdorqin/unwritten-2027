/** The original first-fall receipt is at water H=-90, not walkable S.
 * Only this exact original pool may prepare its real bed before transfer.
 * Does not register geometry, mint entry, or change the server landing. */
import type {CompiledRegistry,PreparedWorkset} from './domain-loader';
import type {SupportIndex} from '../physics/support';
export const firstFallPool=Object.freeze({domainId:'underground/mine',east:-119,north:189,height:-90});
export const firstFallBed=Object.freeze({...firstFallPool,height:-91.19999694824217});
const poolV=Object.freeze({uri:'/models/world-v4/legacy/original-first-shaft-r1/pool-rail-wreck.glb',sha256:'dce60b78d362ed53df2134c5a2f3522e8c405b3f4cd30bcfa501f4a143961464',bytes:36692});
type Point={east:number;north:number;height:number};
export function isFirstFallWater(domain:string,p:Point){
 return domain===firstFallPool.domainId&&[p.east,p.north,p.height].every(Number.isFinite)&&Math.hypot(p.east-firstFallPool.east,p.north-firstFallPool.north,p.height-firstFallPool.height)<=.001;
}
/** Only the initial admitted registry, never an independently mounted review.
 * Original GLB is already in world ENH; do not accept a translated copy. */
export function firstFallPoolOwner(registry:CompiledRegistry):string|undefined{
 const rows:string[]=[];
 for(const c of registry.chunks){
  if(c.domainId!==firstFallPool.domainId||c.bounds.min[0]>-119||c.bounds.max[0]<-119||c.bounds.min[1]>189||c.bounds.max[1]<189||c.bounds.min[2]>firstFallBed.height||c.bounds.max[2]<firstFallPool.height)continue;
  for(const i of c.instances){
   const a=registry.sharedAssets?.[i.assetId]??c.assets?.find(a=>a.assetId===i.assetId);
   if(!a?.visual.lods.some(v=>v.level===0&&v.uri===poolV.uri&&v.sha256===poolV.sha256&&v.byteLength===poolV.bytes))continue;
   const t=i.transform;if(t.position.some(v=>v!==0)||t.scale.some(v=>v!==1)||t.rotation.slice(0,3).some(v=>v!==0)||Math.abs(t.rotation[3])!==1)continue;
   rows.push(c.chunkId);
  }
 }
 return rows.length===1?rows[0]:undefined;
}
/** C owns the reviewed original-first-bed provider and its V/S lease.
 * No generic lower floor, arbitrary water or unrelated source can substitute. */
export function certifyFirstFallBed(owner:string|undefined,support:SupportIndex,ready:(foot:typeof firstFallBed)=>boolean,lease?:Pick<PreparedWorkset,'ready'|'query'|'chunkIds'>){
 if(!owner||!ready(firstFallBed)||lease&&(!lease.ready()||!lease.chunkIds.includes(owner)||!lease.query(firstFallBed)))return false;
 for(const [dx,dn] of [[0,0],[.27,0],[-.27,0],[0,.27],[0,-.27]]){
  const hit=support.query({domainId:firstFallBed.domainId,east:firstFallBed.east+dx,north:firstFallBed.north+dn,heightH:firstFallPool.height+.05,maxDrop:1.4});
  if(!hit||hit.chunkId!==owner||hit.surfaceId!=='original-first-bed:'+owner||Math.abs(hit.topH-firstFallBed.height)>.001)return false;
 }
 for(let h=firstFallBed.height;h<=firstFallPool.height+.001;h+=.1)
  if(support.bodyBlocked({domainId:firstFallBed.domainId,east:firstFallBed.east,north:firstFallBed.north,standH:h,supportHeight:firstFallBed.height,radius:.27}))return false;
 return !support.bodyBlocked({domainId:firstFallBed.domainId,east:firstFallBed.east,north:firstFallBed.north,standH:firstFallPool.height,supportHeight:firstFallBed.height,radius:.27});
}
export const isFirstFallBed=(domain:string,p:Point)=>domain===firstFallBed.domainId&&Math.hypot(p.east-firstFallBed.east,p.north-firstFallBed.north,p.height-firstFallBed.height)<=.012;
/** Frame the verified gallery on a fresh protected descent only. The route is
 * obtained from the pinned lower-mine selection; no change to landing S or receipt. */
export function firstFallGalleryHeading(waypoints:readonly Point[]):number|undefined{
 const target=waypoints.find(p=>Math.hypot(p.east-firstFallBed.east,p.north-firstFallBed.north)>=2);
 if(!target||![target.east,target.north,target.height].every(Number.isFinite))return undefined;
 const yaw=Math.atan2(target.east-firstFallBed.east,target.north-firstFallBed.north);
 return (yaw+2*Math.PI)%(2*Math.PI);
}
export const idleFirstFallInput=Object.freeze({forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
