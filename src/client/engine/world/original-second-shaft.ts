import type {CompiledRegistry} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {UndergroundTripPresentation} from '../../../shared/underground-trip-presentation';
import type {ProtectedArrival} from '../network/legacy-transport-bridge';
import {firstMineDownFoot,secondMineRegisteredFeet,secondMineWorldFrame} from '../../../shared/underground-second-mine-presence-domain';
import {originalSecondShaftPins as pins} from '../../../shared/original-second-shaft-pins';
export const secondShaftChunk='original-second-shaft-arrival-r1',secondShaftDomain='underground/mine-2';
type Root={name:string;enabled:boolean};
export function syncSecondShaftRoots(roots:readonly Root[],trip:UndergroundTripPresentation|undefined,arrived:boolean){
 const lift=trip?.kind==='lift'&&trip.travelMs===25000&&Number.isFinite(trip.elapsedMs)&&trip.elapsedMs>=0&&trip.elapsedMs<=trip.travelMs;
 const source=trip?.sourceDomain,target=trip?.targetDomain,down=source==='underground/mine'&&target===secondShaftDomain;
 const up=source===secondShaftDomain&&target==='underground/mine';
 for(const r of roots){
  if(r.name===secondShaftChunk+'.plate')r.enabled=!(lift&&(up||down)&&trip!.elapsedMs<trip!.travelMs);
  if(r.name===secondShaftChunk+'.cage')r.enabled=!!(arrived&&lift&&down&&trip!.elapsedMs>=trip!.travelMs);
 }
}
/** Both art and camera read ONLY the accepted private lift clock.
 * A prepared lower workset is not a ride grant. The camera is display-only;
 * the authoritative walk foot and its S remain at the source until commit. */
type TravelRoot=Root&{setLocalPosition(x:number,y:number,z:number):unknown};
type Foot={east:number;north:number;height:number};
export function nearOriginalSecondShaft(domain:string,foot:Foot){
 const a=domain==='underground/mine'?firstMineDownFoot:domain===secondShaftDomain?secondMineRegisteredFeet.entry:undefined;
 return !!a&&Math.abs(foot.height-a.height)<.25&&Math.hypot(foot.east-a.east,foot.north-a.north)<=8;
}
/** Metadata preflight for a client that started below the first mine.
 * The regular lift offer/action still waits for the current exact V/S lease
 * and original receipt. Neither a near berth nor a receipt is a local landing. */
