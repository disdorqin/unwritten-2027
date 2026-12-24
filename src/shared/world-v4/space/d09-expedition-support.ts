/** Exact near-only expedition source, extracted conservatively around the
 * reviewed original route, never a dock grant. */
import {createTriangleSurfaceProvider,createTriangleObstacleProvider,type SupportSurfaceProvider} from '../../../client/engine/physics/support.js';
import {d07ServiceRawFloor,type D07ServiceVerified} from './d07-service-route-support.js';
import {d09HatchBlocks,type D09Verified} from './d09-hatch-geometry.js';
import type {D07Body} from './d07-joint-geometry.js';
type Vec=readonly [number,number,number];
type Pin=Readonly<{uri?:string;path?:string;bytes:number;sha256:string}>;
type MeshPin=Pin&Readonly<{vertices:number;triangles:number;sourceTriangles:number;sourceSha256:string}>;
type Placement=Readonly<{group:string;instanceId:string;assetId:string;transform:{position:Vec;rotation:readonly [number,number,number,number];scale:Vec};visual:Pin;mesh:MeshPin|null;support:boolean;dynamic:boolean}>;
export const d09ExpeditionPin={path:'assets-source/world-v4/space/d09-native-expedition/manifest.json',bytes:35748,sha256:'9cb126ff6beca0ae7e38479832a918ebff23b8cc095a4eaed3e50a0b05ac3bc2'} as const;
const brand:unique symbol=Symbol('exact D09 expedition source');
export type D09ExpeditionVerified=Readonly<{[brand]:true;placements:readonly Placement[];resources:readonly Pin[];meshPins:readonly MeshPin[];route:readonly Vec[];approach:Vec;inside:Vec;surfaces:readonly SupportSurfaceProvider[];obstacles:readonly SupportSurfaceProvider[];visualDependencies:ReadonlyMap<string,readonly Pin[]>}>;
const vec=(a:unknown):a is Vec=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const hash=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function readVerifiedD09Expedition(read:(name:string)=>Promise<ArrayBuffer>):Promise<D09ExpeditionVerified>{
 const pin=async(p:Pin)=>{const b=await read(p.path??p.uri!);if(b.byteLength!==p.bytes||await hash(b)!==p.sha256)throw Error('D09 expedition exact pin mismatch '+(p.path??p.uri));return b;};
 const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
 const m=json(await pin(d09ExpeditionPin));
 if(m.schema!==1||m.candidateOnly!==true||m.mountAllowed!==false||m.authority!==null||m.placements.length!==22||m.meshes.length!==20||m.resources.length!==15||
   JSON.stringify(m.capsuleTube)!=='{"centerRadius":0.45,"extractionMargin":1,"minH":-6.35,"maxH":-3.65}'||!m.routeENH.every(vec)||!vec(m.approachENH)||!vec(m.insideENH))throw Error('D09 first-piece exact selection mismatch');
 const placements=m.placements as Placement[],resources=m.resources as Pin[],meshPins=m.meshes as MeshPin[];
 const visualDependencies=new Map<string,readonly Pin[]>();
 await Promise.all(resources.map(async p=>{
  const b=await pin(p);if(!p.uri?.endsWith('.glb'))return;
  const d=new DataView(b);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==b.byteLength||d.getUint32(16,true)!==0x4e4f534a)throw Error('D09 GLB header');
  const j=json(b.slice(20,20+d.getUint32(12,true))),deps=new Map([[p.uri,p]]);
  for(const x of [...(j.images??[]),...(j.buffers??[])])if(x.uri){const u=new URL(x.uri,'https://source.invalid'+p.uri),r=u.origin==='https://source.invalid'&&!u.search&&!u.hash&&resources.find(x=>x.uri===u.pathname);if(!r)throw Error('D09 unverified GLB dependency');deps.set(r.uri!,r);}
  visualDependencies.set(p.uri,[...deps.values()]);
 }));
 const surfaces:SupportSurfaceProvider[]=[],obstacles:SupportSurfaceProvider[]=[];
 for(const p of placements){
  if(!p.mesh)continue;
  const r=json(await pin(p.mesh));
  if(r.schema!==1||r.source?.sha256!==p.visual.sha256||r.placement?.instanceId!==p.instanceId||JSON.stringify(r.placement.transform)!==JSON.stringify(p.transform)||
     r.vertices.length!==p.mesh.vertices||r.triangles.length!==p.mesh.triangles||r.sourceTriangles!==p.mesh.sourceTriangles)throw Error('D09 derived source mismatch '+p.instanceId);
  const vertices=r.vertices as Vec[],triangles=r.triangles as [number,number,number][];
  if(!vertices.every(vec)||triangles.some(t=>t.length!==3||t.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length)))throw Error('D09 mesh indices');
  if(!triangles.length)continue;
  const common={domainId:'weiyang-hub',vertices,triangles};
  obstacles.push(createTriangleObstacleProvider({...common,id:p.instanceId+':obstacles'}));
  if(p.support){
   const floor=triangles.filter(t=>{
    const [a,b,c]=t.map(i=>vertices[i]!);if(![a,b,c].every(v=>v[2]>=-6.22&&v[2]<=-5.75))return false;
    const u=b.map((x,i)=>x-a[i]!),w=c.map((x,i)=>x-a[i]!);
    const n=[u[1]!*w[2]!-u[2]!*w[1]!,u[2]!*w[0]!-u[0]!*w[2]!,u[0]!*w[1]!-u[1]!*w[0]!],l=Math.hypot(...n);
    return l>1e-9&&Math.abs(n[2]!)>=Math.cos(Math.PI/6)*l;
   });
   if(floor.length)surfaces.push(createTriangleSurfaceProvider({...common,triangles:floor,id:p.instanceId+':floor'}));
  }
 }
 return {[brand]:true,placements,resources,meshPins,route:m.routeENH,approach:m.approachENH,inside:m.insideENH,surfaces,obstacles,visualDependencies};
}
function routeDistance(v:D09ExpeditionVerified,e:number,n:number){
 let d=Infinity;for(let i=1;i<v.route.length;i++){const a=v.route[i-1]!,b=v.route[i]!,dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((e-a[0])*dx+(n-a[1])*dy)/(dx*dx+dy*dy)));d=Math.min(d,Math.hypot(e-a[0]-t*dx,n-a[1]-t*dy));}return d;
}
export function d09ExpeditionRegion(v:D09ExpeditionVerified,p:{east:number;north:number;height:number}){
 return !!v?.[brand]&&[p.east,p.north,p.height].every(Number.isFinite)&&p.height>=-6.22&&p.height<=-5.75&&p.north>=421.7&&p.east>=255.7&&p.east<=275.5&&p.north<=449;
}
const rim=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)] as const);
export function d09ExpeditionFloor(v:D09ExpeditionVerified,service:D07ServiceVerified,e:number,n:number,standH:number,maxStep:number,radius:number){
 if(!d09ExpeditionRegion(v,{east:e,north:n,height:standH}))return undefined;
 if(radius<.28||radius>.5||routeDistance(v,e,n)>.45)return null;
 const raw=(x:number,y:number)=>{
  let h=d07ServiceRawFloor(service,x,y);
  for(const s of v.surfaces){if(x<s.bounds.west||x>s.bounds.east||y<s.bounds.south||y>s.bounds.north)continue;const p=s.sample(x,y);if(p&&p.normal[2]>=Math.cos(Math.PI/6)&&p.heightH<=standH+maxStep+1e-6&&(h===undefined||p.heightH>h))h=p.heightH;}
  return h;
 };
 const h=raw(e,n);if(h===undefined||Math.abs(h-standH)>maxStep+1e-6)return null;
 let top=h;
 for(const [x,y] of rim){const p=raw(e+x*radius,n+y*radius);if(p===undefined||Math.abs(p-h)>.20||Math.abs(p-standH)>maxStep+1e-6)return null;top=Math.max(top,p);}
 // A finite-radius walking body steps onto the exact low apron before its
 // centre reaches the edge; otherwise the .068m authored riser blocks it.
 // Never use the rim to bridge a missing centre/rim or an unsafe step.
 for(const r of [.25,.5,.75])for(const [x,y] of rim){const p=raw(e+x*radius*r,n+y*radius*r);if(p!==undefined&&Math.abs(p-h)<=.20&&Math.abs(p-standH)<=maxStep+1e-6)top=Math.max(top,p);}
 return top;
}
export function d09ExpeditionBodyBlocked(v:D09ExpeditionVerified,hatch:D09Verified,step:number,b:D07Body){
 if(!v?.[brand]||routeDistance(v,b.east,b.north)>.45||b.radius<.28||b.radius>.5||b.bodyHeight<1.8||b.bodyHeight>1.9)return true;
 if(d09HatchBlocks(hatch,'expedition',step,b))return true;
 return v.obstacles.some(s=>b.east+b.radius>=s.bounds.west&&b.east-b.radius<=s.bounds.east&&b.north+b.radius>=s.bounds.south&&b.north-b.radius<=s.bounds.north&&!!s.blocksBody?.({east:b.east,north:b.north,standH:b.height,radius:b.radius,bodyHeight:b.bodyHeight}));
}
