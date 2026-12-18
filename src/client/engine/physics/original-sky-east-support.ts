/** Exact movement sampler for the paired sky bridge and first apron. It is
 * intentionally not the general sky authority; callers retain their current
 * membership, range, replay, and world-domain guards. */
import {SupportIndex} from './support';
import {parseCollisionSidecar,toSupportColliders} from './collision-sidecar';
import {originalSkyEastLinkPieces} from '../../../shared/original-sky-east-link-pins';
import {originalSkyAnnexLinkPieces} from '../../../shared/original-sky-annex-link-pins';

type Foot={east:number;north:number;height:number};
const cloud='sky',radius=.27,endpoint=.035,step=.43;
const finite=(p:Foot)=>[p.east,p.north,p.height].every(Number.isFinite);
export async function loadOriginalSkyEastSupport(read:(uri:string)=>Promise<ArrayBuffer>,blocksOriginalBody?:(p:Foot)=>boolean,includeAnnex=false){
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
 function sampled(east:number,north:number,height:number,tolerance:number){
  const q={east,north,domainId:cloud};
  const eastLink=east>=43&&east<=101&&Math.abs(north+5)+radius<=1.6;
  const annex=includeAnnex&&east>=95.08&&east<=192&&north>=-6.6&&north<=64;
  if(!eastLink&&!annex)return;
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