export function needsOriginalUpperShaftIntake(domain:string,revision:number,foot:Foot,standingReady:boolean,arrival:ProtectedArrival|undefined){
 if(domain!==secondShaftDomain)return false;
 return (arrival?.receipt?.kind==='lift'&&arrival.sourceDomain===domain&&
   arrival.sourceRevision===revision&&arrival.targetDomain==='underground/mine')||
  standingReady&&nearOriginalSecondShaft(domain,foot);
}
export function syncSecondShaftTravel(roots:readonly TravelRoot[],trip:UndergroundTripPresentation|undefined,domain:string,revision:number,foot:Foot,allowed:boolean){
 const upper='underground/mine',lower=secondShaftDomain,down=domain===upper&&trip?.targetDomain===lower,up=domain===lower&&trip?.targetDomain===upper;
 const source=down?firstMineDownFoot:secondMineRegisteredFeet.entry,bottom=secondMineRegisteredFeet.entry,top=firstMineDownFoot;
 const bore=roots.find(r=>r.name===secondShaftChunk+'.bore'),cage=roots.find(r=>r.name===secondShaftChunk+'.travel-cage');
 const ok=!!(allowed&&bore&&cage&&trip?.kind==='lift'&&trip.sourceDomain===domain&&trip.sourceRevision===revision&&(down||up)&&
  trip.travelMs===25000&&Number.isFinite(trip.elapsedMs)&&trip.elapsedMs>=0&&trip.elapsedMs<=25000&&
  Math.hypot(foot.east-source.east,foot.north-source.north)<=.4&&Math.abs(foot.height-source.height)<=.025);
 if(bore)bore.enabled=ok;if(cage)cage.enabled=ok&&!(down&&trip!.elapsedMs===25000);
 if(!ok||!trip||!cage)return;
 const t=Math.min(1,Math.max(0,(trip.elapsedMs-650)/23700)),smooth=t*t*(3-2*t);
 const h=down?top.height+(bottom.height-top.height)*smooth:bottom.height+(top.height-bottom.height)*smooth;
 const f=secondMineWorldFrame;cage.setLocalPosition(f.east,h,-f.north);
 return {east:source.east,north:source.north,height:h};
}
export async function loadOriginalSecondShaft(signal:AbortSignal,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('lower shaft '+r.status);return r.arrayBuffer()}){
 const bytes=await get(pins.exitSupport.uri+'?v='+pins.exitSupport.sha256,signal);signal.throwIfAborted();
 if(bytes.byteLength!==pins.exitSupport.bytes||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')!==pins.exitSupport.sha256)throw Error('lower shaft S pin');
 const p=JSON.parse(new TextDecoder().decode(bytes)),f=p.frame,g=p.grid,h=f.height,domainId=secondShaftDomain,chunkId=secondShaftChunk;
 if(p.sourceStationSha256!==pins.station.sha256||g.nz!==244||g.rows.length!==g.nz||f.domainId!==domainId||h!==-140||p.upper.east!==p.lower.east||p.upper.north!==p.lower.north||p.upper.height-p.lower.height!==49)throw Error('lift frame');
 const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
 const valid=(e:number,n:number)=>{const x=e-f.east,z=n-f.north,i=Math.floor((c*x+s*z-g.x0)/g.step),j=Math.floor((-s*x+c*z-g.n0)/g.step);return !!g.rows[j]?.includes(i)};
 const corners=[[-7,-1],[-7,25],[7,-1],[7,25]].map(([e,n])=>[f.east+c*e-s*n,f.north+s*e+c*n]);
 const west=Math.min(...corners.map(q=>q[0])),east=Math.max(...corners.map(q=>q[0])),south=Math.min(...corners.map(q=>q[1])),north=Math.max(...corners.map(q=>q[1]));
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]},visualDependencies=new Map<string,VerifiedVisualPin[]>(),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 const chunk:CompiledRegistry['chunks'][number]={domainId,chunkId,bounds:{min:[west,south,h-.3],max:[east,north,h+6]},assets:[],instances:[]};
 for(const k of ['station','plate','cage','bore','travel-cage'] as const){const pin=pins[k],assetId=chunkId+'.'+k;
  if(k!=='bore'&&k!=='travel-cage'&&(p.visuals[k]?.sha256!==pin.sha256||p.visuals[k]?.bytes!==pin.bytes))throw Error('lower shaft V/S mismatch');
  visualDependencies.set(pin.uri,[pin]);chunk.assets!.push({assetId,kind:'fixed-static',revision:pin.sha256,visual:{materialFamily:'original-lower-lift',lods:[{level:0,uri:pin.uri,sha256:pin.sha256,byteLength:pin.bytes}]},collision:{uri:k==='station'?'source-grid://'+chunkId:'',supportRequired:k==='station'}});
  chunk.instances.push({assetId,instanceId:assetId,chunkId,domainId,transform:{position:[f.east,f.north,h],rotation:[0,0,Math.sin(f.yaw/2),Math.cos(f.yaw/2)],scale:[1,1,1]}});
 }
 sourceGridSurfaces.set(chunkId,{id:chunkId+'.floor',chunkId,domainId,instanceId:chunkId+'.station',sourceResource:pins.exitSupport,bounds:{west,east,south,north,bottomH:h-.02,topH:h+.02},
 sample:(e,n)=>valid(e,n)?{heightH:h,normal:[0,0,1]}:null,walkSupport:({east,north,standH,maxStep,radius})=>!valid(east,north)?undefined:radius<=.4&&Math.abs(standH-h)<=maxStep?h:null});
 registry.chunks.push(chunk);return {registry,visualDependencies,sourceGridSurfaces};
}
/** Additional lower-lift guard. Never constitutes a transfer grant; the host still requires its live lease and certified foot. */
export function secondShaftArrivalMounted(lease:readonly string[],roots:readonly Root[]|undefined){
 return lease.includes(secondShaftChunk)&&!!roots&&['station','plate','cage','bore','travel-cage'].every(k=>roots.some(r=>r.name===secondShaftChunk+'.'+k&&(k!=='station'||r.enabled)));
}
