/** Original first-fall art and accepted clock binding, not a new fall
 * authority, avatar movement, or ordinary walkable water surface. */
import {Entity,Quat,Vec3} from 'playcanvas';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalFirstShaftManifestPin=Object.freeze({uri:'/models/world-v4/legacy/original-first-shaft-r1/manifest.json',sha256:'9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396'});
type Point={east:number;north:number;height:number};
export interface OriginalFirstShaftManifest{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';
 geometry:{shaft:Point&{domainId:string};winch:Point&{domainId:string;horizontalReach:number;verticalReach:number};pool:Point&{domainId:string};depthLine:number;ringRadius:number;approaches:(Point&{domainId:string})[];roofY:number;bed:{zone:string;floor:number;waterDepth:number}};
 assets:(VerifiedVisualPin&{id:string;bounds:import('../../../shared/world-v4/schema').Bounds})[];sourceClock:{uri:string;sha256:string;bytes:number;count:number};
}
export async function verifyOriginalFirstShaftManifest(bytes:ArrayBuffer):Promise<OriginalFirstShaftManifest>{
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(sha!==originalFirstShaftManifestPin.sha256)throw Error('original first shaft manifest mismatch');
 const m=JSON.parse(new TextDecoder().decode(bytes)) as OriginalFirstShaftManifest;
 if(m.schemaVersion!==1||m.candidateOnly!==true||m.mountAllowed!==false||m.entryAllowed!==false||m.authority!=='none'||m.assets.map(a=>a.id).join(',')!=='sealed-cover,winch,first-bore-cage,pool-rail-wreck')throw Error('unreviewed first shaft selection');
 return m;
}
export function originalFirstShaftPose(g:OriginalFirstShaftManifest['geometry'],first:boolean,progress:number){
 if(typeof first!=='boolean'||!Number.isFinite(progress)||progress<0||progress>1)throw Error('invalid first shaft clock');
 const t=progress,a=g.shaft,b=g.pool;
 const position=new Vec3(a.east+(b.east-a.east)*t,a.height+(g.roofY-a.height)*t,-(a.north+(b.north-a.north)*t));
 const sway=first?Math.sin(t*44)*Math.min(.055,t*.08):Math.sin(t*17)*.012;
 const lower=position.clone().add(new Vec3(-Math.sin(sway)*2.52,Math.cos(sway)*2.52,0)),top=new Vec3(a.east,a.height+2.75,-a.north);
 const delta=top.clone().sub(lower),length=delta.length(),physicalRope=length>.035&&top.y>lower.y;
 const v=delta.clone().normalize(),q=new Quat(v.z,0,-v.x,1+v.y).normalize();
 return {position,sway,ropeVisible:physicalRope&&(!first||t<.68),ropePosition:lower.clone().add(delta.clone().mulScalar(.5)),ropeRotation:q,ropeScale:new Vec3(.075,length,.075),visible:t<1,blackout:first&&t>=.88,lampIntensity:first&&t>.66?9*(.35+.65*Math.abs(Math.sin(t*145))):9,eye:{east:position.x,north:-position.z,height:position.y+1.59}};
}
/** Caller owns an accepted snapshot. No timer, no teleport and no grant. */
export function bindOriginalFirstShaftVisual(entity:Pick<Entity,'findByName'>,g:OriginalFirstShaftManifest['geometry']){
 const need=(name:string)=>{const e=entity.findByName(name) as Entity|null;if(!e)throw Error('original first shaft node absent '+name);return e};
 const cover=need('meteor-crater-sealed-well'),root=need('r30-registered-lift-presentation'),lining=need('r30-bore-rock-timber'),cage=need('r30-moving-wood-iron-cage'),rope=need('r30-cage-suspension-rope'),lampNode=need('r30-cage-emergency-lamp'),doors=[need('r30-cage-door/left'),need('r30-cage-door/right')];
 const lamps=lampNode.findComponents('light');if(lamps.length!==1)throw Error('original first shaft light absent or ambiguous');const lamp=lamps[0].entity as Entity;
 if(!lamp.light)throw Error('original first shaft light absent');const baseIntensity=lamp.light.intensity;
 const showIdle=(coverOpen:boolean)=>{cover.enabled=!coverOpen;root.enabled=coverOpen;lining.enabled=true;cage.enabled=false;rope.enabled=false;lamp.enabled=false};
 const apply=(first:boolean,progress:number)=>{
  const p=originalFirstShaftPose(g,first,progress);
  cover.enabled=false;root.enabled=p.visible;lining.enabled=true;cage.enabled=true;
  cage.setLocalPosition(p.position);cage.setLocalEulerAngles(0,0,p.sway*180/Math.PI);
  for(const d of doors)d.setLocalEulerAngles(0,0,0);
  rope.enabled=p.ropeVisible;
  if(p.ropeVisible){rope.setLocalPosition(p.ropePosition);rope.setLocalRotation(p.ropeRotation);rope.setLocalScale(p.ropeScale)}
  lamp.enabled=p.visible;lamp.light!.intensity=baseIntensity*p.lampIntensity/9;
  return p;
 };
 showIdle(false);
 return {cover,root,lining,cage,rope,lamp,doors,baseIntensity,showIdle,apply,updateAccepted(state:{coverOpen:boolean;ride?:{first:boolean;departedAt:number;travelMs:25000}},now:number){
  if(typeof state.coverOpen!=='boolean'||!Number.isFinite(now))throw Error('invalid first shaft accepted snapshot');
  if(!state.ride){showIdle(state.coverOpen);return}
  if(!state.coverOpen||state.ride.travelMs!==25000||!Number.isFinite(state.ride.departedAt))throw Error('invalid first shaft accepted ride');
  return apply(state.ride.first,Math.max(0,Math.min(1,(now-state.ride.departedAt)/25000)));
 }};
}
