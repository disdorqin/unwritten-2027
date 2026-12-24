/** Native candidate selection for the reviewed D07 lower-ring joint.
 * Intentionally not selected by the ordinary production Weiyang loader:
 * only a future exact host admission + V/S mount may invoke this variant.
 */
import type {loadOriginalWeiyangRooms} from './original-weiyang-rooms';
import {originalWeiyangRingChunk} from './original-weiyang-ring';
import type {CompiledAsset} from './domain-loader';
import {enToRender,quatToRender} from '../../../shared/world-v4/coordinates';
import {d07JointPins,d07JointPlacements,type D07Part,type D07LeafPair} from '../../../shared/world-v4/space/d07-joint-geometry';
import {d07ApproachFloor,d07ApproachBodyBlocked} from '../../../shared/world-v4/space/d07-approach-support';
import {readD07JointPacket} from '../../../shared/world-v4/space/d07-joint-wire';
import {d07NativeLowerPin,d07OriginalLowerSha,isVerifiedD07Candidate,type D07VerifiedCandidate} from '../../../shared/world-v4/space/d07-verified-candidate';
export {d07NativeLowerPin,readVerifiedD07Candidate} from '../../../shared/world-v4/space/d07-verified-candidate';
const leafNames={frame:'df2-joint-frame',left:'df2-joint-left',right:'df2-joint-right',mount:'d07-joint-hinge-mount'} as const;
const sealed=Object.freeze({left:0,right:0});
type Selection=Awaited<ReturnType<typeof loadOriginalWeiyangRooms>>;
const q=(yaw:number):[number,number,number,number]=>[0,0,Math.sin(yaw/2),Math.cos(yaw/2)];
/** Construct a separate, verified candidate lower selection; never mutate the
 * original ring, other deck chunks, global assets or admission registry. */
export function d07NativeApproachCandidate(base:Selection,v:D07VerifiedCandidate,readPair:()=>D07LeafPair|undefined):Selection{
 if(!isVerifiedD07Candidate(v))throw Error('D07 unverified selection');
 const registry=structuredClone(base.registry),visualDependencies=new Map(base.visualDependencies),sourceGridSurfaces=new Map(base.sourceGridSurfaces);
 const id=originalWeiyangRingChunk('lower'),chunk=registry.chunks.find(c=>c.chunkId===id),old=sourceGridSurfaces.get(id);
 const ring=chunk?.assets?.find(a=>a.assetId===id+'.asset');
 if(!chunk||!chunk.assets||!old||!ring||ring.visual.lods[0]?.sha256!==d07OriginalLowerSha||ring.visual.lods.length!==1)throw Error('D07 exact lower ring owner mismatch');
 visualDependencies.delete(ring.visual.lods[0]!.uri);visualDependencies.set(d07NativeLowerPin.uri,[d07NativeLowerPin]);
 ring.revision=d07NativeLowerPin.sha256;ring.visual.lods=[{level:0,uri:d07NativeLowerPin.uri,byteLength:d07NativeLowerPin.bytes,sha256:d07NativeLowerPin.sha256}];
 const poses=d07JointPlacements(sealed);
 const mount=(asset:CompiledAsset,name:string,position:readonly [number,number,number],yaw:number)=>{
  if(chunk.assets!.some(a=>a.assetId===asset.assetId)||chunk.instances.some(a=>a.instanceId===name))throw Error('D07 duplicate instance or asset');
  for(const lod of asset.visual.lods)visualDependencies.set(lod.uri,[{uri:lod.uri,bytes:lod.byteLength!,sha256:lod.sha256!}]);
  chunk.assets!.push(asset);chunk.instances.push({assetId:asset.assetId,instanceId:name,domainId:chunk.domainId,chunkId:id,transform:{position:[...position],rotation:q(yaw),scale:[1,1,1]}});
 };
 for(const k of Object.keys(poses) as D07Part[]){
  const p=d07JointPins[k],a=poses[k];
  mount({assetId:p.assetId,kind:k==='left'||k==='right'?'dynamic-interactive':'fixed-static',revision:p.sha256,visual:{materialFamily:'original-weiyang-joint',lods:[{level:0,uri:p.uri,byteLength:p.bytes,sha256:p.sha256}]},collision:{uri:'unresolved://d07-canonical-source-grid',supportRequired:false}},leafNames[k],a.position,a.yaw);
 }
 for(const s of v.service){
  const lower=s.assetId.endsWith('r4-lower-approach');
  mount({assetId:s.assetId,kind:'fixed-static',revision:s.visual[0]!.sha256,visual:{materialFamily:'original-weiyang-service',lods:s.visual.map(x=>({...x}))},collision:{uri:'unresolved://d07-canonical-source-grid',supportRequired:false}},lower?'r4-lower-approach':'r4-west-vestibule--6',[256,lower?317:320,-6],Math.PI*1.5);
  for(const lod of s.visual)visualDependencies.set(lod.uri,[...visualDependencies.get(lod.uri)!,...s.textures]);
 }
 chunk.bounds.max[1]=320;
 const pair=()=>{const p=readPair()??sealed;try{d07JointPlacements(p);return p;}catch{return sealed;}};
 sourceGridSurfaces.set(id,{...old,sourceResource:d07NativeLowerPin,bounds:{...old.bounds,north:320,bottomH:Math.min(old.bounds.bottomH,-6.015)},
  sample:(e,n)=>{const h=d07ApproachFloor(e,n,-6,.04,.28);return h===undefined?old.sample(e,n):h===null?null:{heightH:h,normal:[0,0,1]};},
  walkSupport:x=>{const h=d07ApproachFloor(x.east,x.north,x.standH,x.maxStep,Math.max(.28,x.radius));return h===undefined?old.walkSupport?.(x):h;},
  blocksBody:x=>Math.abs(x.standH+6)<.04&&x.north>=293.5&&x.north<=320&&Math.abs(x.east-256)<=4.3?
   d07ApproachBodyBlocked(v.support,v.parts,pair(),{east:x.east,north:x.north,height:x.standH,radius:Math.max(.28,x.radius),bodyHeight:Math.max(1.8,x.bodyHeight)}):
   !!old.blocksBody?.(x),
 });
 return {...base,registry,visualDependencies,sourceGridSurfaces};
}
type TransformRoot={setLocalPosition(x:number,y:number,z:number):unknown;setLocalRotation(x:number,y:number,z:number,w:number):unknown};
/** A committed visual/S pair for an already mounted candidate. Server owns
 * all revisions and pressure. Missing roots, stale packets and invalid steps
 * update neither committed pair nor collision query. */
