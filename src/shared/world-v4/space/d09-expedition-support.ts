import {createRampMotion,expeditionFoldPose,type RampMotion} from './d19-ramp-motion.js';
import {D19_LANDING_GEAR_PIN,D19_LANDING_SOURCE_PINS,d19LandingProviders,type D19LandingSource} from './d19-landing-source.js';
import type {D19Transform} from './d09-dynamic-berth-source.js';
import {D19_THRESHOLD_ASSET,D19_THRESHOLD_DATUM,D19_THRESHOLD_INSTANCE,D19_THRESHOLD_REGISTRY,D19_THRESHOLD_VISUAL,createD19ThresholdSurfaces,type D19ThresholdVerified} from './d19-threshold-source.js';
/** Exact near-only expedition source, extracted conservatively around the
 * reviewed original route, never a dock grant. */
import {beginTriangleSurfaceProvider,beginTriangleObstacleProvider,createTriangleSurfaceProvider,createTriangleObstacleProvider,type SupportSurfaceProvider} from '../../../client/engine/physics/support.js';
import {d07ServiceRawFloor,type D07ServiceVerified} from './d07-service-route-support.js';
import {d09HatchBlocks,d09HatchPose,d09Ships,type D09Ship,type D09Verified} from './d09-hatch-geometry.js';
import type {D07Body} from './d07-joint-geometry.js';
type Vec=readonly [number,number,number];
type SillFace=readonly [Vec,Vec,Vec];
// Original cockpit-body source mesh plane; not an added or relocated collider.
const sillPlane=447.43995904922485;
type Pin=Readonly<{uri?:string;path?:string;bytes:number;sha256:string}>;
type MeshPin=Pin&Readonly<{vertices:number;triangles:number;sourceTriangles:number;sourceSha256:string}>;
type Placement=Readonly<{group:string;instanceId:string;assetId:string;transform:{position:Vec;rotation:readonly [number,number,number,number];scale:Vec};visual:Pin;mesh:MeshPin|null;support:boolean;dynamic:boolean}>;
export const d09ExpeditionPin={path:'assets-source/world-v4/space/d09-native-expedition/manifest.json',bytes:35748,sha256:'9cb126ff6beca0ae7e38479832a918ebff23b8cc095a4eaed3e50a0b05ac3bc2'} as const;
/** Reviewed near-only manifests, not a mount allowlist. */
export const d09ShipPins:Readonly<Record<D09Ship,Readonly<{path:string;bytes:number;sha256:string}>>>={
 interceptor:{path:'assets-source/world-v4/space/d09-native-interceptor/manifest.json',bytes:36339,sha256:'efdc05ea1ad8e41506038017824def22fb582c47b36ba4544be070ce74492ddd'},
 escort:{path:'assets-source/world-v4/space/d09-native-escort/manifest.json',bytes:35770,sha256:'d2b8501fcf6b0c2114ce55fe03d28a59b54471a21ef3500936478819a5948b8c'},
 expedition:d09ExpeditionPin,
 'transport-engineering':{path:'assets-source/world-v4/space/d09-native-transport-engineering/manifest.json',bytes:37605,sha256:'d1813b8a9ee2b0a9b472005a96bd250edda7e3bc16fa598d68e73fc5b20d9a4b'},
};
const brand:unique symbol=Symbol('exact D09 near-ship source');
export type D09ExpeditionVerified=Readonly<{[brand]:true;ship:D09Ship;centerE:number;registryDigest:string;manifestDigest:string;threshold?:D19ThresholdVerified;berth?:D19BerthRouteVerified;placements:readonly Placement[];resources:readonly Pin[];meshPins:readonly MeshPin[];route:readonly Vec[];approach:Vec;inside:Vec;surfaces:readonly SupportSurfaceProvider[];obstacles:readonly SupportSurfaceProvider[];visualDependencies:ReadonlyMap<string,readonly Pin[]>;sillFaces:readonly SillFace[]}>;
const vec=(a:unknown):a is Vec=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const hash=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export type D09ExpeditionReadOptions=Readonly<{yieldControl?:()=>Promise<void>}>;
export async function readVerifiedD09Expedition(read:(name:string)=>Promise<ArrayBuffer>,options:D09ExpeditionReadOptions={}):Promise<D09ExpeditionVerified>{
 return readVerifiedD09Ship('expedition',read,options);
}
export async function readVerifiedD09Ship(ship:D09Ship,read:(name:string)=>Promise<ArrayBuffer>,options:D09ExpeditionReadOptions={}):Promise<D09ExpeditionVerified>{
 if(!d09Ships.includes(ship))throw Error('unknown D09 ship');
 const pin=async(p:Pin)=>{const b=await read(p.path??p.uri!);if(b.byteLength!==p.bytes||await hash(b)!==p.sha256)throw Error('D09 expedition exact pin mismatch '+(p.path??p.uri));return b;};
 const json=(b:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(b));
 const m=json(await pin(d09ShipPins[ship]));
 if(m.schema!==1||m.candidateOnly!==true||m.mountAllowed!==false||m.authority!==null||m.placements.length!==22||m.meshes.length!==20||m.resources.length!==15||
   JSON.stringify(m.capsuleTube)!=='{"centerRadius":0.45,"extractionMargin":1,"minH":-6.35,"maxH":-3.65}'||!m.routeENH.every(vec)||!vec(m.approachENH)||!vec(m.insideENH))throw Error('D09 first-piece exact selection mismatch');
 const centerE=m.approachENH[0],yawlessHatch=d09HatchPose(ship,0).leaf.position;
 if(ship==='expedition'&&m.sourcePins?.registry?.sha256!==D19_THRESHOLD_REGISTRY)throw Error('D19 original registry identity mismatch');
 if(!Number.isFinite(centerE)||Math.abs(centerE-yawlessHatch[0]-.85)>1e-6||m.insideENH[0]!==centerE||
   JSON.stringify(m.groups)!==JSON.stringify(['exterior-'+ship,'corridor-'+ship,'habitat-'+ship,'cockpit-'+ship])||
   m.placements.some((p:Placement)=>!(p.instanceId.startsWith('port-'+ship+'-')||p.instanceId==='port-dock-'+ship||p.instanceId==='d09-'+ship+'-mount')))throw Error('D09 selected original ship identity mismatch '+ship);
 const placements=m.placements as Placement[],resources=m.resources as Pin[],meshPins=m.meshes as MeshPin[];
 const visualDependencies=new Map<string,readonly Pin[]>();
 const verifyVisual=async(p:Pin)=>{
  const b=await pin(p);if(!p.uri?.endsWith('.glb'))return;
  const d=new DataView(b);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==b.byteLength||d.getUint32(16,true)!==0x4e4f534a)throw Error('D09 GLB header');
  const j=json(b.slice(20,20+d.getUint32(12,true))),deps=new Map([[p.uri,p]]);
  for(const x of [...(j.images??[]),...(j.buffers??[])])if(x.uri){const u=new URL(x.uri,'https://source.invalid'+p.uri),r=u.origin==='https://source.invalid'&&!u.search&&!u.hash&&resources.find(x=>x.uri===u.pathname);if(!r)throw Error('D09 unverified GLB dependency');deps.set(r.uri!,r);}
  visualDependencies.set(p.uri,[...deps.values()]);
 };
 // Browser mobile path bounds simultaneous raw GLB/PNG buffers and yields
 // between exact resources. Server/PC keep their original verified path.
 if(options.yieldControl){for(const p of resources){await verifyVisual(p);await options.yieldControl();}}
 else await Promise.all(resources.map(verifyVisual));
 const batch=2048;
 const yieldControl=options.yieldControl;
 const build=async(kind:'floor'|'obstacle',def:Parameters<typeof beginTriangleSurfaceProvider>[0])=>{
  if(!yieldControl)return kind==='floor'?createTriangleSurfaceProvider(def):createTriangleObstacleProvider(def);
  const builder=kind==='floor'?beginTriangleSurfaceProvider(def):beginTriangleObstacleProvider(def);
  while(builder.remaining){builder.step(batch);await yieldControl();}
  return builder.finish();
 };
 const surfaces:SupportSurfaceProvider[]=[],obstacles:SupportSurfaceProvider[]=[],sillFaces:SillFace[]=[];
 for(const p of placements){
  if(!p.mesh)continue;
  const r=json(await pin(p.mesh));
  if(r.schema!==1||r.source?.sha256!==p.visual.sha256||r.placement?.instanceId!==p.instanceId||JSON.stringify(r.placement.transform)!==JSON.stringify(p.transform)||
     r.vertices.length!==p.mesh.vertices||r.triangles.length!==p.mesh.triangles||r.sourceTriangles!==p.mesh.sourceTriangles)throw Error('D09 derived source mismatch '+p.instanceId);
  const vertices=r.vertices as Vec[],triangles=r.triangles as [number,number,number][];
  if(yieldControl){
   for(let i=0;i<vertices.length;i+=batch){if(!vertices.slice(i,i+batch).every(vec))throw Error('D09 mesh indices');await yieldControl();}
   for(let i=0;i<triangles.length;i+=batch){if(triangles.slice(i,i+batch).some(t=>t.length!==3||t.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length)))throw Error('D09 mesh indices');await yieldControl();}
  }else if(!vertices.every(vec)||triangles.some(t=>t.length!==3||t.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length)))throw Error('D09 mesh indices');
  if(!triangles.length)continue;
  // The original cockpit has a narrow, zero-thickness low sill. Preserve
  // EVERY original triangle in the obstacle index. Its actual top edge
  // can also support a bounded step when the full disk has a genuine floor.
  if(p.instanceId==='port-'+ship+'-cabin-12'){
   for(let i=0;i<triangles.length;i++){const face=triangles[i]!.map(i=>vertices[i]!) as unknown as SillFace;
    if(face.every(x=>Math.abs(x[1]-sillPlane)<1e-8)&&Math.min(...face.map(x=>x[0]))<=centerE+.95&&Math.max(...face.map(x=>x[0]))>=centerE-.95)sillFaces.push(face);
    if(yieldControl&&(i+1)%batch===0)await yieldControl();
   }
   if(sillFaces.length!==74||sillFaces.some(f=>f.some(q=>q[2]<-6.22||q[2]>-5.5)))throw Error('D09 original sill exact source mismatch');
  }
  const common={domainId:'weiyang-hub',vertices,triangles};
  obstacles.push(await build('obstacle',{...common,id:p.instanceId+':obstacles'}));
  if(p.support){
   const isFloor=(t:[number,number,number])=>{
    const [a,b,c]=t.map(i=>vertices[i]!);if(![a,b,c].every(v=>v[2]>=-6.22&&v[2]<=-5.75))return false;
    const u=b.map((x,i)=>x-a[i]!),w=c.map((x,i)=>x-a[i]!);
    const n=[u[1]!*w[2]!-u[2]!*w[1]!,u[2]!*w[0]!-u[0]!*w[2]!,u[0]!*w[1]!-u[1]!*w[0]!],l=Math.hypot(...n);
    return l>1e-9&&Math.abs(n[2]!)>=Math.cos(Math.PI/6)*l;
   };
   let floor:[number,number,number][];
   if(yieldControl){floor=[];for(let i=0;i<triangles.length;i+=batch){floor.push(...triangles.slice(i,i+batch).filter(isFloor));await yieldControl();}}
   else floor=triangles.filter(isFloor);
   if(floor.length)surfaces.push(await build('floor',{...common,triangles:floor,id:p.instanceId+':floor'}));
  }
 }
 return {[brand]:true,ship,centerE,registryDigest:m.sourcePins.registry.sha256,manifestDigest:d09ShipPins[ship].sha256,placements,resources,meshPins,route:m.routeENH,approach:m.approachENH,inside:m.insideENH,surfaces,obstacles,visualDependencies,sillFaces};
}
/** Bind only the verified threshold supplement to the exact expedition
 * assembly. The base source is immutable; no other ship, authority,
 * original obstacle or dynamic leaf is changed. */
