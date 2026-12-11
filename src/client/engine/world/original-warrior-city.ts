/** Original R30 city, 6 spatial render sectors, one atomic V/S workset.
 * The actual long-span floor is mounted once, and S cannot be published with
 * a missing required city visual. No new terrain, loot or room permission. */
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {r30DeepFrames,r30LayerLocal,r30LayerWorld} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const base='/models/world-v4/legacy/original-warrior-city-r1/',frame=r30DeepFrames.minus165,domainId='underground/warrior-city',h=frame.worldOffset.height;
export const originalWarriorCityChunk='original-warrior-city-r1',originalWarriorForgeRoot=originalWarriorCityChunk+'.forge';
const v=(id:string,bytes:number,sha256:string)=>Object.freeze({id,uri:base+id+'.glb',bytes,sha256,kind:'V' as const});
export const originalWarriorCityPins=Object.freeze({
 visual:Object.freeze([
  v('span',6728,'101f6c4a748c5b1d3995366381d259be26ded980eb3f63df46edf234ba66f03b'),
  v('0',107404,'9b8b5c97ce90b5e9840e3948440fbf9e18dd5aa8be2062f9d5e418761c2e986c'),
  v('1',256596,'d9b899a61dd5be231736bfb5b66b85aefdfd7e77ab6c22dff8f716e97bc7a16a'),
  v('2',187832,'a6dc759274fde1b7831c78f9b01b6806c14d4244f86fc0ceb723b1964068f96c'),
  v('3',211804,'1f959ccf2012c604bec1ac9507b6d99563bb1205c70663b7a865e2e8dc8d3149'),
  v('4',527848,'196a1d84088a58abf5441958c4df77d28d3e9bfda5f22a939c1884aefa29f805'),
  v('5',135400,'423f5e0ec578f081b0ad9be862afeeb43876278b1358bfcf4c8381c2903cdef4'),
  v('forge',52344,'ce033a092a36bbfb19609ba2cef89a79c9c1dfe3c73658ee5c408c3e2c93a951')
 ]),
 support:Object.freeze({uri:base+'support.json',bytes:51227,sha256:'18e051fdb4c38be172a7764e1f3de996ec9f92f830082beea4e6e747d5175188'})
});
const counts=[37338,33794,36353,36209,32928,34016];
type Grid={step:number;x0:number;n0:number;nx:number;nz:number;cells:number;rows:number[][]};
function decode(g:Grid,shape:readonly number[],count:number){
 if(!g||JSON.stringify([g.step,g.x0,g.n0,g.nx,g.nz])!==JSON.stringify(shape)||g.cells!==count||!Array.isArray(g.rows)||g.rows.length!==g.nz)throw Error('original city grid identity mismatch');
 const r=new Uint16Array(g.nx*g.nz);let cells=0;
 for(let j=0;j<g.nz;j++){
  const row=g.rows[j]!;if(!Array.isArray(row)||row.length%3)throw Error('original city grid range');
  let last=-1;
  for(let k=0;k<row.length;k+=3){
   const a=row[k]!,b=row[k+1]!,cm=row[k+2]!;
   if(!Number.isInteger(a)||!Number.isInteger(b)||a<=last||a<0||b<a||b>=g.nx||![180,320].includes(cm))throw Error('original city invalid grid range');
   r.fill(cm,j*g.nx+a,j*g.nx+b+1);cells+=b-a+1;last=b;
  }
 }
 if(cells!==count)throw Error('original city grid count mismatch');
 return (e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);return i>=0&&i<g.nx&&j>=0&&j<g.nz?r[j*g.nx+i]!/100:undefined;};
}
export async function loadOriginalWarriorCity(signal:AbortSignal,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('original city '+r.status);return r.arrayBuffer()}){
 const {visual,support}=originalWarriorCityPins,bytes=await get(support.uri+'?v='+support.sha256,signal);signal.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==support.bytes||hash!==support.sha256)throw Error('original city support pin mismatch');
 const p=JSON.parse(new TextDecoder().decode(bytes));
 if(p.schema!==1||p.authority!=='none'||JSON.stringify(p.frame)!==JSON.stringify(frame)||JSON.stringify(p.visual)!==JSON.stringify(visual)||!Array.isArray(p.sourceFloor)||!Array.isArray(p.sectors)||p.sectors.length!==6)throw Error('original city closure identity mismatch');
 const floor=p.sourceFloor as number[];
 if(floor.length!==6||!floor.every(Number.isFinite)||floor[0]!>0||floor[2]!> -30||floor[3]!<180||floor[5]!<30||Math.abs(floor[4]!)>.003)throw Error('original city exact floor slab mismatch');
 const coarse=p.sectors.map((s:any,i:number)=>{if(s.sector!==i||i!==4&&s.fine)throw Error('original city sector identity');return decode(s.grid,[.2,i*30,-30,150,300],counts[i]!);});
 const fine=decode(p.sectors[4].fine,[.05,136,3,280,260],46969);
 const cell=(east:number,north:number)=>{
  const q=r30LayerLocal(frame,{east,north,height:h});
  if(q.east< -1e-8||q.east>=180||q.north< -30||q.north>=30)return;
  const e=Math.max(0,q.east),f=fine(e,q.north);
  if(f!==undefined)return {clear:f,radius:.27};
  const k=Math.min(5,Math.floor(e/30+1e-9)),clear=coarse[k]!(e,q.north);
  return clear===undefined?undefined:{clear,radius:.27};
 };
 const points=[[-1.3,-33.2],[-1.3,33.2],[181.3,-33.2],[181.3,33.2]].map(([east,north])=>r30LayerWorld(frame,{east:east!,north:north!,height:0}));
 const bounds={west:Math.min(...points.map(p=>p.east)),east:Math.max(...points.map(p=>p.east)),south:Math.min(...points.map(p=>p.north)),north:Math.max(...points.map(p=>p.north)),bottomH:h-1,topH:h+22};
 const chunkId=originalWarriorCityChunk,instanceId=chunkId+'.span';
 const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId,sourceResource:support,bounds:{...bounds,bottomH:h-.02,topH:h+.02},
  sample(e,n){const c=cell(e,n);return c?.clear?{heightH:h,normal:[0,0,1]}:null;},
  walkSupport(q){const c=cell(q.east,q.north);return c===undefined?undefined:c.clear&&q.radius<=c.radius&&Math.abs(q.standH-h)<=q.maxStep?h:null;},
  blocksBody(q){const c=cell(q.east,q.north);return !!c&&(!c.clear||q.radius>c.radius||q.standH<h-.025||q.standH+q.bodyHeight>h+c.clear);}
 };
 const transform={position:[frame.worldOffset.east,frame.worldOffset.north,h] as [number,number,number],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
 const chunk:CompiledChunk={chunkId,domainId,bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},
  assets:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',kind:p.id==='forge'?'dynamic-interactive':'fixed-static',revision:p.sha256,visual:{materialFamily:'original-warrior-city',lods:[{level:0,uri:p.uri,sha256:p.sha256,byteLength:p.bytes}]},collision:p.id==='span'?{uri:'source-grid://'+chunkId,supportRequired:true}:{uri:'',supportRequired:false}})),
  instances:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',instanceId:chunkId+'.'+p.id,chunkId,domainId,transform}))};
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[chunk]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>(visual.map(p=>[p.uri,[p]])),sourceGridSurfaces:new Map([[chunkId,surface]])};
}
