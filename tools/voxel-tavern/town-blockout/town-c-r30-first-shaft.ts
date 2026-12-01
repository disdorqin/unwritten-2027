import {Group,Raycaster,Vector3} from 'three';
import type {mountWestCraterRoad} from './town-za22-crater-road';
import type {resolveUndergroundShaftRegistration} from '../../../src/presence/underground-shaft-registration';
import type {Box} from './landmark-kit';
type Point=Readonly<{east:number;north:number;height:number}>;
type Foot=Point&Readonly<{domainId:string}>;
type Registration=ReturnType<typeof resolveUndergroundShaftRegistration>;
const radius=55/30,bodyRadius=.27,bodyHeight=1.8;
const finite=(p:Point)=>[p.east,p.north,p.height].every(Number.isFinite);
const distance=(a:Point,b:Point)=>Math.hypot(a.east-b.east,a.north-b.north);
const near=(a:Point,b:Point)=>Math.abs(a.height-b.height)<=.035;
/** One physical port for the ORIGINAL first-fall mouth. The caller owns
 * the well-opening receipt; the geometry cannot grant it. Return relocation
 * is deliberately not certified here. The existing covered bowl is reused. */
export function createR30FirstShaftPort(road:ReturnType<typeof mountWestCraterRoad>,registration:Registration){
 if(registration.kind!=='ready')return;
 const {shaftFoot:shaft,winch,firstFallLanding:pool,depthLine}=registration.connection;
 const surface=road.group.getObjectByName('meteor-crater-walk-mesh'),cover=road.group.getObjectByName('meteor-crater-sealed-well');
 if(!surface||!cover||!finite(shaft)||!finite(winch)||!finite(pool))return;
 const boxes=road.group.userData.colliders as Box[]|undefined;
 if(!Array.isArray(boxes)||!boxes.length)return;
 road.group.updateWorldMatrix(true,true);
 const downward=new Vector3(0,-1,0);
 function support(p:Point){
  if(!finite(p)||!road.terrainReadyAt(p.east,p.north)||road.fenceBlocks(p.east,p.north,p.height,bodyRadius))return false;
  if(boxes!.some(b=>p.east+bodyRadius>b.min[0]&&p.east-bodyRadius<b.max[0]&&-p.north+bodyRadius>b.min[2]&&-p.north-bodyRadius<b.max[2]&&p.height+bodyHeight>b.min[1]&&p.height+.03<b.max[1]))return false;
  return [[0,0],[bodyRadius,0],[-bodyRadius,0],[0,bodyRadius],[0,-bodyRadius]].every(([dx,dn])=>{
   const e=p.east+dx,n=p.north+dn,h=road.heightAt(e,n);
   if(h===undefined||!Number.isFinite(h)||Math.abs(h-p.height)>.12)return false;
   const hit=new Raycaster(new Vector3(e,p.height+1,-n),downward,0,2).intersectObject(surface!,false)[0];
   return !!hit&&Math.abs(hit.point.y-h)<.025;
  });
 }
 const ringRadius=radius+.35;
 const approaches=Array.from({length:32},(_,i)=>{
  const a=i*Math.PI/16,east=shaft.east+ringRadius*Math.cos(a),north=shaft.north+ringRadius*Math.sin(a);
  return {east,north,height:road.heightAt(east,north)??NaN,domainId:shaft.domainId};
 }).filter(support);
 if(!approaches.length)return;
 const centerRay=new Raycaster(new Vector3(shaft.east,shaft.height+1,-shaft.north),downward,0,2);
 if(centerRay.intersectObject(surface,false).length||!centerRay.intersectObject(cover,false).some(h=>Math.abs(h.point.y-shaft.height)<.025))return;
 let open=false;
 function supportsDeparture(foot:Foot){
  if(foot.domainId!==shaft.domainId||!finite(foot)||!near(foot,shaft))return false;
  const d=distance(foot,shaft);
  return d>=radius+bodyRadius&&d<=radius+.70&&support(foot);
 }
 function supportsWinch(foot:Foot){
  return foot.domainId===shaft.domainId&&finite(foot)&&distance(foot,winch)<=winch.horizontalReach&&Math.abs(foot.height-winch.height)<=winch.verticalReach&&support(foot);
 }
 /** Guard the actual hole once the cover disappears; entry is explicit E,
  * never an unverified gravity fall or a phantom walkable floor. */
 function blocksStep(from:Point,to:Point,coverOpen=open){
  if(!coverOpen||!finite(from)||!finite(to)||Math.abs(from.height-shaft.height)>2)return false;
  const a=distance(from,shaft),b=distance(to,shaft),r=radius+bodyRadius;
  if(a<r)return b<=a; // a player on the former cover may retreat outward
  const dx=to.east-from.east,dn=to.north-from.north,d2=dx*dx+dn*dn;
  const t=d2?Math.max(0,Math.min(1,((shaft.east-from.east)*dx+(shaft.north-from.north)*dn)/d2)):0;
  return Math.hypot(from.east+t*dx-shaft.east,from.north+t*dn-shaft.north)<r-.0001;
 }
 function sync(acceptedOpen:boolean){open=acceptedOpen===true;cover!.visible=!open;}
 return {shaft,winch,pool,depthLine,approaches,ringRadius,supportsDeparture,supportsWinch,blocksStep,sync,isOpen:()=>open,dispose(){sync(false);}};
}