export function createD07CandidatePresentation(find:(name:string)=>TransformRoot|undefined,domainRevision:number){
 let pair:D07LeafPair=sealed,revision=-1,lastRoots:readonly [TransformRoot,TransformRoot]|undefined;
 const apply=(p:D07LeafPair,roots:readonly [TransformRoot,TransformRoot])=>{
  const poses=d07JointPlacements(p);
  for(const [k,root] of [['left',roots[0]],['right',roots[1]]] as const){const t=poses[k];root.setLocalPosition(...enToRender([...t.position]));root.setLocalRotation(...quatToRender(q(t.yaw)));}
 };
 const projection={pair:()=>lastRoots&&find(leafNames.left)===lastRoots[0]&&find(leafNames.right)===lastRoots[1]?pair:sealed,revision:()=>revision,applyWire(raw:unknown){const p=readD07JointPacket(raw);return !!p&&projection.apply(p);},apply(packet:{domain:string;domainRevision:number;revision:number;left:number;right:number}){
  if(packet.domain!=='weiyang-hub'||packet.domainRevision!==domainRevision||!Number.isSafeInteger(packet.revision)||packet.revision<0||packet.revision<revision)return false;
  const l=find(leafNames.left),r=find(leafNames.right);if(!l||!r)return false;
  const sameRoots=lastRoots?.[0]===l&&lastRoots?.[1]===r;
  if(packet.revision===revision&&(pair.left!==packet.left||pair.right!==packet.right))return false;
  if(packet.revision===revision&&sameRoots)return true;
  const next={left:packet.left,right:packet.right};
  try{d07JointPlacements(next);apply(next,[l,r]);}catch{try{apply(sameRoots?pair:sealed,[l,r]);}catch{}return false;}
  lastRoots=[l,r];pair=Object.freeze(next);revision=packet.revision;return true;
 }};
 return projection;
}