/** First authored connector toward the eastern island. The selection carries
 * only its reviewed bridge and receiving ground. It grants no sky entry,
 * landing, aircraft authorization or later island admission. */
import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportHit,SupportIndex} from '../physics/support';

import {originalSkyEastLinkPieces} from '../../../shared/original-sky-east-link-pins';
import {originalSkyAnnexLinkPieces} from '../../../shared/original-sky-annex-link-pins';
export {originalSkyEastLinkPieces};

type Art= (typeof originalSkyEastLinkPieces|typeof originalSkyAnnexLinkPieces)[number];
function skyLinkSelection(pieces:readonly Art[]){
 const visualDependencies=new Map<string,VerifiedVisualPin[]>();
 const slots=new Map<string,CompiledRegistry['chunks'][number]>();
 for(const p of pieces){
  visualDependencies.set(p.visual.uri,[p.visual]);
  let chunk=slots.get(p.chunkId);
  if(!chunk){chunk={chunkId:p.chunkId,domainId:'sky',bounds:{min:[...p.bounds.min],max:[...p.bounds.max]},assets:[],instances:[]};slots.set(p.chunkId,chunk);}
  else for(const a of [0,1,2] as const){
   chunk.bounds.min[a]=Math.min(chunk.bounds.min[a],p.bounds.min[a]);chunk.bounds.max[a]=Math.max(chunk.bounds.max[a],p.bounds.max[a]);
  }
  chunk.assets!.push({assetId:p.id,kind:'fixed-static',revision:p.visual.sha256,visual:{materialFamily:'sky',
   lods:[{level:0,uri:p.visual.uri,sha256:p.visual.sha256,byteLength:p.visual.bytes}]},
   collision:{uri:p.support.uri,sha256:p.support.sha256,byteLength:p.support.bytes,supportRequired:true}});
  chunk.instances.push({instanceId:p.instanceId,assetId:p.id,domainId:'sky',chunkId:p.chunkId,
   transform:{position:[...p.position],rotation:[0,0,0,1],scale:'scale' in p?[...p.scale]:[1,1,1]}});
 }
 return {registry:{schemaVersion:1,domainId:'sky',chunks:[...slots.values()]} satisfies CompiledRegistry,visualDependencies};
}
export const originalSkyEastLinkSelection=()=>skyLinkSelection(originalSkyEastLinkPieces);
export const originalSkyAnnexLinkSelection=()=>skyLinkSelection(originalSkyAnnexLinkPieces);

/** Register core, old links and the optional annex as one transaction. The
 * short bridge and the two long bridges reuse the same original GLB and
 * geometric S; when ON, use the annex's single canonical LOD/S definition
 * for all three instances instead of separately indexing conflicting IDs. */
export function composeOriginalSkyIntake(
 core:Awaited<ReturnType<typeof import('./original-sky-core-intake').loadOriginalSkyCore>>,
 neighborhood?:ReturnType<typeof import('./original-sky-academy-intake').originalSkyAnnexNeighbourhoodSelection>,
){
 const east=originalSkyEastLinkSelection(),annex=originalSkyAnnexLinkSelection();
 if(neighborhood){
  const piece=originalSkyAnnexLinkPieces[1],canonical=neighborhood.registry.sharedAssets?.[piece.id];
  const v=canonical?.visual.lods.find(l=>l.level===0);
  if(!canonical||!canonical.collision.supportRequired||v?.uri!==piece.visual.uri||
   v.sha256!==piece.visual.sha256||v.byteLength!==piece.visual.bytes)throw Error('canonical annex bridge pin mismatch');
  const owner=annex.registry.chunks.find(c=>c.chunkId===piece.chunkId)!;
  owner.assets=owner.assets!.map(a=>a.assetId===piece.id?canonical:a);
 }
 const selections=[core,east,annex,...(neighborhood?[neighborhood]:[])];
 return {...core,registry:{...core.registry,sharedAssets:neighborhood?.registry.sharedAssets,
  chunks:selections.flatMap(s=>s.registry.chunks)},
  visualDependencies:new Map(selections.flatMap(s=>[...s.visualDependencies]))};
}


/** Grounded motion asks for the authored next tread, while body checks use
 * a much smaller tolerance. Both require the same mounted, exact owner. */
export function createOriginalSkyEastRimSupport(support:SupportIndex,mounted:(chunkId:string)=>boolean){
 const [bridge,apron]=originalSkyEastLinkPieces;
 return (q:{east:number;north:number;standH:number;radius:number;maxStep:number})=>{
  if(q.east<43||q.east>95.08||Math.abs(q.north+5)>1.6||!mounted(bridge.chunkId)||!mounted(apron.chunkId))return;
  const hit=support.query({domainId:'sky',east:q.east,north:q.north,heightH:q.standH+q.maxStep,maxDrop:q.maxStep*2});
  if(hit&&originalSkyEastLinkOwnsRimFoot({...q,standH:hit.topH,hit,bridgeMounted:true,apronMounted:true}))return hit.topH;
 };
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
