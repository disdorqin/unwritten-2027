/** Reviewed first-well geometry, not a transport owner. The old service must
 * supply accepted cover state and decide actual entry. Do not stack the west
 * terrain S lease with another owner of the same cut ground. */
import {createTriangleSurfaceProvider,type SupportIndex,type SupportSurfaceProvider} from './support';
type Point={east:number;north:number;height:number};
type Foot=Point&{domainId:string};
type P=readonly [number,number,number];
type Scope={west:number;east:number;south:number;north:number};
type Mesh={vertices:P[];triangles:P[]};
export const originalFirstShaftSupportPin=Object.freeze({uri:'/models/world-v4/legacy/original-first-shaft-r1/support-r1.json',sha256:'efa799edbafc0899787cad87e47c64457711cd59de2fbde18494f4f896d6ce34',bytes:780775});
export interface OriginalFirstShaftSupport{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';manifestSha256:string;sourcePins:{id:string;sha256:string}[];
 scope:Scope;bedScope:Scope;geometry:{shaft:Foot;winch:Foot&{horizontalReach:number;verticalReach:number};pool:Foot;depthLine:number;ringRadius:number;approaches:Foot[];bed:{floor:number;waterDepth:number}};
 lip:Point;boxes:{min:P;max:P}[];ground:Mesh;cover:Mesh;bed:Mesh;
}
export async function verifyOriginalFirstShaftSupport(bytes:ArrayBuffer):Promise<OriginalFirstShaftSupport>{
 if(bytes.byteLength!==originalFirstShaftSupportPin.bytes)throw Error('original first shaft S size mismatch');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==originalFirstShaftSupportPin.sha256)throw Error('original first shaft S hash mismatch');
 return JSON.parse(new TextDecoder().decode(bytes));
}
const finite=(p:Point)=>[p.east,p.north,p.height].every(Number.isFinite);
const distance=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north);
const within=(s:Scope,e:number,n:number)=>e>=s.west&&e<=s.east&&n>=s.south&&n<=s.north;
const radius=55/30,bodyRadius=.27,bodyHeight=1.8;
/** Restore-only callers need the two bed triangles, not the thousands in the west lip and cover. */
export function originalFirstBedSurface(raw:OriginalFirstShaftSupport,chunkId:string):SupportSurfaceProvider{
 const bed=createTriangleSurfaceProvider({id:'original-first-bed:'+chunkId,domainId:'underground/mine',...raw.bed});
 return {...bed,chunkId,bounds:{...bed.bounds,...raw.bedScope},sample:(e,n)=>within(raw.bedScope,e,n)?bed.sample(e,n):null};
}
export function originalWellBody(p:Pick<OriginalFirstShaftSupport,'lip'|'boxes'>,e:number,n:number,h:number,r:number,bh:number){
  const lip=p.lip;
  if(h<lip.height+2.02&&Math.abs(e-lip.east-1)<.08+r&&Math.abs(Math.abs(n-lip.north)-3.25)<1.18+r)return true;
  return p.boxes.some(b=>e+r>b.min[0]&&e-r<b.max[0]&&-n+r>b.min[2]&&-n-r<b.max[2]&&h+bh>b.min[1]&&h+.03<b.max[1]);
 }
export function originalWellRim(shaft:Point,from:Point,to:Point,coverOpen:boolean){
  if(!coverOpen||!finite(from)||!finite(to)||Math.abs(from.height-shaft.height)>2)return false;
  const a=distance(from,shaft),b=distance(to,shaft),r=radius+bodyRadius;
  if(a<r)return b<=a;
  const dx=to.east-from.east,dn=to.north-from.north,d2=dx*dx+dn*dn;
  const t=d2?Math.max(0,Math.min(1,((shaft.east-from.east)*dx+(shaft.north-from.north)*dn)/d2)):0;
  return Math.hypot(from.east+t*dx-shaft.east,from.north+t*dn-shaft.north)<r-.0001;
 }
