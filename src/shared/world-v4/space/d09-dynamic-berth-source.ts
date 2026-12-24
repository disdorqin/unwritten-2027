/** Original D19 moving ship selection. Static dock deck is NEVER part of
 * this transform, even if the near D09 manifest contains that placement. */
import type {D09ExpeditionVerified} from './d09-expedition-support.js';
import {D19_THRESHOLD_INSTANCE} from './d19-threshold-source.js';
import type {SupportSurfaceProvider} from '../../../client/engine/physics/support.js';
export const D19_BOUNDARY = Object.freeze({west:274-9.199999809265137,east:274+9.199999809265137,south:444-17.328001022338867,north:444+12.80665111541748,bottom:-6-2.192000150680542,top:-6+3.259999990463257+434});
/** Exact revised deck original local GLB AABB from pinned D19 variant,
 * translated to its stationary berth datum. Only used as conservative
 * occupancy exclusion, never as a fabricated floor. */
export const D19_STATIONARY_DECK_BOUNDS=Object.freeze({west:259,east:289,south:424,north:464,bottom:-6-.4399999976158142,top:-6+1.2000000476837158});
export const D19_LIFT_HEIGHT=434;
export const D19_LIFT_TICKS=1740;
export const D19_END_TICK=1800;
export const D19_DOCK_DECK='port-dock-expedition';
export const D19_GEAR='d19-expedition-stowed-gear';
export const D19_RAMP='d19-expedition-folding-ramp';
export const D19_THRESHOLD=D19_THRESHOLD_INSTANCE;
type Vec=readonly [number,number,number];
export type D19Transform=Readonly<{position:Vec;rotation:readonly [number,number,number,number];scale:Vec}>;
export type D19MotionPose=Readonly<{tick:number;stage:'berth-lift'|'free-air-unfold'|'handoff';heightDelta:number;foldFraction:number;foldTransform:D19Transform;body:unknown}>;
const vector=(a:readonly number[])=>a.every(Number.isFinite);
export function d19MovingTransforms(v:D09ExpeditionVerified,p:D19MotionPose,stowedGear:readonly Readonly<{componentId:number;transform:D19Transform}>[]){
 const u=Math.min(p.tick,D19_LIFT_TICKS)/D19_LIFT_TICKS,expected=D19_LIFT_HEIGHT*u*u*(3-2*u);
 if(v.ship!=='expedition'||v.centerE!==274||!Number.isSafeInteger(p.tick)||p.tick<0||p.tick>D19_END_TICK||!Number.isFinite(p.heightDelta)||Math.abs(p.heightDelta-expected)>1e-9||p.foldFraction!==1-Math.max(0,p.tick-D19_LIFT_TICKS)/60||!vector(p.foldTransform.position)||!vector(p.foldTransform.rotation)||!vector(p.foldTransform.scale))throw Error('D19 invalid exact pose');
 const translate=(t:D19Transform):D19Transform=>({position:[t.position[0],t.position[1],t.position[2]+p.heightDelta],rotation:t.rotation,scale:t.scale});
 const result=new Map<string,D19Transform>();
 for(const placed of v.placements){if(placed.instanceId===D19_DOCK_DECK)continue;result.set(placed.instanceId,translate(placed.transform));}
 if(result.size!==22||!result.has(D19_THRESHOLD))throw Error('D19 moving ship+actual threshold source closure');


 // The source gear GLB is deployed; never move its unmodified root as
 // stowed. Only the 16 exact decoded component transforms are accepted.
 if(stowedGear.length!==16||stowedGear.some((g,i)=>g.componentId!==i||!vector(g.transform.position)||!vector(g.transform.rotation)||!vector(g.transform.scale)))throw Error('D19 stowed gear source unavailable');
 for(const g of stowedGear){const t=g.transform;result.set(D19_GEAR+':'+g.componentId,{position:[274+t.position[0],444+t.position[1],-6+p.heightDelta+t.position[2]],rotation:t.rotation,scale:t.scale});}
 const f=p.foldTransform;
 // Original ramp fold calculation uses X01 candidate root [64,64,25.82].
 // Apply the exact relative transform at the original berth root instead.
 result.set(D19_RAMP,{position:[f.position[0]+274,f.position[1]+444,f.position[2]-6+p.heightDelta],rotation:f.rotation,scale:f.scale});
 return result;
}
/** Translate existing exact source triangle queries without resampling or
 * approximating. No old berth deck or station S is accepted as ship support. */
export function d19MovingProvider(source:SupportSurfaceProvider,heightDelta:number):SupportSurfaceProvider{
 if(!Number.isFinite(heightDelta)||heightDelta<0||heightDelta>D19_LIFT_HEIGHT||source.id.startsWith(D19_DOCK_DECK)||source.instanceId===D19_DOCK_DECK)throw Error('D19 static support cannot move');
 const sample=(q:ReturnType<SupportSurfaceProvider['sample']>)=>q?{...q,heightH:q.heightH+heightDelta}:null;
 const foot=(q:{east:number;north:number;height:number})=>({...q,height:q.height-heightDelta});
 return {...source,bounds:{...source.bounds,bottomH:source.bounds.bottomH+heightDelta,topH:source.bounds.topH+heightDelta},
  sample:(e,n)=>sample(source.sample(e,n)),
  sampleAtOrBelow:source.sampleAtOrBelow?(e,n,h)=>sample(source.sampleAtOrBelow!(e,n,h-heightDelta)):undefined,
  walkSupport:source.walkSupport?q=>{const a=source.walkSupport!({...q,standH:q.standH-heightDelta});return typeof a==='number'?a+heightDelta:a;}:undefined,
  allowsGroundStep:source.allowsGroundStep?(a,b)=>source.allowsGroundStep!(foot(a),foot(b)):undefined,
  blocksBody:source.blocksBody?q=>source.blocksBody!({...q,standH:q.standH-heightDelta}):undefined};
}
