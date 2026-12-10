/** Exact original B/C return shaft presentation. The sole Host chooses
 * source replacement owners; this module never grants transport or entry. */
import type {UndergroundTripPresentation,ReturnCabinPresentation} from '../../../shared/underground-trip-presentation';
import {EYE_HEIGHT} from '../player/walk-sim';
import {Entity,type Application} from 'playcanvas';
import {ContainerRegistry,type LoadKey,type LoadedContainer} from '../assets/registry';
import {originalReturnRoomPin,verifyOriginalReturnRoom,leaseOriginalReturnRoom} from '../physics/original-return-room';
import type {SupportIndex} from '../physics/support';
import {verifyOriginalReturnUpper,leaseOriginalReturnUpper} from '../physics/original-return-upper';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {ReturnDomain,ReturnRide} from '../../../presence/underground-return-transport';
const root='/models/world-v4/legacy/original-return-r1/';
export const originalReturnShaftManifestPin=Object.freeze({uri:root+'manifest.json',sha256:'ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9'});
type Point={east:number;north:number;height:number};
type Manifest={schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';policySha256:string;assets:(VerifiedVisualPin&{id:string})[];geometry:{axis:Point;bottom:Point;span:number;yaw:number;upper:Point;lower:Point};sourceClock:{uri:string;sha256:string;bytes:number;count:number};replacementOwners:string[];additiveOwners:string[]};
export async function verifyOriginalReturnShaftManifest(bytes:ArrayBuffer):Promise<Manifest>{
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==originalReturnShaftManifestPin.sha256)throw Error('original shaft manifest mismatch');
 const m=JSON.parse(new TextDecoder().decode(bytes)) as Manifest;
 if(m.schemaVersion!==1||!m.candidateOnly||m.mountAllowed!==false||m.entryAllowed!==false||m.authority!=='none'||m.policySha256!==originalReturnRoomPin.sha256||m.assets.length!==4||m.replacementOwners.join(',')!=='surface-cut,mine-cut'||m.additiveOwners.join(',')!=='receiving-room,shaft-headframe')throw Error('invalid original shaft selection');
 return m;
}
export function originalReturnShaftPose(span:number,bottomH:number,direction:'up'|'down',progress:number){
 if(!Number.isFinite(span)||span<=0||!Number.isFinite(bottomH)||!Number.isFinite(progress)||progress<0||progress>1||!['up','down'].includes(direction))throw Error('invalid shaft clock');
 const t=Math.max(0,Math.min(1,(progress*25000-650)/23700)),ease=t*t*(3-2*t),y=span*(direction==='up'?ease:1-ease);
 return {y,height:bottomH+y,hatch:y<span-2.6,guard:y<span-.025,gates:progress*25000>650&&progress*25000<24350,arrived:progress===1};
}
/** Exact original rider-eye choreography. Both the private trip and matching
 * public cage clock must be fresh; empty calls and observers have no eye path.
 * The result is display-only: no walking pose, streaming foot, or transfer. */
