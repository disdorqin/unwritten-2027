/** D18/D19 physical-scale vertical slice.
 * Same Flight/FrameGraph as DF3, actual C17 triangle terrain at 500 km
 * radius, no legacy or X01-X06 replacement and no additional runtime.
 * Near-surface proof covers a point spacecraft and a small walking chart;
 * hull/POI/water/other-player clearance remains an AB host obligation.
 */
import { Vec, Quaternion as Q, vec3 } from './vendor/inertialref/spatial/index.ts';
import type { Vec3 } from './vendor/inertialref/spatial/index.ts';
import { directionToFace } from './vendor/inertialref/universe/regions.ts';
import { bindTerrain } from './terrain-bridge.ts';
import type { ChosenTerrain,PhysicalPatch,GroundSample } from './terrain-bridge.ts';
import { createSystem,PLANETS } from './system.ts';
import type { BodyId,PlanetModel,FlightSite,SystemModel,ENH } from './system.ts';
import type { SurfaceProvider } from './flight.ts';
const R=500000,LEVEL=12,RES=65,CELLS=RES-1,GRID=2**LEVEL*CELLS;
const G=6.6743e-11;
const density={red:3500,garden:5000,silent:3000} as const;
const relief={red:17000,garden:9000,silent:7000} as const; // conservative offline envelope, not measured global maximum
const orbit={red:5e6,garden:8e6,silent:12e6} as const;
export const PHYSICAL_REV='uw-c17-500km-survey-v1';
export const PHYSICAL_PLANETS:readonly PlanetModel[]=PLANETS.map(p=>({id:p.id,radius:R,mu:G*(4*Math.PI/3)*R**3*density[p.id],orbit:orbit[p.id],period:60000,relief:relief[p.id]}));
const vertex=(p:PhysicalPatch,i:number)=>vec3(p.origin[0]!+p.positions[i*3]!,p.origin[1]!+p.positions[i*3+1]!,p.origin[2]!+p.positions[i*3+2]!);
function segmentHit(a:Vec3,d:Vec3,v0:Vec3,v1:Vec3,v2:Vec3):number|undefined{
 const e1=Vec.sub(v1,v0),e2=Vec.sub(v2,v0),p=Vec.cross(d,e2),det=Vec.dot(e1,p);
 if(Math.abs(det)<1e-12)return undefined;
 const q=Vec.sub(a,v0),u=Vec.dot(q,p)/det;
 if(u< -1e-7||u>1+1e-7)return undefined;
 const r=Vec.cross(q,e1),v=Vec.dot(d,r)/det;
 if(v< -1e-7||u+v>1+1e-7)return undefined;
 const t=Vec.dot(e2,r)/det;
 return t>=-1e-8&&t<=1+1e-8?t:undefined;
}
/** A segment on one cube face projects to a straight segment in the
 * face chart. Enumerating the covered cell rectangle is conservative;
 * exact triangle intersection decides contact. Never infer support
 * from the visual proxy or from the nominal sphere. */
