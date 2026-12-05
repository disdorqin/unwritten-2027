/** D18: consume C-P03's chosen triangle data without cloning its terrain engine.
 * This adapter is geometry only. A body must use the SAME physical radius as
 * C's patch. Compact DF3 flight remains a separate, explicitly offline fixture.
 * Legacy and X01-X06 pads are not overwritten by spherical heights.
 */
import { Vec, Quaternion as Q, vec3 } from './vendor/inertialref/spatial/index.ts';
import type { Vec3, Quat } from './vendor/inertialref/spatial/index.ts';
import { directionToFace, regionForDirection } from './vendor/inertialref/universe/regions.ts';
import { getSite, PLANETS } from './system.ts';
import type { BodyId } from './system.ts';

export const C_PROFILE = {red:'red-gravel',garden:'floating-garden',silent:'silent-signal'} as const;
export type Profile=typeof C_PROFILE[BodyId];
export interface Region {face:number;level:number;i:number;j:number}
export interface PhysicalPatch {key:string;family:string;region:Region;res:number;radius:number;origin:Float64Array;heights:Float32Array;positions:Float32Array;indices:Uint16Array;bytes:number}
export interface ChosenTerrain {
  readonly planetId:Profile; readonly engine:'cosmos'; readonly mountAllowed:false;
  patch(r:Region,res?:number):PhysicalPatch;
  heightAt(patch:PhysicalPatch,u:number,v:number,ready:boolean):number|undefined;
  /** C17 v2 exact hit face, not smoothed visual vertex normals. */
  surfaceAt?(patch:PhysicalPatch,u:number,v:number,ready:boolean):{height:number;normal:readonly [number,number,number];triangle:number}|undefined;
  dispose():void;
}
export type GroundSample={body:BodyId;region:Region;patchKey:string;family:string;radius:number;radialHeight:number;bodyFixed:Vec3;orientation:Quat;normal:Vec3;slopeRadians:number};
const finite=(x:Vec3)=>Vec.isFinite3(x);
function unit(x:Vec3) {
  if(!finite(x)||Vec.length(x)<1e-12)throw Error('invalid body-fixed direction');
  return Vec.normalize(x);
}
function at(r:Region,d:Vec3):[number,number]{
  const f=directionToFace(d),n=2**r.level;
  if(f.face!==r.face)throw Error('face mismatch');
  const u=(f.u+1)*n/2-r.i,v=(f.v+1)*n/2-r.j;
  if(u< -1e-9||v< -1e-9||u>1+1e-9||v>1+1e-9)throw Error('patch mismatch');
  return [Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v))];
}
function point(p:PhysicalPatch,idx:number):Vec3 {
  return vec3(p.origin[0]!+p.positions[idx*3]!,p.origin[1]!+p.positions[idx*3+1]!,p.origin[2]!+p.positions[idx*3+2]!);
}
function actualNormal(p:PhysicalPatch,u:number,v:number,d:Vec3,h:number):Vec3 {
  const n=p.res-1,x=Math.min(n-1,Math.floor(u*n)),y=Math.min(n-1,Math.floor(v*n)),i=(y*n+x)*6;
  const hit=Vec.scale(d,p.radius+h);
  // Select the actual intersected triangle by barycentric coordinates;
  // do not estimate normal from an unrelated analytic noise function.
  for(let t=0;t<2;t++){
    const a=point(p,p.indices[i+t*3]!),b=point(p,p.indices[i+t*3+1]!),c=point(p,p.indices[i+t*3+2]!);
    const ab=Vec.sub(b,a),ac=Vec.sub(c,a),ap=Vec.sub(hit,a);
    const aa=Vec.dot(ab,ab),cc=Vec.dot(ac,ac),bc=Vec.dot(ab,ac),det=aa*cc-bc*bc;
    if(det<=0)continue;
    const x1=(cc*Vec.dot(ap,ab)-bc*Vec.dot(ap,ac))/det;
    const y1=(aa*Vec.dot(ap,ac)-bc*Vec.dot(ap,ab))/det;
    let normal=Vec.normalize(Vec.cross(ab,ac));
    if(x1>=-1e-4&&y1>=-1e-4&&x1+y1<=1+1e-4&&Math.abs(Vec.dot(ap,normal))<.005){
      if(Vec.dot(normal,d)<0)normal=Vec.negate(normal);
      return normal;
    }
  }
  throw Error('support point does not belong to emitted triangle');
}
export function bindTerrain(body:BodyId,api:ChosenTerrain,radius:number){
  if(api.engine!=='cosmos'||api.planetId!==C_PROFILE[body]||api.mountAllowed!==false)throw Error('wrong terrain provider');
  if(!Number.isFinite(radius)||radius<=0)throw Error('invalid physical radius');
  let closed=false;
  return {
    /** Call only inside the offline candidate. ready is supplied by the host
     * lease/generation gate, never inferred from visual residency. */
    sample(direction:Vec3,level:number,ready:boolean):GroundSample|undefined{
      if(closed)throw Error('terrain disposed');
      if(!ready)return undefined;
      if(!Number.isInteger(level)||level<11||level>22)return undefined;
      const d=unit(direction),region=regionForDirection(d,level);
      const p=api.patch(region,65);
      if(p.radius!==radius)throw Error('physical radius mismatch; no implicit rescale');
      const [u,v]=at(p.region,d);
      const native=api.surfaceAt?.(p,u,v,true);
      if(api.surfaceAt&&!native)return undefined;
      const h=native?.height??api.heightAt(p,u,v,true);
      if(h===undefined||!Number.isFinite(h)||p.radius+h<=0)return undefined;
      const independentlyChecked=actualNormal(p,u,v,d,h);
      const normal=native?unit(vec3(...native.normal)):independentlyChecked;
      if(native&&Vec.distance(normal,independentlyChecked)>1e-5)throw Error('C17 hit face normal mismatch');
      // Local +Y radial, +X east, +Z south. Surface slope is a separate
      // landing/clearance condition, not an orientation trick.
      const east=unit(Vec.cross(Math.abs(d.y)>.99999?Vec.UNIT_Z:Vec.UNIT_Y,d));
      const south=unit(Vec.cross(east,d));
      return {body,region,patchKey:p.key,family:p.family,radius:p.radius,radialHeight:h,bodyFixed:Vec.scale(d,p.radius+h),orientation:Q.fromBasis(east,d,south),normal,slopeRadians:Math.acos(Math.max(-1,Math.min(1,Vec.dot(d,normal))))};
    },
    dispose(){if(!closed){closed=true;api.dispose();}}
  };
}
export type Clearance={patchKey:string;body:BodyId;clear:boolean;generation:number};
/** Only produces a proposed geometric landing target. It cannot mutate
 * Flight.phase, old site anchors, domain ownership, or reward/authority. */
export function proposeLanding(sample:GroundSample,clearance:Clearance,expectedGeneration:number){
  if(!clearance.clear||clearance.patchKey!==sample.patchKey||clearance.body!==sample.body||clearance.generation!==expectedGeneration||sample.slopeRadians>Math.PI/12)throw Error('landing support/clearance not certified');
  return {frame:'body-fixed',body:sample.body,position:sample.bodyFixed,orientation:sample.orientation,patchKey:sample.patchKey,generation:expectedGeneration,authority:null,mountAllowed:false} as const;
}
export function fixedSitePolicy(id:string){
  const s=getSite(id),compact=PLANETS.find(p=>p.id===s.planet)!;
  return {id:s.id,kind:s.kind,body:s.planet,entry:s.entry,return:s.return,oldOrigin:s.origin,compactRadius:compact.radius,sphereReplacementAllowed:false} as const;
}
