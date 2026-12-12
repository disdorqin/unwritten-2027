import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';

const domainId='weiyang-hub',center=256;
import {originalWeiyangDecks as decks,originalWeiyangRingPins} from '../../../shared/original-weiyang-ring-pins';
export const originalWeiyangRingChunk=(d:typeof decks[number][0])=>'original-weiyang-ring-'+d;
// Original deck is RingGeometry(36,40,192). The inscribed outer radius and
// circumscribed inner radius conservatively fit the whole capsule at seams.
// Never grant a floor in the lift, on a moving sill, or in an unmapped cabin.
const inner=36,outer=40*Math.cos(Math.PI/192);
const rim=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)] as const);
function floorAt(e:number,n:number,r:number){
 const x=e-center,z=center-n,d=Math.hypot(x,z);
 if(!(r>=0&&Number.isFinite(d)))return false;
 if(d>=inner+r&&d<=outer-r)return true;
 // Exclude the real maintenance console and the moving car/door entirely.
 // Beyond the open lobby all four connectors use the original 4m by 29.4m boxes.
 if(d<2.42+r||Math.hypot(Math.max(0,Math.abs(x-2.6)-.675),Math.max(0,Math.abs(z+4.9)-.24))<=r)return false;
 const raw=(x:number,z:number)=>{const d=Math.hypot(x,z),along=Math.max(Math.abs(x),Math.abs(z)),across=Math.min(Math.abs(x),Math.abs(z));
   return d>=36.16&&d<=outer-.16||d<=7.1&&d>=2.42||along>=6.95&&along<=36.35&&across<=2;};
 return raw(x,z)&&rim.every(([a,b])=>raw(x+r*a,z+r*b));
}
export function originalWeiyangRingSelection(){
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]},visualDependencies=new Map<string,VerifiedVisualPin[]>(),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 for(const [name,h,bytes,sha256] of decks){
  const chunkId=originalWeiyangRingChunk(name),assetId=chunkId+'.asset',instanceId=chunkId+'.instance',pin=originalWeiyangRingPins.find(p=>p.name===name)!,uri=pin.uri;
  visualDependencies.set(uri,[{uri,bytes,sha256}]);
  registry.chunks.push({chunkId,domainId,bounds:{min:[216,216,h-.2],max:[296,296,h+4]},assets:[{assetId,kind:'fixed-static',revision:sha256,visual:{materialFamily:'original-weiyang-ring',lods:[{level:0,uri,sha256,byteLength:bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],instances:[{instanceId,assetId,domainId,chunkId,transform:{position:[center,center,0],rotation:[0,0,0,1],scale:[1,1,1]}}]});
  sourceGridSurfaces.set(chunkId,{id:chunkId+'.annulus',domainId,chunkId,instanceId,sourceResource:{uri,bytes,sha256},bounds:{west:216,east:296,south:216,north:296,bottomH:h-.01,topH:h+.01},
   sample:(e,n)=>floorAt(e,n,0)?{heightH:h,normal:[0,0,1]}:null,
   // Stacked decks overlap in plan. Only the deck within step range owns
   // this query. A null from another floor would veto a valid step.
   walkSupport:({east,north,standH,maxStep,radius})=>{
    if(Math.abs(standH-h)>maxStep)return undefined;
    return floorAt(east,north,Math.max(.28,radius))?h:null;
   }});
 }
 return {registry,visualDependencies,sourceGridSurfaces};
}
