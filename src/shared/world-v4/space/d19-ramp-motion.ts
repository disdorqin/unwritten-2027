/** Source-bound, externally compressed ramp pose. Uses the existing
 * exact V/S geometry and its actual swept witness. No host, collision
 * provider, latch, or traversal permission. */
import type {V} from './d19-gear-motion.js';
type Q=readonly [number,number,number,number];
interface Transform {readonly position:V;readonly rotation:Q;readonly scale:V}
export interface RampMotion {readonly site:string;readonly role:string;readonly yawRadians:number;readonly fractionMin:number;readonly pivotENH:V;readonly deployedTransform:Transform;readonly contractedTransform:Transform;readonly certified:boolean;readonly unexpectedContacts:object}
const finite=(v:V)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const same=(a:number,b:number)=>Math.abs(a-b)<1e-8;
const freezeTransform=(t:Transform)=>Object.freeze({position:Object.freeze([...t.position]) as V,rotation:Object.freeze([...t.rotation]) as Q,scale:Object.freeze([...t.scale]) as V});
export function createRampMotion(r:RampMotion){
 const a=r.deployedTransform,b=r.contractedTransform,rotate=r.site==='candidate-x02'&&['expedition','transport-engineering'].includes(r.role),expected=rotate?[0,0,1,0]:[0,0,0,1];
 if(!r.certified||Object.keys(r.unexpectedContacts).length||!/^candidate-x0[1-6]$/.test(r.site)||!['interceptor','escort','expedition','transport-engineering'].includes(r.role)||r.yawRadians!==(rotate?Math.PI:0)||r.fractionMin!==.06||
 !finite(r.pivotENH)||![a,b].every(t=>finite(t.position)&&finite(t.scale)&&t.scale.every(x=>x>0)&&t.rotation.length===4&&t.rotation.every((x,i)=>x===expected[i])))throw Error('invalid ramp source');
 const sign=rotate?-1:1,pivot=[a.position[0],a.position[1]+sign*a.scale[1],a.position[2]+a.scale[2]];
 if(!r.pivotENH.every((x,i)=>same(x,pivot[i]))||!b.scale.every((x,i)=>same(x,a.scale[i]*(i===0?1:r.fractionMin)))||!b.position.every((x,i)=>same(x,pivot[i]+(a.position[i]-pivot[i])*(i===0?1:r.fractionMin))))throw Error('ramp pivot or compressed pose mismatch');
 return Object.freeze({...r,pivotENH:Object.freeze([...r.pivotENH]) as V,deployedTransform:freezeTransform(a),contractedTransform:freezeTransform(b)});
}
export type RampCatalog=ReturnType<typeof createRampMotion>;
export function rampPose(c:RampCatalog,fraction:number){
 if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('invalid ramp fraction');
 const a=c.deployedTransform,p=c.pivotENH,k=c.fractionMin+(1-c.fractionMin)*fraction;
 return Object.freeze({transform:freezeTransform({position:a.position.map((x,i)=>p[i]+(x-p[i])*(i===0?1:k)) as unknown as V,rotation:a.rotation,scale:a.scale.map((x,i)=>x*(i===0?1:k)) as unknown as V}),
  contracted:fraction===0,deployed:fraction===1,walkableCandidate:fraction===1,mountAllowed:false as const});
}
/** The independently swept X01 expedition hinge arc, in ship-local ENH.
 * Not a generic fold permission for the other ships or landing kits. */
export function expeditionFoldPose(c:RampCatalog,root:V,fraction:number){
 if(c.site!=='candidate-x01'||c.role!=='expedition'||c.yawRadians!==0||!finite(root)||!Number.isFinite(fraction)||fraction<0||fraction>1)throw Error('invalid expedition fold source');
 const p=c.pivotENH.map((x,i)=>x-root[i]) as unknown as V;
 if(!p.every((x,i)=>same(x,[0,-10.24,.05][i])))throw Error('unverified expedition hinge');
 const a=c.contractedTransform,theta=-Math.PI/6*fraction,d=a.position.map((x,i)=>x-root[i]-p[i]),cs=Math.cos(theta),sn=Math.sin(theta);
 return Object.freeze({transform:freezeTransform({position:[p[0]+d[0],p[1]+cs*d[1]-sn*d[2],p[2]+sn*d[1]+cs*d[2]],rotation:[Math.sin(theta/2),0,0,Math.cos(theta/2)],scale:a.scale}),fraction,walkableCandidate:false as const,mountAllowed:false as const});
}
export interface FoldOperationInput {readonly tick:number;readonly startTick:number;readonly durationTicks:number;readonly direction:'fold'|'unfold';readonly freeAir:boolean;readonly hatchClosed:boolean;readonly gearStowed:boolean;readonly rampCompressed:boolean;readonly occupantsClear:boolean}
export function foldOperationPose(c:RampCatalog,root:V,r:FoldOperationInput){
 if(![r.tick,r.startTick,r.durationTicks].every(Number.isSafeInteger)||r.startTick<0||r.tick<r.startTick||r.durationTicks<20||r.durationTicks>1200||!['fold','unfold'].includes(r.direction)||![r.freeAir,r.hatchClosed,r.gearStowed,r.rampCompressed,r.occupantsClear].every(x=>x===true))throw Error('unsafe fold operation');
 const t=Math.min(1,(r.tick-r.startTick)/r.durationTicks);
 return Object.freeze({...expeditionFoldPose(c,root,r.direction==='fold'?t:1-t),complete:t===1,requiresAuthority:true as const});
}
export interface RampOperationInput {readonly tick:number;readonly startTick:number;readonly durationTicks:number;readonly direction:'deploy'|'retract';readonly stationaryAtCertifiedStance:boolean;readonly gearDeployed:boolean;readonly hatchClosed:boolean;readonly occupantsClear:boolean}
export function rampOperationPose(c:RampCatalog,r:RampOperationInput){
 if(!Number.isSafeInteger(r.tick)||!Number.isSafeInteger(r.startTick)||!Number.isSafeInteger(r.durationTicks)||r.startTick<0||r.tick<r.startTick||r.durationTicks<20||r.durationTicks>1200||!['deploy','retract'].includes(r.direction)||![r.stationaryAtCertifiedStance,r.gearDeployed,r.hatchClosed,r.occupantsClear].every(x=>x===true))throw Error('unsafe ramp operation');
 const t=Math.min(1,(r.tick-r.startTick)/r.durationTicks),fraction=r.direction==='deploy'?t:1-t;
 const pose=rampPose(c,fraction);
 return Object.freeze({...pose,fraction,complete:t===1,requiresAuthority:true as const});
}