export function attachD19Threshold(v:D09ExpeditionVerified,t:D19ThresholdVerified):D09ExpeditionVerified{
 const surfaces=createD19ThresholdSurfaces(t);
 if(v?.[brand]!==true||v.ship!=='expedition'||v.centerE!==D19_THRESHOLD_DATUM[0]||v.manifestDigest!==d09ExpeditionPin.sha256||
    v.registryDigest!==D19_THRESHOLD_REGISTRY||v.threshold||surfaces.length!==2||surfaces.some((s,i)=>s.id!==D19_THRESHOLD_INSTANCE+':threshold-'+i||s.domainId!=='weiyang-hub'))throw Error('D19 selected assembly/active support mismatch');
 const placement:Placement={group:'cockpit-expedition',instanceId:D19_THRESHOLD_INSTANCE,assetId:D19_THRESHOLD_ASSET.assetId,transform:{position:[...D19_THRESHOLD_DATUM],rotation:[0,0,0,1],scale:[1,1,1]},visual:D19_THRESHOLD_VISUAL,mesh:null,support:true,dynamic:false};
 const visualDependencies=new Map(v.visualDependencies);visualDependencies.set(D19_THRESHOLD_VISUAL.uri,[D19_THRESHOLD_VISUAL]);
 return {...v,threshold:t,placements:[...v.placements,placement],resources:[...v.resources,D19_THRESHOLD_VISUAL],visualDependencies,surfaces:[...v.surfaces,...surfaces]};
}
const berthRouteBrand:unique symbol=Symbol('original D19 revised berth route');
export type D19BerthRouteVerified=Readonly<{[berthRouteBrand]:true;route:readonly Vec[];initialFold:D19Transform;foldAtTick:(tick:number)=>D19Transform}>;
export const D19_BERTH_ROUTE_PIN={path:'assets-source/world-v4/review-d6-pre/d19-expedition-berth-route-receipt.json',bytes:1088,sha256:'21702f2bfeecbd635561d42f9ad38bca468b0879e990a1950e59b3c4cb012872'} as const;
export const D19_BERTH_MOTION_PINS=[{path:'assets-source/world-v4/review-d6-pre/d19-ramp-motion-survey.json',bytes:29074,sha256:'d9ccfc5d6a4c57b5a62b5bee729f56770c4ba703efbdbe53c1f0b8f58fc39eb3'},{path:'assets-source/world-v4/review-d6-pre/d19-expedition-berth-survey.json',bytes:20770,sha256:'06d5c14cd0b88c0618b7f71b2fa81d8e9c3440c5f1d614180e01ff856c1ebbc2'}] as const;
export async function readD19BerthRoute(read:(path:string)=>Promise<ArrayBuffer>):Promise<D19BerthRouteVerified>{
 const p=D19_BERTH_ROUTE_PIN,b=await read(p.path);if(b.byteLength!==p.bytes||await hash(b)!==p.sha256)throw Error('D19 berth route exact original pin mismatch');
 const x=JSON.parse(new TextDecoder().decode(b)),r=x.routeAssemblyENH;
 if(x.role!=='expedition'||x.actualGLBSha256!=='4f173da512eebc73260664bc7f4c66aa493db3062bd627a930a2a07c1d2094ef'||x.candidateOnly!==true||x.mountAllowed!==false||x.foldedRampBypass!==true||x.foldedRampNotSupport!==true||x.continuousFixedYawSweepClear!==true||!Array.isArray(r)||r.length!==9||!r.every(vec))throw Error('D19 berth route evidence mismatch');
 const [ramps,survey]=await Promise.all(D19_BERTH_MOTION_PINS.map(async q=>{const z=await read(q.path);if(z.byteLength!==q.bytes||await hash(z)!==q.sha256)throw Error('D19 original motion source mismatch');return JSON.parse(new TextDecoder().decode(z));}));
 const sweep=survey.variant.foldSweep;if(sweep.certified!==true||sweep.requiresFreeAir!==true||sweep.unexpectedCount!==0||sweep.degrees!==30||sweep.intervals!==30)throw Error('D19 fold certificate mismatch');
 const ramp=createRampMotion(ramps.rows.find((x:RampMotion)=>x.site==='candidate-x01'&&x.role==='expedition'));
 const foldAtTick=(tick:number)=>{if(!Number.isSafeInteger(tick)||tick<0||tick>1800)throw Error('D19 invalid fold tick');return expeditionFoldPose(ramp,[64,64,25.82],1-Math.max(0,tick-1740)/60).transform;};
 return {[berthRouteBrand]:true,route:r,initialFold:foldAtTick(0),foldAtTick};
}
/** D19 actual stationary source replacement. Old visual resource remains in
 * selection manifest only for identifying the replaced root; it must not be
 * registered by a D19 dynamic presentation. No old deck floor/obstacles
 * survive in the revised source or its physical route. */
