/** Presentation only. Exact source berth lift and unfolding duration. */
export const X01_BERTH_LIFT_TICKS=1740;
export const X01_BERTH_UNFOLD_TICKS=60;
export const X01_BERTH_HANDOFF_TICK=X01_BERTH_LIFT_TICKS+X01_BERTH_UNFOLD_TICKS;
/** Original cockpit-body GLB cp_seat cushion, mount E274/N444/H−6.
 * Actual seat mesh cushion covers local z -5.38..-5.141, y .578.. .672.
 * Eye offset 1.62 is the seated camera design, not a walking support. */
export const X01_COCKPIT_VIEW=Object.freeze({root:'port-expedition-cabin-12',east:274,north:444,height:-6,eyeOffset:Object.freeze({x:0,y:1.62,z:-5.26})});
export type X01PrelaunchFrame=Readonly<{phase:'berth-prelaunch';domainId:'weiyang-hub';domainRevision:number;missionId:string;shipId:'x01-expedition-01';generation:number;departureEventId:string;tick:number;heightDelta:number;foldFraction:number}>;
const id=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x);
const nat=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
export function readX01PrelaunchFrame(v:unknown,domain:string,revision:number):X01PrelaunchFrame|undefined{
 if(!v||typeof v!=='object'||Array.isArray(v))return;
 const s=v as Record<string,unknown>;
 if(Object.keys(s).sort().join(',')!=='departureEventId,domainId,domainRevision,foldFraction,generation,heightDelta,missionId,phase,shipId,tick'||
 s.phase!=='berth-prelaunch'||domain!=='weiyang-hub'||s.domainId!==domain||s.domainRevision!==revision||!id(s.missionId)||s.shipId!=='x01-expedition-01'||!nat(s.generation)||s.generation===0||!id(s.departureEventId)||
 !nat(s.tick)||s.tick>X01_BERTH_HANDOFF_TICK||typeof s.heightDelta!=='number'||typeof s.foldFraction!=='number'||!Number.isFinite(s.heightDelta)||!Number.isFinite(s.foldFraction))return;
 const t=Math.min(s.tick,X01_BERTH_LIFT_TICKS)/X01_BERTH_LIFT_TICKS,height=434*t*t*(3-2*t),fold=1-Math.max(0,s.tick-X01_BERTH_LIFT_TICKS)/X01_BERTH_UNFOLD_TICKS;
 if(Math.abs(s.heightDelta-height)>1e-6||Math.abs(s.foldFraction-fold)>1e-8)return;
 return Object.freeze({...s}) as X01PrelaunchFrame;
}
