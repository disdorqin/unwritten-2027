/** Exact original -140 iron gallery beyond the already accepted lift station.
 * No new model, new transport, authority, or generic floor. The station and
 * gallery have disjoint source-grid ownership within the same domain. */
import type {CompiledRegistry} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import {originalSecondShaftPins} from '../../../shared/original-second-shaft-pins';
import {secondMineToLocal,secondMineToWorld,secondMineWorldFrame as frame} from '../../../shared/underground-second-mine-presence-domain';
import {secondShaftChunk,secondShaftDomain} from './original-second-shaft';
const base='/models/world-v4/legacy/original-second-mine-gallery-r1/';
export const originalGalleryPins=Object.freeze({
 visual:{uri:base+'gallery.glb',bytes:737192,sha256:'8ff2800e509050e6af7a04efe6282722ff36d899a66e7829c263a45e4f71143e',kind:'V' as const},
 support:{uri:base+'support.json',bytes:5671,sha256:'394ebeb3b2afd1d7888f80cecc45a4d9918a010b0f9b1e8078163b3ebf7d8d45'},
 headroom:{uri:base+'headroom.json',bytes:20503,sha256:'e3fe1faaf832a293d134d4ec2203c65cf21e43d7faeb74baab284d326eeaca61'}
});
export const secondMineGalleryChunk='original-second-mine-gallery-r1';
const domainId=secondShaftDomain,chunkId=secondMineGalleryChunk,assetId=chunkId+'.asset',instanceId=chunkId+'.scene';
export async function loadOriginalSecondMineGallery(signal:AbortSignal,station:SupportSurfaceProvider,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('second mine gallery '+r.status);return r.arrayBuffer()}){
 if(station.chunkId!==secondShaftChunk||station.domainId!==domainId||station.sourceResource==='inline'||station.sourceResource?.sha256!==originalSecondShaftPins.exitSupport.sha256)throw Error('second mine gallery missing exact station owner');
 const {visual,support,headroom}=originalGalleryPins;
 const read=async(pin:typeof support)=>{const bytes=await get(pin.uri+'?v='+pin.sha256,signal);signal.throwIfAborted();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(bytes.byteLength!==pin.bytes||hash!==pin.sha256)throw Error('second mine gallery support pin mismatch');return bytes;};
 const [bytes,headBytes]=await Promise.all([read(support),read(headroom)]);
 const p=JSON.parse(new TextDecoder().decode(bytes)),g=p.grid;
 if(p.schema!==1||p.authority!=='none'||JSON.stringify(p.frame)!==JSON.stringify(frame)||p.stationSupportSha256!==originalSecondShaftPins.exitSupport.sha256||p.visual.sha256!==visual.sha256||p.visual.bytes!==visual.bytes||p.visual.uri!==visual.uri||g.encoding!=='inclusive-ranges'||g.step!==.1||g.x0!==-3.8||g.n0!==23.95||g.nx!==76||g.nz!==720||g.rows.length!==720)throw Error('second mine gallery V/S identity mismatch');
 const rows:Uint8Array[]=g.rows.map((row:number[])=>{
  if(!Array.isArray(row)||row.length%2)throw Error('second mine gallery invalid ranges');
  const values=new Uint8Array(g.nx);let previous=-1;
  for(let k=0;k<row.length;k+=2){const a=row[k]!,b=row[k+1]!;
   if(!Number.isInteger(a)||!Number.isInteger(b)||a<=previous||a<0||b<a||b>=g.nx)throw Error('second mine gallery invalid cell');
   values.fill(1,a,b+1);previous=b;
  }return values;
 });
 if(rows.reduce((n,row)=>n+row.reduce((a,b)=>a+b,0),0)!==49886)throw Error('second mine gallery coverage mismatch');
 const head=JSON.parse(new TextDecoder().decode(headBytes));
 if(head.schema!==1||head.authority!=='none'||head.supportSha256!==support.sha256||head.encoding!=='inclusive-ranges-centimetres'||head.rows.length!==g.nz)throw Error('second mine gallery headroom identity mismatch');
 const clear:Uint16Array[]=head.rows.map((row:number[],j:number)=>{
  if(!Array.isArray(row)||row.length%3)throw Error('second mine gallery headroom ranges');
  const values=new Uint16Array(g.nx);let previous=-1;
  for(let k=0;k<row.length;k+=3){const a=row[k]!,b=row[k+1]!,h=row[k+2]!;
   if(!Number.isInteger(a)||!Number.isInteger(b)||a<=previous||a<0||b<a||b>=g.nx||![180,210,240,270,300,320,350,400,450].includes(h))throw Error('second mine gallery headroom range');
   values.fill(h,a,b+1);previous=b;
  }
  if(values.some((v,i)=>!!v!==!!rows[j]?.[i]))throw Error('second mine gallery headroom coverage');
  return values;
 });
 // O(1) cell lookup. Use the same lattice origin as the station on the
 // shared edge, and let its exact prior provider win any floating-point tie.
 function local(east:number,north:number){
  return secondMineToLocal({east,north,height:frame.height});
 }
 const owns=(e:number,n:number)=>{
  const q=local(e,n);return q.east>=g.x0&&q.east<g.x0+g.nx*g.step&&q.north>=g.n0&&q.north<g.n0+g.nz*g.step&&!station.sample(e,n);
 };
 const clearance=(e:number,n:number)=>{
  if(!owns(e,n))return 0;
  const q=local(e,n),i=Math.floor((q.east+1.8)/.1)+20,j=Math.floor((q.north-.05)/.1)-239;
  return (clear[j]?.[i]??0)/100;
 };
 const valid=(e:number,n:number)=>clearance(e,n)>0;
 const corners=[[-14,23.9],[-14,96.1],[14,23.9],[14,96.1]].map(([east,north])=>secondMineToWorld({east,north,height:0}));
 const bounds={west:Math.min(...corners.map(q=>q.east)),east:Math.max(...corners.map(q=>q.east)),south:Math.min(...corners.map(q=>q.north)),north:Math.max(...corners.map(q=>q.north)),bottomH:frame.height-.33,topH:frame.height+7.53};
 const h=frame.height;
 const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId,sourceResource:support,
  bounds:{...bounds,bottomH:h-.02,topH:h+.02},
  sample:(e,n)=>valid(e,n)?{heightH:h,normal:[0,0,1]}:null,
  walkSupport:q=>!owns(q.east,q.north)?undefined:valid(q.east,q.north)&&q.radius<=.4&&Math.abs(q.standH-h)<=q.maxStep?h:null,
  // Conservative original swept floor-to-head clearance, .4m radius.
  blocksBody:q=>owns(q.east,q.north)&&(!valid(q.east,q.north)||q.radius>.4||q.standH<h-.025||q.standH+q.bodyHeight>h+clearance(q.east,q.north))
 };
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[{chunkId,domainId,
 bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},
 assets:[{assetId,kind:'fixed-static',revision:visual.sha256,visual:{materialFamily:'original-second-mine',lods:[{level:0,uri:visual.uri,sha256:visual.sha256,byteLength:visual.bytes}]},collision:{uri:'source-grid://'+chunkId,supportRequired:true}}],
 instances:[{assetId,instanceId,chunkId,domainId,transform:{position:[frame.east,frame.north,h],rotation:[0,0,Math.sin(frame.yaw/2),Math.cos(frame.yaw/2)],scale:[1,1,1]}}]}]};
 return {registry,visualDependencies:new Map([[visual.uri,[visual]]]),sourceGridSurfaces:new Map([[chunkId,surface]])};
}
