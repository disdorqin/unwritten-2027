/** Exact original center shell and dual-state source S. The accepted water
 * receipt alone chooses the low-water floor; stale or missing state closes it.
 * The dry bypass is never water-gated, and all actual transfers remain server-owned. */
import type {CompiledRegistry} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {AcceptedUndergroundWaterSnapshot} from '../../../shared/town-c-water-snapshot-port';
import {secondMineFloor} from '../../../shared/underground-second-mine-layout';
import {secondMineToLocal,secondMineToWorld,secondMineWorldFrame as frame} from '../../../shared/underground-second-mine-presence-domain';
import {originalRiverBankPins} from './original-river-banks';
const base='/models/world-v4/legacy/original-river-center-r1/';
export const originalRiverCenterChunk='original-river-center-r1',originalRiverWaterRoot=originalRiverCenterChunk+'.water';
export const originalRiverCenterPins=Object.freeze({
 shell:{uri:base+'shell.glb',bytes:89404,sha256:'c74da8389c8129fdf9978d824dab11f7ed64c02d30eb2bbed3b2a32a219c4672',kind:'V' as const},
 water:{uri:base+'water.glb',bytes:2160,sha256:'450bc375d99fa1d7e813399103942d288929a2130d6c29563cd7f6e3e02c71fd',kind:'V' as const},
 support:{uri:base+'support.json',bytes:7892,sha256:'7515d17db87df7543d4886d9f84baeea20699c0eec7ba40860a185d730158385'}
});
const h=frame.height,domainId=frame.domainId,chunkId=originalRiverCenterChunk;
type Grid={kind:string;step:number;x0:number;n0:number;nx:number;nz:number;rows:number[][];cells:number};
function decode(g:Grid,kind:string,shape:readonly number[],count:number){
 if(!g||g.kind!==kind||JSON.stringify([g.step,g.x0,g.n0,g.nx,g.nz])!==JSON.stringify(shape)||g.cells!==count||!Array.isArray(g.rows)||g.rows.length!==g.nz)throw Error('river center grid identity');
 let total=0;
 const rows=g.rows.map(row=>{
  if(!Array.isArray(row)||row.length%3)throw Error('river center invalid ranges');
  const r=new Uint16Array(g.nx);let prev=-1;
  for(let k=0;k<row.length;k+=3){
   const a=row[k]!,b=row[k+1]!,code=row[k+2]!,hi=Math.floor(code/100),lo=code%100;
   if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(code)||a<=prev||a<0||b<a||b>=g.nx||![0,18,32].includes(hi)||![0,18,32].includes(lo)||!code)throw Error('river center range invalid');
   r.fill(code,a,b+1);total+=b-a+1;prev=b;
  }return r;
 });
 if(total!==count)throw Error('river center count mismatch');
 return (e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);return i>=0&&i<g.nx&&j>=0&&j<g.nz?rows[j]![i]!:undefined;};
}
const samePin=(v:unknown,p:VerifiedVisualPin)=>{const q=v as VerifiedVisualPin|undefined;return !!q&&q.uri===p.uri&&q.bytes===p.bytes&&q.sha256===p.sha256&&q.kind===p.kind;};
export async function loadOriginalRiverCenter(signal:AbortSignal,banks:ReadonlyMap<string,SupportSurfaceProvider>,readWater:()=>AcceptedUndergroundWaterSnapshot|undefined,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('original river center '+r.status);return r.arrayBuffer()}){
 for(const pin of Object.values(originalRiverBankPins)){const b=banks.get(pin.chunkId);if(b?.domainId!==domainId||b.sourceResource==='inline'||b.sourceResource?.sha256!==pin.support.sha256)throw Error('river center missing exact bank owner');}
 const {shell,water,support}=originalRiverCenterPins,bytes=await get(support.uri+'?v='+support.sha256,signal);signal.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==support.bytes||hash!==support.sha256)throw Error('river center S pin mismatch');
 const p=JSON.parse(new TextDecoder().decode(bytes));
 if(p.schema!==1||p.authority!=='none'||JSON.stringify(p.frame)!==JSON.stringify(frame)||p.nearSupportSha!==originalRiverBankPins.near.support.sha256||p.farSupportSha!==originalRiverBankPins.far.support.sha256||!samePin(p.visual,shell)||!samePin(p.water,water)||p.encoding!=='inclusive-ranges-high-low-decimetres'||!Array.isArray(p.grids)||p.grids.length!==2)throw Error('river center V/S identity mismatch');
 const gap=decode(p.grids[0],'gap',[.1,-48,127.7,1040,186],181932),bypass=decode(p.grids[1],'near-bypass',[.1,48,112,80,157],6933);
 const local=(east:number,north:number)=>secondMineToLocal({east,north,height:h});
 function cell(e:number,n:number){
  const q=local(e,n),code=gap(q.east,q.north)??bypass(q.east,q.north);
  if(code===undefined)return;
  // Only a live, previously authenticated receipt is supplied by the host.
  const low=readWater()?.level==='low',clear=(low?code%100:Math.floor(code/100))/10;
  const floor=secondMineFloor(q.east,q.north,low?'low':'high');
  return {clear,floor:floor===undefined?undefined:h+floor,local:q};
 }
 const corners=[[-68,111],[-68,147],[68,111],[68,147]].map(([east,north])=>secondMineToWorld({east:east!,north:north!,height:0}));
 const bounds={west:Math.min(...corners.map(q=>q.east)),east:Math.max(...corners.map(q=>q.east)),south:Math.min(...corners.map(q=>q.north)),north:Math.max(...corners.map(q=>q.north)),bottomH:h-1,topH:h+14};
 const assetId=chunkId+'.asset',instanceId=chunkId+'.scene';
 const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId,sourceResource:support,bounds:{...bounds,bottomH:h-.72,topH:h+.02},
  sample(e,n){const c=cell(e,n);if(!c?.clear||c.floor===undefined)return null;
   const q=c.local,slope=q.east>=-48&&q.east<=48?(q.north>128&&q.north<132?-.175:q.north>142&&q.north<146?.175:0):0,scale=1/Math.hypot(1,slope);
   return {heightH:c.floor,normal:[slope*Math.sin(frame.yaw)*scale,-slope*Math.cos(frame.yaw)*scale,scale]};
  },
  walkSupport(q){const c=cell(q.east,q.north);return !c?undefined:c.clear&&c.floor!==undefined&&q.radius<=.27&&Math.abs(q.standH-c.floor)<=q.maxStep?c.floor:null;},
  blocksBody(q){const c=cell(q.east,q.north);return !!c&&(!c.clear||c.floor===undefined||q.radius>.27||q.standH<c.floor-.025||q.standH+q.bodyHeight>c.floor+c.clear);}
 };
 const transform={position:[frame.east,frame.north,h] as [number,number,number],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId,domainId,bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},assets:[{assetId,kind:'fixed-static',revision:shell.sha256,visual:{materialFamily:'original-dark-river',lods:[{level:0,uri:shell.uri,sha256:shell.sha256,byteLength:shell.bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}},{assetId:chunkId+'.water.asset',kind:'dynamic-interactive',revision:water.sha256,visual:{materialFamily:'original-dark-river-water',lods:[{level:0,uri:water.uri,sha256:water.sha256,byteLength:water.bytes}]},collision:{uri:'',supportRequired:false}}],
 instances:[{assetId,instanceId,chunkId,domainId,transform},{assetId:chunkId+'.water.asset',instanceId:originalRiverWaterRoot,chunkId,domainId,transform}]}]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>([[shell.uri,[shell]],[water.uri,[water]]]),sourceGridSurfaces:new Map([[chunkId,surface]])};
}
type Root={name:string;enabled:boolean;setLocalPosition(x:number,y:number,z:number):unknown};
const shownLevel=new WeakMap<Root,string>();
export function syncOriginalRiverWater(roots:readonly Root[]|undefined,water:AcceptedUndergroundWaterSnapshot|undefined){
 const root=roots?.find(r=>r.name===originalRiverWaterRoot);if(!root)return false;
 const level=water?.level??'high';
 if(shownLevel.get(root)===level)return true;
 shownLevel.set(root,level);root.enabled=level!=='low';root.setLocalPosition(frame.east,h+(level==='mid'?-.24:-.025),-frame.north);
 return true;
}
