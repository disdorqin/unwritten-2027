/** Native presentation of the exact captured original R30 crystal cavern.
 * Atomic original V/S only; the caller must still acquire a server transfer.
 * No Three runtime dependency, no local item/quest grants. */
import type {CompiledRegistry,CompiledChunk} from './domain-loader';
import type {SupportSurfaceProvider} from '../physics/support';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import type {ZodiacView} from '../network/zodiac-activity-bridge';
import {undergroundZodiacSites} from '../../../shared/underground-zodiac-sites';
import type {MineGateStage} from '../../../shared/original-crystal-winch';
import {originalCrystalFrame as f,originalCrystalPins} from '../../../shared/original-crystal-pins';
export {originalCrystalPins};
export const originalCrystalDomain=f.domainId,originalCrystalChunk='original-crystal-r1',originalCrystalDynamicRoot=originalCrystalChunk+'.dynamic';
const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
export function originalCrystalWorld(e:number,n:number,h:number){return {east:f.east+c*e-s*n,north:f.north+s*e+c*n,height:f.height+h};}
export function originalCrystalLocal(e:number,n:number){const x=e-f.east,y=n-f.north;return {east:x*c+y*s,north:-x*s+y*c};}
const knots=[[1,0],[23,2.7],[40,8.2],[55,10.3],[73,8.2],[98,8.7]] as const;
export function originalCrystalTrailEast(n:number){
 if(n<=1)return 0;for(let i=1;i<knots.length;i++){const a=knots[i-1]!,b=knots[i]!;if(n<=b[0])return a[1]+(b[1]-a[1])*(n-a[0])/(b[0]-a[0]);}return 8.7;
}
export function originalCrystalTrailHeight(n:number){return -.064+(-2.960+.064)*Math.max(0,Math.min(1,(n-1)/97));}
const sideKnots=Array.from({length:124},(_,i)=>{const e=-51.2+61.4*i/123;return (e>=-17?56:56+Math.sin((-17-e)/7)*1.3)+(e<=-26&&e>=-32?Math.min(1,Math.max(0,(-26-e)/1.9),Math.max(0,(e+32)/.75)):0);});
export function originalCrystalSideNorth(e:number){if(!Number.isFinite(e)||e< -51.2||e>10.2)return;const t=(e+51.2)/61.4*123,i=Math.min(122,Math.floor(t));return sideKnots[i]!+(sideKnots[i+1]!-sideKnots[i]!)*(t-i);}
export function originalCrystalFloor(e:number,n:number){
 if(!Number.isFinite(e)||!Number.isFinite(n))return;
 const width=n<=-7?2:n>=-3?3.2:2+1.2*(n+7)/4,side=originalCrystalSideNorth(e);
 const main=n>=-10.5&&n<=98.9&&Math.abs(e-originalCrystalTrailEast(n))<=width;
 const quay=e>=originalCrystalTrailEast(76)+2&&e<=34&&Math.abs(n-76)<=1.8;
 const onSide=side!==undefined&&Math.abs(n-side)<=1.65;
 const h=main||onSide?originalCrystalTrailHeight(n):-Infinity;
 const q=quay?originalCrystalTrailHeight(76):-Infinity;
 const floor=Math.max(h,q);if(floor===-Infinity)return;
 return {height:floor,slope:q>=h||n<=1||n>=98?0:(-2.960+.064)/97};
}
type Grid={x0:number;n0:number;step:number;nx:number;nz:number;cells:number;rows:number[][]};
function decode(g:Grid,expected:readonly number[]){
 if(!g||JSON.stringify([g.x0,g.n0,g.step,g.nx,g.nz,g.cells])!==JSON.stringify(expected)||!Array.isArray(g.rows)||g.rows.length!==g.nz)throw Error('crystal grid identity');
 const bits=new Uint8Array(g.nx*g.nz);let cells=0;
 for(let j=0;j<g.nz;j++){
  const row=g.rows[j]!;if(!Array.isArray(row)||row.length%2)throw Error('crystal grid rows');
  let last=-1;for(let k=0;k<row.length;k+=2){const a=row[k]!,b=row[k+1]!;if(!Number.isInteger(a)||!Number.isInteger(b)||a<=last||b<a||b>=g.nx)throw Error('crystal grid range');bits.fill(1,j*g.nx+a,j*g.nx+b+1);cells+=b-a+1;last=b;}
 }
 if(cells!==g.cells)throw Error('crystal grid count');
 return (e:number,n:number)=>{const i=Math.floor((e-g.x0)/g.step+1e-8),j=Math.floor((n-g.n0)/g.step+1e-8);return i>=0&&i<g.nx&&j>=0&&j<g.nz?bits[j*g.nx+i]===1:undefined;};
}
export async function loadOriginalCrystal(signal:AbortSignal,get=async(u:string,s:AbortSignal)=>{const r=await fetch(u,{signal:s});if(!r.ok)throw Error('crystal HTTP '+r.status);return r.arrayBuffer()}){
 const {visual,support}=originalCrystalPins,bytes=await get(support.uri+'?v='+support.sha256,signal);signal.throwIfAborted();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==support.bytes||hash!==support.sha256)throw Error('crystal support pin mismatch');
 const p=JSON.parse(new TextDecoder().decode(bytes));
 if(p.schema!==1||p.authority!=='none'||JSON.stringify(p.frame)!==JSON.stringify(f)||p.sourceMainSamples!==1675)throw Error('crystal source identity');
 const coarse=decode(p.coarse,[-54,-11,.2,450,550,17577]),fine=decode(p.fine,[-2,-10.5,.05,80,100,5750]),end=decode(p.end,[5.5,95,.05,140,80,8082]);
 function at(e:number,n:number){
  const l=originalCrystalLocal(e,n),owned=fine(l.east,l.north)??end(l.east,l.north)??coarse(l.east,l.north);
  if(owned===undefined)return;
  return {floor:owned?originalCrystalFloor(l.east,l.north):undefined};
 }
 const corners=[[-91,-14],[-91,119],[91,-14],[91,119]].map(([e,n])=>originalCrystalWorld(e!,n!,0));
 const bounds={west:Math.min(...corners.map(p=>p.east)),east:Math.max(...corners.map(p=>p.east)),south:Math.min(...corners.map(p=>p.north)),north:Math.max(...corners.map(p=>p.north)),bottomH:f.height-5,topH:f.height+34};
 const chunkId=originalCrystalChunk,domainId=originalCrystalDomain;
 const surface:SupportSurfaceProvider={id:chunkId+'.floor',chunkId,domainId,instanceId:chunkId+'.span',sourceResource:support,bounds:{...bounds,bottomH:f.height-3.01,topH:f.height+.02},
 sample(e,n){const q=at(e,n)?.floor;if(!q)return null;const k=Math.hypot(1,q.slope);return {heightH:f.height+q.height,normal:[s*q.slope/k,-c*q.slope/k,1/k]};},
 walkSupport(q){const p=at(q.east,q.north);if(!p)return undefined;const h=p.floor&&f.height+p.floor.height;return h!==undefined&&q.radius<=.27&&Math.abs(q.standH-h)<=q.maxStep+1e-6?h:null;},
 blocksBody(q){const p=at(q.east,q.north);if(!p)return false;const h=p.floor&&f.height+p.floor.height;return h===undefined||q.radius>.27||q.bodyHeight>1.8+1e-8||q.standH<h-.025||q.standH+q.bodyHeight>h+2.1;}
 };
 const transform={position:[f.east,f.north,f.height] as [number,number,number],rotation:[0,0,Math.sin(f.yaw/2),Math.cos(f.yaw/2)] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
 const chunk:CompiledChunk={chunkId,domainId,bounds:{min:[bounds.west,bounds.south,bounds.bottomH],max:[bounds.east,bounds.north,bounds.topH]},
 assets:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',kind:p.id==='dynamic'?'dynamic-interactive':'fixed-static',revision:p.sha256,visual:{materialFamily:'original-crystal',lods:[{level:0,uri:p.uri,sha256:p.sha256,byteLength:p.bytes}]},collision:p.id==='span'?{uri:'source-grid://'+chunkId,supportRequired:true}:{uri:'',supportRequired:false}})),
 instances:visual.map(p=>({assetId:chunkId+'.'+p.id+'.asset',instanceId:chunkId+'.'+p.id,chunkId,domainId,transform}))};
 const registry:CompiledRegistry={schemaVersion:1,domainId,chunks:[chunk]};
 return {registry,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>(visual.map(p=>[p.uri,[p]])),sourceGridSurfaces:new Map([[chunkId,surface]])};
}
/** Only the original surveyed crystal seat may consume the authenticated monkey snapshot. */
export function originalCrystalMonkeyAtOrigin(view:ZodiacView|undefined){
 if(view?.domainId!==originalCrystalDomain)return false;
 const site=view.sites.find(s=>s.id==='monkey'),stone=view.stones.find(s=>s.id==='monkey');
 if(!site||!site.authoredArt||site.steps!==0||site.reach!==.35||stone?.phase!=='origin')return false;
 const {base,stand}=undergroundZodiacSites.monkey,b=originalCrystalFloor(base.east,base.north),s=originalCrystalFloor(stand.east,stand.north);
 if(!b||!s)return false;
 const match=(p:{east:number;north:number;height:number;layer:string}|undefined,q:{east:number;north:number;height:number})=>!!p&&p.layer===originalCrystalDomain&&Math.hypot(p.east-q.east,p.north-q.north,p.height-q.height)<.025;
 const origin=originalCrystalWorld(base.east,base.north,b.height-.025),foot=originalCrystalWorld(stand.east,stand.north,s.height);
 return match(site.origin,origin)&&match(stone.origin,origin)&&match(site.stand,foot);
}
type ArtNode={enabled:boolean;setLocalEulerAngles(x:number,y:number,z:number):unknown};
type ArtRoot={findByName(name:string):ArtNode|null};
const art=new WeakMap<ArtRoot,{handle:ArtNode;stone:ArtNode;stage?:MineGateStage;visible?:boolean}>();
export function syncOriginalCrystalArt(root:ArtRoot|undefined,stage?:MineGateStage,monkeyAtOrigin=false){
 if(!root)return false;let a=art.get(root);
 if(!a){const handle=root.findByName('crystal-gate-switch-handle'),stone=root.findByName('r30-monkey-seat/stone');if(!handle||!stone)return false;a={handle,stone};art.set(root,a);}
 const gate=stage??'closed',visible=stage==='open'&&monkeyAtOrigin===true;
 if(a.stage!==gate){a.handle.setLocalEulerAngles(0,0,(gate==='open'?1.1:gate==='ajar'?.4:-.65)*180/Math.PI);a.stage=gate;}
 if(a.visible!==visible){a.stone.enabled=visible;a.visible=visible;}
 return true;
}
