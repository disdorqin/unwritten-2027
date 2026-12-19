/** Exact movement sampler for the paired sky bridge and first apron. It is
 * intentionally not the general sky authority; callers retain their current
 * membership, range, replay, and world-domain guards. */
import {SupportIndex} from './support';
import {parseCollisionSidecar,toSupportColliders,type CollisionSidecar} from './collision-sidecar';
import type {CompiledRegistry} from '../world/domain-loader';
import {originalSkyEastLinkPieces} from '../../../shared/original-sky-east-link-pins';
import {originalSkyAnnexLinkPieces} from '../../../shared/original-sky-annex-link-pins';

type Foot={east:number;north:number;height:number};
const cloud='sky',radius=.27,endpoint=.035,step=.43;
const finite=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
type Neighborhood={registry:CompiledRegistry;read:(uri:string)=>Promise<ArrayBuffer>};
export async function loadOriginalSkyEastSupport(read:(uri:string)=>Promise<ArrayBuffer>,blocksOriginalBody?:(p:Foot)=>boolean,includeAnnex=false,neighborhood?:Neighborhood){
 const support=new SupportIndex();
 const pieces=includeAnnex?[...originalSkyEastLinkPieces,...originalSkyAnnexLinkPieces]:originalSkyEastLinkPieces;
 for(const p of pieces){
  const bytes=await read(p.support.uri);
  if(bytes.byteLength!==p.support.bytes)throw Error('sky east S size: '+p.id);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==p.support.sha256)throw Error('sky east S hash: '+p.id);
  const c=parseCollisionSidecar(JSON.parse(new TextDecoder().decode(bytes)),p.id);
  const {floors,blockers,surfaces}=toSupportColliders(c,p.instanceId,
   {position:[...p.position],rotation:[0,0,0,1],scale:'scale' in p?[...p.scale]:[1,1,1]},{domainId:cloud});
  for(const s of surfaces)support.registerSurface({...s,chunkId:p.chunkId,instanceId:p.instanceId});
  for(const b of [...floors,...blockers])support.insert({...b,chunkId:p.chunkId});
 }
 if(neighborhood){
  if(!includeAnnex||neighborhood.registry.domainId!==cloud)throw Error('Detached sky neighborhood authority');
  const decoded=new Map<string,{digest:string;data:CollisionSidecar}>();
  const functionalIslandChunks=neighborhood.registry.chunks.filter(chunk=>chunk.chunkId.startsWith('sky-v4-'));
  if(functionalIslandChunks.length!==10||functionalIslandChunks.reduce((n,c)=>n+c.instances.length,0)!==159)
   throw Error('Incomplete functional-island geometry selection');
  for(const chunk of neighborhood.registry.chunks){
   if(chunk.domainId!==cloud)throw Error('Wrong mounted neighborhood domain');
   const assets=new Map((chunk.assets??[]).map(a=>[a.assetId,a]));
   for(const i of chunk.instances){
    const row=assets.get(i.assetId)??neighborhood.registry.sharedAssets?.[i.assetId];
    const pin=row?.collision;
    if(!pin?.sha256||!pin.byteLength||i.domainId!==cloud||i.chunkId!==chunk.chunkId)throw Error('Unpinned sky neighborhood support');
    let data=decoded.get(i.assetId);
    if(data&&data.digest!==pin.sha256)throw Error('Conflicting sky neighborhood sidecar identities');
    if(!data){
     const bytes=await neighborhood.read(pin.uri);
     const hashed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
     if(bytes.byteLength!==pin.byteLength||hashed!==pin.sha256)throw Error('Sky neighborhood support pin mismatch '+i.assetId);
     data={digest:hashed,data:parseCollisionSidecar(JSON.parse(new TextDecoder().decode(bytes)),i.assetId)};
     decoded.set(i.assetId,data);
    }
    const {floors,blockers,surfaces,truncated}=toSupportColliders(data.data,i.instanceId,i.transform,{domainId:cloud});
    if(truncated)throw Error('Truncated sky neighborhood support '+i.instanceId);
    for(const s of surfaces)support.registerSurface({...s,chunkId:chunk.chunkId,instanceId:i.instanceId});
    for(const b of [...floors,...blockers])support.insert({...b,chunkId:chunk.chunkId});
   }
  }
 }
 function sampled(east:number,north:number,height:number,tolerance:number){
  const q={east,north,domainId:cloud};
  const eastLink=east>=43&&east<=101&&Math.abs(north+5)+radius<=1.6;
  const annex=includeAnnex&&east>=95.08&&east<=192&&north>=-6.6&&north<=64;
  const authoredNeighborhood=!!neighborhood&&east>=128&&east<=256&&north>=0&&north<=128;
  const ecologyIsland=!!neighborhood&&east>=128-radius&&east<=256+radius&&north>=127.5-radius&&north<=320+radius;
  const craftIsland=!!neighborhood&&east>=255.5-radius&&east<=448+radius&&north>=-radius&&north<=128+radius;
  if(!eastLink&&!annex&&!authoredNeighborhood&&!ecologyIsland&&!craftIsland)return;
  const hit=support.query({...q,heightH:height+tolerance,maxDrop:tolerance*2});
  if(!hit||blocksOriginalBody?.({east,north,height:hit.topH})||support.bodyBlocked({...q,standH:hit.topH,supportHeight:hit.topH,radius}))return;
  return hit.topH;
 }
 function canStep(from:Foot,to:Foot,validCorePoint:(p:Foot)=>boolean){
  if(!finite(from)||!finite(to))return false;
  const de=to.east-from.east,dn=to.north-from.north,dh=to.height-from.height;
  if(Math.hypot(de,dn,dh)>3||Math.abs(dh)>step||Math.max(from.east,to.east)<43)return false;
  const at=(p:Foot,tolerance:number)=>
   sampled(p.east,p.north,p.height,tolerance)??(
    p.east>=42.4&&p.east<43&&Math.abs(p.north+5)+radius<=1.6&&Math.abs(p.height-750)<=tolerance&&
    validCorePoint({...p,height:750})?750:undefined);
  if(at(from,endpoint)===undefined||at(to,endpoint)===undefined)return false;
  const samples=Math.max(1,Math.ceil(Math.hypot(de,dn)/.06));
  for(let i=1;i<samples;i++){
   const t=i/samples,p={east:from.east+t*de,north:from.north+t*dn,height:from.height+t*dh};
   if(at(p,step)===undefined)return false;
  }
  return true;
 }
 return {canStep,sampled};
}
