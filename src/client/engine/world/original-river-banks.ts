/** Original -140 dry banks; water and moving ferry have separate owners.
 * Fixed V/S closure, original capsule grid, no story or landing grant. */
import type {CompiledRegistry} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {originalGalleryPins,secondMineGalleryChunk} from './original-second-mine-gallery';
import {secondMineToLocal,secondMineToWorld,secondMineWorldFrame as frame} from '../../../shared/underground-second-mine-presence-domain';
const base='/models/world-v4/legacy/original-river-';
export const originalRiverNearChunk='original-river-near-r1',originalRiverFarChunk='original-river-far-r1';
export const originalRiverPumpRoot=originalRiverNearChunk+'.pump';
const v=(uri:string,bytes:number,sha256:string)=>({uri,bytes,sha256,kind:'V' as const});
export const originalRiverBankPins=Object.freeze({
 near:{chunkId:originalRiverNearChunk,visual:v(base+'near-r1/bank.glb',322368,'bf3b427ca91c623731ab7c098512c6f6bbcf0b15ace5d2253d2d511fe1d87e14'),
 pump:v(base+'near-r1/pump.glb',129096,'2696cf5d0a05e596a3b348ce0839d2d6c7141decb6fb7d80ce4beb965801fc2d'),
 support:{uri:base+'near-r1/support.json',bytes:16043,sha256:'21e03a6226b0b1e3a2045402bbf59eb152b3a4e98ce14570a39ce3940a510e00'}},
 far:{chunkId:originalRiverFarChunk,visual:v(base+'far-r1/bank.glb',312288,'22f2a0d9523c3acf16967e67b48ab907f1f3f1844cd10ce598239a4f628a43c5'),
 support:{uri:base+'far-r1/support.json',bytes:11863,sha256:'ed113cef795c76abf17ee1a8e263b454f94fd0bcd9cdcf7afe5efe04026abdbf'}}
});
type Grid={step:number;x0:number;n0:number;nx:number;nz:number;encoding:string;rows:number[][]};
const domainId=frame.domainId,h=frame.height;
function decode(g:Grid,expected:readonly number[],count:number){
 if(!g||g.encoding!=='inclusive-ranges-centimetres'||JSON.stringify([g.step,g.x0,g.n0,g.nx,g.nz])!==JSON.stringify(expected)||!Array.isArray(g.rows)||g.rows.length!==g.nz)throw Error('river grid identity mismatch');
 let cells=0;
 const rows=g.rows.map(row=>{if(!Array.isArray(row)||row.length%3)throw Error('river ranges malformed');
  const arr=new Uint16Array(g.nx);let previous=-1;
  for(let k=0;k<row.length;k+=3){const a=row[k]!,b=row[k+1]!,cm=row[k+2]!;if(!Number.isInteger(a)||!Number.isInteger(b)||a<=previous||a<0||b<a||b>=g.nx||(cm!==180&&cm!==320))throw Error('river ranges invalid');arr.fill(cm,a,b+1);cells+=b-a+1;previous=b;}
  return arr;
 });
 if(cells!==count)throw Error('river grid coverage mismatch');
 const index=(value:number,origin:number)=>Math.floor((value-origin)/g.step+1e-9);
 const inside=(e:number,n:number)=>{const i=index(e,g.x0),j=index(n,g.n0);return i>=0&&i<g.nx&&j>=0&&j<g.nz;};
 return {inside,clearance:(e:number,n:number)=>inside(e,n)?(rows[index(n,g.n0)]?.[index(e,g.x0)]??0)/100:0};
}
const samePin=(a:unknown,b:VerifiedVisualPin)=>{const p=a as VerifiedVisualPin|undefined;return !!p&&p.uri===b.uri&&p.bytes===b.bytes&&p.sha256===b.sha256&&p.kind==='V';};
export async function loadOriginalRiverBanks(signal:AbortSignal,gallery:SupportSurfaceProvider,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('original river '+r.status);return r.arrayBuffer()}){
 if(gallery.chunkId!==secondMineGalleryChunk||gallery.domainId!==domainId||gallery.sourceResource==='inline'||gallery.sourceResource?.sha256!==originalGalleryPins.support.sha256)throw Error('original river missing exact gallery owner');
 const chunks:CompiledRegistry['chunks']=[],visualDependencies=new Map<string,readonly VerifiedVisualPin[]>(),sourceGridSurfaces=new Map<string,SupportSurfaceProvider>();
 for(const which of ['near','far'] as const){
  const pins=originalRiverBankPins[which],near=which==='near',chunkId=pins.chunkId,assetId=chunkId+'.asset',instanceId=chunkId+'.scene';
  const bytes=await get(pins.support.uri+'?v='+pins.support.sha256,signal);signal.throwIfAborted();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(bytes.byteLength!==pins.support.bytes||hash!==pins.support.sha256)throw Error('river support pin mismatch');
  const p=JSON.parse(new TextDecoder().decode(bytes));
  if(p.schema!==1||p.authority!=='none'||p.scope!==which||JSON.stringify(p.frame)!==JSON.stringify(frame)||p.priorSupportSha256!==originalGalleryPins.support.sha256||!samePin(p.visual,pins.visual)||near&&!samePin(p.pump,originalRiverBankPins.near.pump)||!near&&(p.fine||p.pump))throw Error('river V/S identity mismatch');
  const broad=decode(p.grid,near?[.2,-48,95.9,480,159]:[.2,-66,146.3,660,257],near?63526:92493);
  const fine=near?decode(p.fine,[.05,-38,112,240,240],34842):undefined;
  const cell=(e:number,n:number)=>{const q=secondMineToLocal({east:e,north:n,height:h});
   if(near&&gallery.sample(e,n))return undefined;
   const inFine=fine?.inside(q.east,q.north);
   if(inFine)return {clear:fine!.clearance(q.east,q.north),radius:.27};
   return broad.inside(q.east,q.north)?{clear:broad.clearance(q.east,q.north),radius:.4}:undefined;
  };
  // Enclose every exported instance, including lateral decorations, without granting support.
  const edges=near?[-49,56,95.9,128.5]:[-67,67,145.2,198.1];
  const corners=[[edges[0]!,edges[2]!],[edges[0]!,edges[3]!],[edges[1]!,edges[2]!],[edges[1]!,edges[3]!]].map(([east,north])=>secondMineToWorld({east:east!,north:north!,height:0}));
  const bounds={west:Math.min(...corners.map(q=>q.east)),east:Math.max(...corners.map(q=>q.east)),south:Math.min(...corners.map(q=>q.north)),north:Math.max(...corners.map(q=>q.north)),bottomH:h-1,topH:h+13};
  const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId,sourceResource:pins.support,bounds:{...bounds,bottomH:h-.02,topH:h+.02},
   sample:(e,n)=>{const c=cell(e,n);return c?.clear?{heightH:h,normal:[0,0,1]}:null;},
   walkSupport:q=>{const c=cell(q.east,q.north);return c===undefined?undefined:c.clear&&q.radius<=c.radius&&Math.abs(q.standH-h)<=q.maxStep?h:null;},
   blocksBody:q=>{const c=cell(q.east,q.north);return c!==undefined&&(!c.clear||q.radius>c.radius||q.standH<h-.025||q.standH+q.bodyHeight>h+c.clear);}
  };
  const transform={position:[frame.east,frame.north,h] as [number,number,number],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
  const chunk:CompiledRegistry['chunks'][number]={chunkId,domainId,bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},assets:[{assetId,kind:'fixed-static',revision:pins.visual.sha256,visual:{materialFamily:'original-river',lods:[{level:0,uri:pins.visual.uri,sha256:pins.visual.sha256,byteLength:pins.visual.bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],instances:[{assetId,instanceId,chunkId,domainId,transform}]};
  visualDependencies.set(pins.visual.uri,[pins.visual]);sourceGridSurfaces.set(chunkId,surface);
  if(near){const pump=originalRiverBankPins.near.pump,assetId=chunkId+'.pump.asset';chunk.assets!.push({assetId,kind:'dynamic-interactive',revision:pump.sha256,visual:{materialFamily:'original-pump',lods:[{level:0,uri:pump.uri,sha256:pump.sha256,byteLength:pump.bytes}]},collision:{uri:'',supportRequired:false}});chunk.instances.push({assetId,instanceId:originalRiverPumpRoot,chunkId,domainId,transform});visualDependencies.set(pump.uri,[pump]);}
  chunks.push(chunk);
 }
 return {registry:{schemaVersion:1,domainId,chunks} as CompiledRegistry,visualDependencies,sourceGridSurfaces};
}
