import type {CompiledRegistry} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {UndergroundTripPresentation} from '../../../shared/underground-trip-presentation';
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
export async function loadOriginalSecondShaft(signal:AbortSignal,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('lower shaft '+r.status);return r.arrayBuffer()}){
 const bytes=await get(pins.support.uri+'?v='+pins.support.sha256,signal);signal.throwIfAborted();
 if(bytes.byteLength!==pins.support.bytes||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')!==pins.support.sha256)throw Error('lower shaft S pin');
 const p=JSON.parse(new TextDecoder().decode(bytes)),f=p.frame,g=p.grid,h=f.height,domainId=secondShaftDomain,chunkId=secondShaftChunk;
 if(f.domainId!==domainId||h!==-140||p.upper.east!==p.lower.east||p.upper.north!==p.lower.north||p.upper.height-p.lower.height!==49)throw Error('lift frame');
 const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
 const valid=(e:number,n:number)=>{const x=e-f.east,z=n-f.north,i=Math.floor((c*x+s*z-g.x0)/g.step),j=Math.floor((-s*x+c*z-g.n0)/g.step);return !!g.rows[j]?.includes(i)};
 const corners=[[-7,-1],[-7,25],[7,-1],[7,25]].map(([e,n])=>[f.east+c*e-s*n,f.north+s*e+c*n]);
 const west=Math.min(...corners.map(q=>q[0])),east=Math.max(...corners.map(q=>q[0])),south=Math.min(...corners.map(q=>q[1])),north=Math.max(...corners.map(q=>q[1]));
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]},visualDependencies=new Map<string,VerifiedVisualPin[]>(),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 const chunk:CompiledRegistry['chunks'][number]={domainId,chunkId,bounds:{min:[west,south,h-.3],max:[east,north,h+6]},assets:[],instances:[]};
 for(const k of ['station','plate','cage'] as const){const pin=pins[k],assetId=chunkId+'.'+k;
  if(p.visuals[k]?.sha256!==pin.sha256||p.visuals[k]?.bytes!==pin.bytes)throw Error('lower shaft V/S mismatch');
  visualDependencies.set(pin.uri,[pin]);chunk.assets!.push({assetId,kind:'fixed-static',revision:pin.sha256,visual:{materialFamily:'original-lower-lift',lods:[{level:0,uri:pin.uri,sha256:pin.sha256,byteLength:pin.bytes}]},collision:{uri:k==='station'?'source-grid://'+chunkId:'',supportRequired:k==='station'}});
  chunk.instances.push({assetId,instanceId:assetId,chunkId,domainId,transform:{position:[f.east,f.north,h],rotation:[0,0,Math.sin(f.yaw/2),Math.cos(f.yaw/2)],scale:[1,1,1]}});
 }
 sourceGridSurfaces.set(chunkId,{id:chunkId+'.floor',chunkId,domainId,instanceId:chunkId+'.station',sourceResource:pins.support,bounds:{west,east,south,north,bottomH:h-.02,topH:h+.02},
 sample:(e,n)=>valid(e,n)?{heightH:h,normal:[0,0,1]}:null,walkSupport:({east,north,standH,maxStep,radius})=>!valid(east,north)?undefined:radius<=.4&&Math.abs(standH-h)<=maxStep?h:null});
 registry.chunks.push(chunk);return {registry,visualDependencies,sourceGridSurfaces};
}
/** Additional lower-lift guard. Never constitutes a transfer grant; the host still requires its live lease and certified foot. */
export function secondShaftArrivalMounted(lease:readonly string[],roots:readonly Root[]|undefined){
 return lease.includes(secondShaftChunk)&&!!roots&&['station','plate','cage'].every(k=>roots.some(r=>r.name===secondShaftChunk+'.'+k&&(k!=='station'||r.enabled)));
}
