/** Pure component transforms of the reviewed original gear boxes.
 * The same decoded GLB face groups are used at both endpoints. This is
 * not a renderer, support registry, host, or load-bearing simulation. */
export type V=readonly [number,number,number];
export type Bounds=Readonly<{min:V;max:V}>;
export interface LegMotion {readonly foot:number;readonly travelM:number;readonly deployed:readonly Bounds[];readonly stowed:readonly Bounds[];readonly swept:readonly Bounds[]}
export interface GearMotion {readonly role:string;readonly assetId:string;readonly sha256:string;readonly legs:readonly LegMotion[];readonly certified:boolean}
const EPS=1e-8;
const same=(a:number,b:number)=>Math.abs(a-b)<EPS;
const finite=(v:V)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function checked(b:Bounds){if(!finite(b.min)||!finite(b.max)||b.min.some((x,i)=>x>=b.max[i]))throw Error('invalid gear component box');return b;}
function clone(b:Bounds):Bounds{return Object.freeze({min:Object.freeze([...b.min]) as V,max:Object.freeze([...b.max]) as V});}
export function createGearMotion(source:GearMotion){
 if(!source.certified||!/^uw\.space\.d19-landing-kit\./.test(source.assetId)||!['interceptor','escort','expedition','transport-engineering'].includes(source.role)||source.assetId!=='uw.space.d19-landing-kit.'+source.role||!/^([a-f0-9]{64})$/.test(source.sha256)||source.legs.length!==4)throw Error('invalid gear source');
 const legs=source.legs.map((l,i)=>{
  if(l.foot!==i||!Number.isFinite(l.travelM)||l.travelM<=0||l.deployed.length!==4||l.stowed.length!==4||l.swept.length!==4)throw Error('invalid leg motion');
  for(let j=0;j<4;j++){
   const a=checked(l.deployed[j]),b=checked(l.stowed[j]),c=checked(l.swept[j]);
   for(let k=0;k<3;k++){
    const deltaMin=k===2&&j!==2?l.travelM:0,deltaMax=k===2&&(j===0||j===3)?l.travelM:0;
    if(!same(a.min[k]+deltaMin,b.min[k])||!same(a.max[k]+deltaMax,b.max[k])||
     !same(c.min[k],Math.min(a.min[k],b.min[k]))||!same(c.max[k],Math.max(a.max[k],b.max[k])))throw Error('gear sweep mismatch');
   }
  }
  return Object.freeze({foot:i,travelM:l.travelM,deployed:Object.freeze(l.deployed.map(clone)),stowed:Object.freeze(l.stowed.map(clone)),swept:Object.freeze(l.swept.map(clone))});
 });
 return Object.freeze({role:source.role,assetId:source.assetId,sha256:source.sha256,legs:Object.freeze(legs)});
}
export type GearCatalog=ReturnType<typeof createGearMotion>;
/** Deployment fraction: 0 compressed externally, 1 fully extended.
 * Linear H translation/scale about original component centre. All motion
 * is contained in the continuous reviewed sweep boxes. A host should apply
 * matching V/S transforms atomically; only final state has foot contact. */
export function gearPose(c:GearCatalog,fraction:number){
 if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('invalid gear fraction');
 return c.legs.flatMap(l=>l.deployed.map((d,j)=>{
  const s=l.stowed[j],box={min:d.min.map((x,i)=>s.min[i]+fraction*(x-s.min[i])) as unknown as V,max:d.max.map((x,i)=>s.max[i]+fraction*(x-s.max[i])) as unknown as V};
  const scale=box.min.map((x,i)=>(box.max[i]-x)/(d.max[i]-d.min[i])) as unknown as V;
  const translation=box.min.map((x,i)=>x-d.min[i]*scale[i]) as unknown as V;
  return {componentId:l.foot*4+j,faceStart:(l.foot*4+j)*12,faceCount:12,box,transform:{position:translation,rotation:[0,0,0,1] as const,scale},contactCandidate:fraction===1&&j===0};
 }));
}
export interface GearOperationInput {readonly tick:number;readonly startTick:number;readonly durationTicks:number;readonly direction:'deploy'|'retract';readonly stationaryAtCertifiedStance:boolean;readonly hatchClosed:boolean;readonly rampRetracted:boolean;readonly occupantsClear:boolean}
/** Host-supplied condition fixture; no state mutation or permission. */
export function gearOperationPose(c:GearCatalog,r:GearOperationInput){
 if(!Number.isSafeInteger(r.tick)||!Number.isSafeInteger(r.startTick)||!Number.isSafeInteger(r.durationTicks)||r.startTick<0||r.tick<r.startTick||r.durationTicks<20||r.durationTicks>1200||!['deploy','retract'].includes(r.direction)||![r.stationaryAtCertifiedStance,r.hatchClosed,r.rampRetracted,r.occupantsClear].every(x=>x===true))throw Error('unsafe gear operation');
 const t=Math.min(1,(r.tick-r.startTick)/r.durationTicks),fraction=r.direction==='deploy'?t:1-t;
 return Object.freeze({fraction,complete:t===1,components:gearPose(c,fraction),requiresAuthority:true as const,mountAllowed:false as const});
}