export function originalReturnPassengerCameraFoot(g:Manifest['geometry'],t:UndergroundTripPresentation|undefined,c:ReturnCabinPresentation|undefined){
 const r=c?.ride;
 if(!t||!c||!r||t.kind!=='return-shaft'||t.tripId!==r.id||t.sourceRevision!==c.domainRevision||t.sourceDomain!==c.domainId||
   t.sourceDomain!==r.fromDomain||t.targetDomain!==r.toDomain||c.dock!==r.fromDomain||!Number.isFinite(c.elapsedMs)||c.elapsedMs<0||c.elapsedMs>25000)return;
 const up=r.toDomain==='west',a=up?g.lower:g.upper,b=up?g.upper:g.lower,
  entry=Math.min(1,c.elapsedMs/650),exit=Math.max(0,(c.elapsedMs-24350)/650),
  deck=originalReturnShaftPose(g.span,g.bottom.height,up?'up':'down',c.elapsedMs/25000);
 return {east:g.axis.east+(a.east-g.axis.east)*(1-entry)+(b.east-g.axis.east)*exit,
  north:g.axis.north+(a.north-g.axis.north)*(1-entry)+(b.north-g.axis.north)*exit,
  height:deck.height+(1.65-EYE_HEIGHT)+(a.height-(up?g.bottom.height:g.axis.height))*(1-entry)+(b.height-(up?g.axis.height:g.bottom.height))*exit};
}
/** Bind only the exact moving nodes. No independently advancing clock. */
export function bindOriginalReturnShaftVisual(entity:Entity,geometry:Manifest['geometry']){
 const need=(name:string)=>{const e=entity.findByName(name) as Entity|null;if(!e)throw Error('original shaft node missing '+name);return e};
 const cage=need('return-rigid-cage'),hatch=need('return-surface-safety-cover'),guard=need('return-surface-boarding-guard'),gates=[need('return-moving-gate-0'),need('return-moving-gate-1')];
 const apply=(direction:'up'|'down',progress:number)=>{
  const p=originalReturnShaftPose(geometry.span,geometry.bottom.height,direction,progress);
  cage.setLocalPosition(0,p.y,0);hatch.enabled=p.hatch;guard.enabled=p.guard;for(const g of gates)g.enabled=p.gates;
  return p;
 };
 return {apply,cage,hatch,guard,gates,updateAccepted(dock:ReturnDomain,ride:ReturnRide|undefined,now:number){
  if(dock!=='west'&&dock!=='underground/mine'||!Number.isFinite(now))throw Error('invalid accepted shaft snapshot');
  if(!ride)return apply(dock==='west'?'down':'up',0);
  if(ride.fromDomain!==dock||ride.toDomain===(dock)||!['west','underground/mine'].includes(ride.toDomain)||ride.travelMs!==25000||!Number.isFinite(ride.departedAt))throw Error('invalid accepted ride');
  return apply(ride.toDomain==='west'?'up':'down',Math.max(0,Math.min(1,(now-ride.departedAt)/25000)));
 }};
}
/** Isolated review preparation only. Caller supplies empty detached parent
 * rather than stacking the old cut surface owners. Existing shared registry
 * is the sole decoder; returned release removes only its own V/S leases. */
export async function prepareOriginalReturnShaftReview(o:{app:Application;containers:ContainerRegistry;support:SupportIndex;policyBytes:ArrayBuffer;upperBytes:ArrayBuffer;manifestBytes:ArrayBuffer;signal:AbortSignal;chunkId:string}){
 const m=await verifyOriginalReturnShaftManifest(o.manifestBytes),policy=await verifyOriginalReturnRoom(o.policyBytes),upper=await verifyOriginalReturnUpper(o.upperBytes);
 o.signal.throwIfAborted();
 const parent=new Entity('original-return-shaft-review');parent.enabled=false;
 const entries:{key:LoadKey;entry:LoadedContainer;entity?:Entity;acquired:boolean}[]=[];
 const supportReleases:(()=>void)[]=[];let released=false;
 const release=()=>{if(released)return;released=true;o.signal.removeEventListener('abort',release);for(const r of supportReleases.reverse())r();for(const e of entries.reverse()){if(e.entity)o.containers.disposeInstance(e.entry,e.entity);if(e.acquired)o.containers.release(e.key);o.containers.unload(e.key)}parent.destroy()};
 try{
  for(const p of m.assets){
   o.signal.throwIfAborted();
   const key:LoadKey={assetId:'review:original-return:'+p.id,revision:p.sha256,uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]};
   const entry=await o.containers.load(key,{signal:o.signal,generation:o.containers.currentGeneration}),e={key,entry,acquired:false,entity:undefined as Entity|undefined};entries.push(e);
   o.signal.throwIfAborted();if(!o.containers.acquire(key))throw Error('shaft visual lease unavailable '+p.id);e.acquired=true;
   e.entity=entry.instantiate('original-return-'+p.id);parent.addChild(e.entity);
  }
  const shaft=entries.find(e=>e.key.assetId==='review:original-return:shaft-headframe')!.entity!;
  const visual=bindOriginalReturnShaftVisual(shaft,m.geometry);visual.updateAccepted('underground/mine',undefined,0);
  o.signal.throwIfAborted();
  // Stage V detached and S absent. Isolated review activation publishes the
  // two together. The production Host must separately select source owners.
  const mountIsolatedReview=()=>{
   if(released||supportReleases.length||parent.parent)throw Error('shaft review not stageable');
   o.signal.throwIfAborted();
   try{supportReleases.push(leaseOriginalReturnRoom(o.support,policy,o.chunkId));supportReleases.push(leaseOriginalReturnUpper(o.support,upper,o.chunkId));o.app.root.addChild(parent);parent.enabled=true}
   catch(error){release();throw error}
  };
  o.signal.addEventListener('abort',release,{once:true});
  return {parent,visual,manifest:m,policy,upper,mountIsolatedReview,release,authority:'none' as const};
 }catch(e){release();throw e}
}
