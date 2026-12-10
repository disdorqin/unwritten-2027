import type {CompiledRegistry} from './domain-loader';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {SupportSurfaceProvider} from '../physics/support';

const domainId='weiyang-hub',center=256;
const decks=[
 ['lower',-6,254164,'2e24951f097bec7f1bcefad3752bf1e5b0a1ee024325006be21292d47d80ea59'],
 ['middle',0,254536,'bfdce0cb494bf212a1f73ea8c9f0ae9db79d125756282fbc7f2546b115c95ad5'],
 ['upper',6,253724,'e1a09078949e3dd4bd640bd145fe39bdb812deb27dee4d399f9c282b891579a6']
] as const;
export const originalWeiyangRingChunk=(d:typeof decks[number][0])=>'original-weiyang-ring-'+d;
// Original deck is RingGeometry(36,40,192). The inscribed outer radius and
// circumscribed inner radius conservatively fit the whole capsule at seams.
// These surfaces must NOT grant a floor on spokes, in the lift or in cabins.
const inner=36,outer=40*Math.cos(Math.PI/192);
const onRing=(e:number,n:number,r:number)=>{const d=Math.hypot(e-center,n-center);return r>=0&&d>=inner+r&&d<=outer-r;};
export function originalWeiyangRingSelection(){
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[]},visualDependencies=new Map<string,VerifiedVisualPin[]>(),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 for(const [name,h,bytes,sha256] of decks){
  const chunkId=originalWeiyangRingChunk(name),assetId=chunkId+'.asset',instanceId=chunkId+'.instance',uri='/models/world-v4/weiyang/original-ring-v1/'+name+'.glb';
  visualDependencies.set(uri,[{uri,bytes,sha256}]);
  registry.chunks.push({chunkId,domainId,bounds:{min:[216,216,h-.2],max:[296,296,h+4]},assets:[{assetId,kind:'fixed-static',revision:sha256,visual:{materialFamily:'original-weiyang-ring',lods:[{level:0,uri,sha256,byteLength:bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],instances:[{instanceId,assetId,domainId,chunkId,transform:{position:[center,center,0],rotation:[0,0,0,1],scale:[1,1,1]}}]});
  sourceGridSurfaces.set(chunkId,{id:chunkId+'.annulus',domainId,chunkId,instanceId,sourceResource:'inline',bounds:{west:216,east:296,south:216,north:296,bottomH:h-.01,topH:h+.01},
   sample:(e,n)=>onRing(e,n,0)?{heightH:h,normal:[0,0,1]}:null,
   walkSupport:({east,north,standH,maxStep,radius})=>Math.abs(standH-h)<=maxStep&&onRing(east,north,Math.max(.28,radius))?h:null});
 }
 return {registry,visualDependencies,sourceGridSurfaces};
}