function intersectsTerrain(api:ChosenTerrain,a:Vec3,b:Vec3){
 const af=directionToFace(a),bf=directionToFace(b);
 if(af.face!==4||bf.face!==4)return true; // bounded +Z survey scope only
 const toGrid=(x:number)=>(x+1)*GRID/2;
 const x0=Math.max(0,Math.floor(Math.min(toGrid(af.u),toGrid(bf.u)))-1);
 const x1=Math.min(GRID-1,Math.floor(Math.max(toGrid(af.u),toGrid(bf.u)))+1);
 const y0=Math.max(0,Math.floor(Math.min(toGrid(af.v),toGrid(bf.v)))-1);
 const y1=Math.min(GRID-1,Math.floor(Math.max(toGrid(af.v),toGrid(bf.v)))+1);
 if((x1-x0+1)*(y1-y0+1)>4096)return true; // fail closed; no unbounded synchronous generation
 const d=Vec.sub(b,a),length=Vec.length(d);
 if(length<1e-9)return false;
 const patches=new Map<string,PhysicalPatch>();
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const i=Math.floor(x/CELLS),j=Math.floor(y/CELLS),key=i+'/'+j;
   let p=patches.get(key);
   if(!p){p=api.patch({face:4,level:LEVEL,i,j},RES);if(p.radius!==R)return true;patches.set(key,p);}
   const offset=((y%CELLS)*CELLS+x%CELLS)*6;
   for(let k=0;k<2;k++){
     const t=segmentHit(a,d,vertex(p,p.indices[offset+k*3]!),vertex(p,p.indices[offset+k*3+1]!),vertex(p,p.indices[offset+k*3+2]!));
     // Allow only endpoint contact within 2 mm (launch from or latch to
     // the support face). A genuine interior intersection is rejected.
     if(t!==undefined&&t*length>.002&&(1-t)*length>.002)return true;
   }
 }
 return false;
}
export function createPhysicalExpedition(body:BodyId,api:ChosenTerrain){
 if(!api.surfaceAt)throw Error('C17 native exact surfaceAt required');
 const bridge=bindTerrain(body,api,R);
 // Fixed deterministic chart survey. This is a new open-sphere survey
 // site, not a replacement of any existing terrain/POI domain.
 const samples:GroundSample[]=[];
 for(const e of [-600,-300,0,300,600])for(const n of [-600,-300,0,300,600]){
   const s=bridge.sample(vec3(e/R,n/R,1),LEVEL,true);
   if(s&&s.slopeRadians<=Math.PI/12&&Math.abs(s.radialHeight)<(relief[body]-1000))samples.push(s);
 }
 samples.sort((a,b)=>a.slopeRadians-b.slopeRadians);
 const ground=samples[0];if(!ground){bridge.dispose();throw Error('no geometrically suitable survey point');}
 const direction=Vec.normalize(ground.bodyFixed),base=Vec.scale(direction,R);
 const east=Q.rotate(ground.orientation,Vec.UNIT_X),up=Q.rotate(ground.orientation,Vec.UNIT_Y),south=Q.rotate(ground.orientation,Vec.UNIT_Z);
 const entry=[64,64,ground.radialHeight] as const;
 const site:FlightSite={id:'sphere-survey-'+body,planet:body,entry,return:entry,lat:Math.asin(direction.y),lon:Math.atan2(direction.z,direction.x)};
 let queries=0,segmentChecks=0,segmentRejects=0;
 const local=(e:number,n:number,h:number)=>Vec.add(base,Vec.add(Vec.scale(east,e-64),Vec.add(Vec.scale(south,64-n),Vec.scale(up,h))));
 function sample(e:number,n:number):{height:number;revision:string}|null{
   if(!Number.isFinite(e)||!Number.isFinite(n)||Math.hypot(e-64,n-64)>4)return null;
   // Intersect the actual triangle plane with local vertical. Iterate
   // the radial lookup to select the triangle containing that point.
   let h=entry[2];
   for(let i=0;i<5;i++){
     const s=bridge.sample(local(e,n,h),LEVEL,true);queries++;
     if(!s||s.slopeRadians>Math.PI/12)return null;
     const den=Vec.dot(s.normal,up);if(den<.95)return null;
     const next=Vec.dot(s.normal,Vec.sub(s.bodyFixed,local(e,n,0)))/den;
     if(Math.abs(next-h)<.0005)return {height:next,revision:s.patchKey};
     h=next;
   }
   return null;
 }
 function pointClear(p:Vec3){
   if(Vec.distance(Vec.normalize(p),direction)*R>400)return false;
   const s=bridge.sample(p,LEVEL,true);queries++;
   return !!s&&Vec.length(p)>=R+s.radialHeight-.002;
 }
 const model:SystemModel={revision:PHYSICAL_REV,starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites:[site],
   physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,segmentClear:(id,a,b)=>{
     segmentChecks++;
     const ok=id===body&&pointClear(a)&&pointClear(b)&&!intersectsTerrain(api,a,b);
     if(!ok)segmentRejects++;
     return ok;
   }}};
 const graph=createSystem(model);
 // Caller is responsible for a real, generation-bound obstacle/water/hull
 // clearance decision. Test-only empty survey chart does not approve POIs.
 function surface(clearance:(e:number,n:number,h:number,revision:string)=>boolean):SurfaceProvider{
   return {sample:(id,e,n)=>{
     if(id!==site.id)return null;
     const z=sample(e,n);return z?{...z,clear:clearance(e,n,z.height,z.revision)}:null;
   },walk:(id,from,to)=>{
     if(id!==site.id)return false;
     const length=Math.hypot(to[0]-from[0],to[1]-from[1]);
     const count=Math.max(1,Math.ceil(length/.05));
     let last=from[2];
     for(let k=1;k<=count;k++){
       const f=k/count,e=from[0]+(to[0]-from[0])*f,n=from[1]+(to[1]-from[1])*f,z=sample(e,n);
       if(!z||!clearance(e,n,z.height,z.revision)||Math.abs(z.height-last)>.18)return false;
       last=z.height;
     }
     return Math.abs(last-to[2])<.02;
   }};
 }
 return {graph,model,site,ground,surface,
   metrics:()=>({queries,segmentChecks,segmentRejects}),dispose:()=>bridge.dispose()};
}