export function attachD19BerthSupport(v:D09ExpeditionVerified,landing:D19LandingSource,fold:D19Transform,route:D19BerthRouteVerified):D09ExpeditionVerified{
 if(v?.[brand]!==true||v.ship!=='expedition'||!v.threshold||v.berth||route?.[berthRouteBrand]!==true||!landing||JSON.stringify(fold)!==JSON.stringify(route.initialFold))throw Error('D19 revised berth exact folded source mismatch');
 const providers=d19LandingProviders(landing,0,fold),old=(s:SupportSurfaceProvider)=>s.id.startsWith('port-dock-expedition:');
 if(v.surfaces.filter(old).length!==1||v.obstacles.filter(old).length!==1||providers.deck.length!==2||providers.ship.length!==3)throw Error('D19 deck replacement identity mismatch');
 const [deckURI,deckBytes,deckSHA]=D19_LANDING_SOURCE_PINS[1],deckPin={uri:deckURI,bytes:deckBytes,sha256:deckSHA};
 const deck=v.placements.find(p=>p.instanceId==='port-dock-expedition');if(!deck)throw Error('D19 deck original root unavailable');
 const placements=v.placements.map(p=>p!==deck?p:{...p,assetId:'uw.space.d19-expedition-berth.dock-deck',visual:deckPin,mesh:null});
 const resources=[...v.resources,D19_LANDING_GEAR_PIN,...[D19_LANDING_SOURCE_PINS[1],D19_LANDING_SOURCE_PINS[4],D19_LANDING_SOURCE_PINS[6]].map(([uri,bytes,sha256])=>({uri,bytes,sha256}))];
 const visualDependencies=new Map(v.visualDependencies);visualDependencies.set(deckURI,[deckPin]);
 return {...v,berth:route,route:route.route,placements,resources,visualDependencies,surfaces:[...v.surfaces.filter(s=>!old(s)),providers.deck[0]!],obstacles:[...v.obstacles.filter(s=>!old(s)),providers.deck[1]!,...providers.ship]};
}
function routeDistance(v:D09ExpeditionVerified,e:number,n:number){
 let d=Infinity;for(let i=1;i<v.route.length;i++){const a=v.route[i-1]!,b=v.route[i]!,dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((e-a[0])*dx+(n-a[1])*dy)/(dx*dx+dy*dy)));d=Math.min(d,Math.hypot(e-a[0]-t*dx,n-a[1]-t*dy));}return d;
}
export function d09ExpeditionRegion(v:D09ExpeditionVerified,p:{east:number;north:number;height:number}){
 return !!v?.[brand]&&[p.east,p.north,p.height].every(Number.isFinite)&&p.height>=-6.22&&p.height<=-5.75&&p.north>=421.7&&p.east>=Math.min(256,v.centerE)-.45&&p.east<=Math.max(256,v.centerE+.92)+.58&&p.north<=449;
}
const rim=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)] as const);
// Exact maximum of a vertical triangle clipped by a disk. On this reviewed
// plane the disk becomes an E interval; extrema occur at vertices or edge
// intersections. Thus no ray sparsity, clearance magic or synthetic floor.
export function d09ExpeditionSillContact(v:D09ExpeditionVerified,e:number,n:number,radius:number){
 if(!v?.[brand]||![e,n,radius].every(Number.isFinite)||radius<.28||radius>.5)return undefined;
 const d=Math.abs(n-sillPlane);if(d>radius)return undefined;
 const reach=Math.sqrt(Math.max(0,radius*radius-d*d)),lo=e-reach,hi=e+reach;
 let top=-Infinity;
 for(const f of v.sillFaces)for(let i=0;i<3;i++){
  const a=f[i]!,b=f[(i+1)%3]!;
  if(a[0]>=lo&&a[0]<=hi)top=Math.max(top,a[2]);
  for(const x of [lo,hi])if((a[0]-x)*(b[0]-x)<0)top=Math.max(top,a[2]+(b[2]-a[2])*(x-a[0])/(b[0]-a[0]));
 }
 return Number.isFinite(top)?top:undefined;
}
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
 // A physical low threshold is a legal step only over its real edge and
 // within the unchanged step-height cap. A higher part of the same mesh
 // is still blocked. Full underlying support above was required first;
 // every obstacle triangle is checked again at the resulting actual height.
 const sill=d09ExpeditionSillContact(v,e,n,radius);
 if(sill!==undefined&&sill>top){
  if(sill-top>Math.min(.22,maxStep)+1e-6||sill-standH>Math.min(.22,maxStep)+1e-6||sill>-5.75)return null;
  top=sill;
 }
 return top;
}
export function d09ExpeditionBodyBlocked(v:D09ExpeditionVerified,hatch:D09Verified,step:number,b:D07Body){
 if(!v?.[brand]||routeDistance(v,b.east,b.north)>.45||b.radius<.28||b.radius>.5||b.bodyHeight<1.8||b.bodyHeight>1.9)return true;
 if(d09HatchBlocks(hatch,v.ship,step,b))return true;
 return v.obstacles.some(s=>b.east+b.radius>=s.bounds.west&&b.east-b.radius<=s.bounds.east&&b.north+b.radius>=s.bounds.south&&b.north-b.radius<=s.bounds.north&&!!s.blocksBody?.({east:b.east,north:b.north,standH:b.height,radius:b.radius,bodyHeight:b.bodyHeight}));
}