export function createOriginalFirstShaftSupport(raw:OriginalFirstShaftSupport,chunkId:string){
 if(raw.schemaVersion!==1||raw.candidateOnly!==true||raw.mountAllowed!==false||raw.entryAllowed!==false||raw.authority!=='none'||raw.manifestSha256!=='9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396')throw Error('unreviewed first shaft support');
 const p=structuredClone(raw),{shaft,winch,pool,depthLine,ringRadius,approaches}=p.geometry;
 const ground=createTriangleSurfaceProvider({id:'original-first-ground:'+chunkId,domainId:'west',...p.ground});
 const cover=createTriangleSurfaceProvider({id:'original-first-cover:'+chunkId,domainId:'west',...p.cover});
 const bed=originalFirstBedSurface(p,chunkId);
 let open=false;
 const blocked=(e:number,n:number,h:number,r:number,bh:number)=>originalWellBody(p,e,n,h,r,bh);
 function supports(f:Point){
  if(!finite(f)||!within(p.scope,f.east,f.north)||blocked(f.east,f.north,f.height,bodyRadius,bodyHeight))return false;
  return [[0,0],[bodyRadius,0],[-bodyRadius,0],[0,bodyRadius],[0,-bodyRadius]].every(([dx,dn])=>{
   const e=f.east+dx,n=f.north+dn,h=within(p.scope,e,n)?ground.sample(e,n):null;
   return !!h&&Math.abs(h.heightH-f.height)<=.12;
  });
 }
 function supportsDeparture(f:Foot){
  if(f.domainId!==shaft.domainId||!finite(f)||Math.abs(f.height-shaft.height)>.035)return false;
  const d=distance(f,shaft);return d>=radius+bodyRadius&&d<=radius+.70&&supports(f);
 }
 function supportsWinch(f:Foot){return f.domainId===winch.domainId&&finite(f)&&distance(f,winch)<=winch.horizontalReach&&Math.abs(f.height-winch.height)<=winch.verticalReach&&supports(f)}
 const blocksStep=(from:Point,to:Point,coverOpen=open)=>originalWellRim(shaft,from,to,coverOpen);
 function isFirstFallPool(f:Point){
  if(!finite(f)||Math.hypot(f.east-pool.east,f.north-pool.north,f.height-pool.height)>.025)return false;
  const h=bed.sample(f.east,f.north);
  return !!h&&p.geometry.bed.waterDepth>0&&Math.abs(h.heightH+p.geometry.bed.waterDepth-f.height)<.025;
 }
 function isDepthLineCrossing(f:Point,direction:'down'|'up'){
  if(direction!=='down'||!finite(f)||Math.abs(f.height-depthLine)>.025)return false;
  const dx=pool.east-shaft.east,dn=pool.north-shaft.north,t=Math.max(0,Math.min(1,((f.east-shaft.east)*dx+(f.north-shaft.north)*dn)/(dx*dx+dn*dn)));
  return Math.hypot(f.east-shaft.east-dx*t,f.north-shaft.north-dn*t)<=ringRadius+.35;
 }
 const providers:SupportSurfaceProvider[]=[
  {...ground,chunkId,bounds:{...ground.bounds,...p.scope},sample:(e,n)=>within(p.scope,e,n)?ground.sample(e,n):null,blocksBody:q=>within(p.scope,q.east,q.north)&&blocked(q.east,q.north,q.standH,q.radius,q.bodyHeight)},
  {...cover,chunkId,sample:(e,n)=>open?null:cover.sample(e,n)},
  bed,
 ];
 return {shaft,winch,pool,depthLine,ringRadius,approaches,supportsDeparture,supportsWinch,blocksStep,isFirstFallPool,isDepthLineCrossing,providers,syncAcceptedCover(accepted:boolean){open=accepted===true},lease(index:SupportIndex){
  const releases:(()=>void)[]=[];try{for(const provider of providers)releases.push(index.registerSurface(provider))}catch(e){for(const release of releases.reverse())release();throw e}
  let active=true;return ()=>{if(!active)return;active=false;for(const release of releases.reverse())release()};
 }};
}
