/** Bounded closed-hull transit over the existing graph and integrator.
 * Every body is tested using the admitted geometry radius. Near the one
 * selected site use actual stowed ship corridor certificates. This does
 * not authorize a station approach, gear deployment, or landing latch. */
import {Vec,Quaternion as Q,reframe,universeToLocal,vec3} from './vendor/inertialref/spatial/index.ts';
import type {FrameGraph,Vec3,Quat} from './vendor/inertialref/spatial/index.ts';
import {SYSTEM,DOCK,bodyFrame,siteFrame,systemModel,localToENH,enhToLocal} from './system.ts';
import type {ENH} from './system.ts';
import type {HullMotion} from './hull-terminal.ts';
import type {Flight,Waypoint} from './flight.ts';
import {DT} from './flight.ts';
import {ENVELOPE_SOURCE} from './planet-envelope.ts';
type Box={readonly min:ENH;readonly max:ENH};
export interface StowedCorridor {readonly site:string;readonly role:string;readonly rootENH:ENH;readonly yawRadians:number;readonly boundingRadiusM:number;readonly lowColumnClearanceM:number;readonly highBox:Box;readonly lowBox:Box;readonly sourceDigest:string;readonly meshHash:string;readonly candidateOnly:boolean;readonly mountAllowed:boolean}
export const STANDOFF_M=50000;
const finite=(p:ENH)=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const boxOK=(b:Box)=>finite(b.min)&&finite(b.max)&&b.min.every((x,i)=>x<b.max[i]);
const contains=(b:Box,p:ENH)=>p.every((x,i)=>x>=b.min[i]&&x<=b.max[i]);
function clip(a:ENH,b:ENH,box:Box):[number,number]|null{
 let l=0,r=1;for(let i=0;i<3;i++){const d=b[i]-a[i];if(Math.abs(d)<1e-12){if(a[i]<box.min[i]||a[i]>box.max[i])return null;continue;}const u=(box.min[i]-a[i])/d,v=(box.max[i]-a[i])/d;l=Math.max(l,Math.min(u,v));r=Math.min(r,Math.max(u,v));if(l>r)return null;}return [l,r];
}
function union(a:ENH,b:ENH,boxes:Box[]){let end=0;for(const [l,r] of boxes.map(x=>clip(a,b,x)).filter((x):x is [number,number]=>!!x).sort((a,b)=>a[0]-b[0])){if(l>end+1e-10)return false;end=Math.max(end,r);if(end>=1-1e-10)return true;}return false;}
function distanceToSegment(a:Vec3,b:Vec3){const d=Vec.sub(b,a),len=Vec.dot(d,d),u=len?Math.max(0,Math.min(1,-Vec.dot(a,d)/len)):0;return Vec.length(Vec.add(a,Vec.scale(d,u)));}
function attitudeOK(a:Quat,b:Quat){return [a.x,a.y,a.z,a.w].every(Number.isFinite)&&Math.abs(Math.hypot(a.x,a.y,a.z,a.w)-1)<1e-5&&2*Math.acos(Math.min(1,Math.abs(a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w)))<=Math.PI/360;}
export function createStowedTransit(g:FrameGraph,c:StowedCorridor){
 const m=systemModel(g),site=m.sites.find(s=>s.id===c.site);
 if(m.physical?.landingPolicy!=='hull-required'||!site?.bodyFixedAnchorRadius||c.candidateOnly!==true||c.mountAllowed!==false||!finite(c.rootENH)||!boxOK(c.highBox)||!boxOK(c.lowBox)||!Number.isFinite(c.boundingRadiusM)||c.boundingRadiusM<=0||c.lowColumnClearanceM<.25||
 ![c.sourceDigest,c.meshHash].every(x=>/^[a-f0-9]{64}$/.test(x))||m.planets.some(p=>p.radius!==ENVELOPE_SOURCE.radiusM||p.relief!==ENVELOPE_SOURCE.reliefM[p.id]))throw Error('invalid closed hull transit certificate');
 const frame=siteFrame(c.site),q=Q.fromAxisAngle(Vec.UNIT_Y,c.yawRadians),rad=c.boundingRadiusM+1;
 // Inscribe a square in the certified circular position tolerance. This
 // loses a little room but cannot turn square corners into false clearance.
 const d=.15/Math.sqrt(2),lo:Box={min:[c.rootENH[0]-d,c.rootENH[1]-d,c.lowBox.min[2]],max:[c.rootENH[0]+d,c.rootENH[1]+d,c.lowBox.max[2]]};
 if(!contains(c.lowBox,lo.min)||!contains(c.lowBox,lo.max))throw Error('low corridor mismatch');
 const stats={outer:0,near:0,denied:0};
 const clear=(motion:HullMotion)=>{
  const deny=()=>{stats.denied++;return false;};
  if(motion.role!==c.role||motion.start.frame!==SYSTEM||motion.end.frame!==SYSTEM||!Number.isSafeInteger(motion.tick)||motion.tick<0)return deny();
  const a=motion.start.position,b=motion.end.position;
  if(![a.x,a.y,a.z,b.x,b.y,b.z].every(Number.isFinite)||distanceToSegment(a,b)<m.starRadius+rad)return deny();
  let near=false;
  for(const p of m.planets){
   const center=(tick:number)=>universeToLocal(g.pose(SYSTEM,tick*DT),g.pose(bodyFrame(p.id),tick*DT).position);
   const aa=Vec.sub(a,center(motion.tick)),bb=Vec.sub(b,center(motion.tick+1));
   if(distanceToSegment(aa,bb)>=p.radius+(p.relief??0)+rad)continue;
   if(p.id!==site.planet)return deny();
   near=true;
   const x=reframe(g,motion.start,frame,motion.tick*DT),y=reframe(g,motion.end,frame,(motion.tick+1)*DT);
   const u=localToENH(x.position),v=localToENH(y.position);
   if(contains(c.highBox,u)&&contains(c.highBox,v))continue;
   if(!attitudeOK(x.orientation,q)||!attitudeOK(y.orientation,q)||!union(u,v,[c.highBox,lo]))return deny();
  }
  if(near)stats.near++;else stats.outer++;return true;
 };
 const pointClear=(body:string,a:Vec3,b:Vec3)=>body===site.planet&&[a,b].every(p=>[p.x,p.y,p.z].every(Number.isFinite));
 // The point witness deliberately delegates actual bounds to the mandatory
 // same-tick full hull witness. Never use this callback in a point graph.
 const wp=(f:typeof frame,p:Vec3,radius:number,speed:number,capture=false,orientation:Quat|null=null):Waypoint=>({frame:f,point:p,radius,speed,capture,orientation});
 const root=enhToLocal(c.rootENH),h=(v:number)=>Vec.add(root,vec3(0,v,0)),planet=m.planets.find(p=>p.id===site.planet)!;
 const route=(s:Flight,direction:'out'|'return'):Waypoint[]=>{
  if(s.phase!=='flight'||s.role!==c.role)throw Error('invalid hull route state');
  const ph=m.physical!;
  if(direction==='out')return [
   wp(SYSTEM,vec3(s.body.position.x,ph.planeY,s.body.position.z),100,ph.cruiseSpeed),
   wp(bodyFrame(site.planet),vec3(0,ph.planeY,0),100,ph.cruiseSpeed),
   wp(frame,h(planet.radius+20000),100,ph.approachSpeed),
   wp(frame,h((planet.relief??0)+20000),30,ph.approachSpeed),
   wp(frame,h(200),.04,100,true,q),
   wp(frame,h(30),.04,5,true,q),wp(frame,h(2),.04,1,true,q),wp(frame,h(.10),.02,.30,true,q)];
  return [wp(frame,h(2),.04,1,true,q),wp(frame,h(30),.04,5,true,q),wp(frame,h(200),.04,5,true,q),
   wp(frame,h(planet.radius+20000),100,ph.approachSpeed,q!==null,q),
   wp(bodyFrame(site.planet),vec3(0,ph.planeY,0),100,ph.cruiseSpeed),
   wp(DOCK,vec3(0,ph.planeY,0),100,ph.cruiseSpeed),wp(DOCK,vec3(0,STANDOFF_M,0),1,ph.approachSpeed,true,Q.IDENTITY)];
 };
 return Object.freeze({clear,pointClear,route,stats:()=>({...stats}),scope:'admitted body spheres + actual single-site stowed corridors, chart linear translation/shortest-arc attitude; no station hull or host'});
}
