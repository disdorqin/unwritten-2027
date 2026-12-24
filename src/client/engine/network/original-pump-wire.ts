/** Projection only; authoritative state and all debit/repair transactions
 * remain in the original mounted pump runtime. */
import {waterPhaseForNight,baseLevelForPhase,applyPumpOffset} from '../../../shared/underground-water';
import type {AcceptedUndergroundWaterSnapshot} from '../../../shared/town-c-water-snapshot-port';
import type {PumpHouseStage} from '../../../presence/underground-pump-house';
export type PumpRole='pump'|'journal'|'open-cover'|'strike-blockage'|'reset-lever';
export type PumpIntent=Readonly<{action:'pump';role:PumpRole;hold:boolean;expectedRevision:number}>;
export type PumpView=Readonly<{revision:number;stage:PumpHouseStage;water:number;pumpedMs:number;repairHits:number;repairedJams:number;passageOpen:boolean;ferryRunning:boolean;busy:boolean;own:boolean;heldPickaxe:boolean;stamina:number;river:AcceptedUndergroundWaterSnapshot}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const int=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const number=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const principal=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
export function readOriginalPump(raw:unknown,domain:string):PumpView|undefined{
 if(domain!=='underground/mine-2'||!object(raw)||raw.domainId!==domain||!principal(raw.playerId)||!object(raw.pump)||!object(raw.pump.snapshot)||!object(raw.riverWater))return;
 const p=raw.pump,s=raw.pump.snapshot,r=raw.riverWater;
 if(!int(s.revision)||!['running','jammed','cover-open','blockage-cleared'].includes(String(s.stage))||!number(s.water,0,1)||!number(s.pumpedMs,0,5200)||!int(s.repairHits)||Number(s.repairHits)>3||!int(s.repairedJams)||!number(raw.undergroundStamina,0,100)||typeof p.passageOpen!=='boolean'||typeof p.ferryRunning!=='boolean'||p.passageOpen!==(Number(s.water)<=.55)||typeof raw.pumpOwnPickaxe!=='boolean')return;
 if(s.operator!==undefined&&!principal(s.operator)||s.operator!==undefined&&s.stage!=='running')return;
 if(!Number.isSafeInteger(r.nightOrdinal)||!['rise','level','fall'].includes(String(r.phase))||!['low','mid','high'].includes(String(r.baseLevel))||!['low','mid','high'].includes(String(r.level))||!Number.isInteger(r.pumpOffset)||Number(r.pumpOffset)<-2||Number(r.pumpOffset)>2||p.ferryRunning!==(r.level==='mid'))return;
 const phase=waterPhaseForNight(Number(r.nightOrdinal)),base=baseLevelForPhase(phase);if(r.phase!==phase||r.baseLevel!==base||applyPumpOffset(base,Number(r.pumpOffset))!==r.level)return;
 return Object.freeze({revision:Number(s.revision),stage:s.stage as PumpHouseStage,water:Number(s.water),pumpedMs:Number(s.pumpedMs),repairHits:Number(s.repairHits),repairedJams:Number(s.repairedJams),passageOpen:p.passageOpen,ferryRunning:p.ferryRunning,busy:s.operator!==undefined&&s.operator!==raw.playerId,own:s.operator===raw.playerId,heldPickaxe:raw.pumpOwnPickaxe,stamina:Number(raw.undergroundStamina),river:Object.freeze({nightOrdinal:Number(r.nightOrdinal),phase:r.phase,baseLevel:r.baseLevel,pumpOffset:Number(r.pumpOffset),level:r.level}) as AcceptedUndergroundWaterSnapshot});
}
export function currentPumpRole(v:PumpView|undefined):PumpRole|undefined{
 if(!v)return;
 switch(v.stage){case 'running':return !v.busy&&v.stamina>0?'pump':undefined;case 'jammed':return 'open-cover';case 'cover-open':return v.heldPickaxe?'strike-blockage':undefined;case 'blockage-cleared':return 'reset-lever';}
}
export function originalPumpIntent(raw:unknown,v:PumpView|undefined):PumpIntent|undefined{
 if(!object(raw)||Object.keys(raw).length!==4||raw.action!=='pump'||!v||raw.expectedRevision!==v.revision||typeof raw.hold!=='boolean')return;
 const role=raw.role;
 if(role==='pump'&&!raw.hold?v.own:role==='journal'?!raw.hold:role===currentPumpRole(v)&&raw.hold===(role==='pump'))return {action:'pump',role:role as PumpRole,hold:raw.hold,expectedRevision:v.revision};
}

// A single deliberate non-hold press may briefly wait for an existing HTTP
// exchange. Never repeat a hold/release or carry intent across motion/session.
type PumpPressContext=Readonly<{domain:string;revision:number;session:string;now:number;foot:Readonly<{east:number;north:number;height:number;yaw:number}>}>;
export type DeferredPumpPress=Readonly<{intent:PumpIntent;context:PumpPressContext}>;
export function deferOriginalPumpPress(raw:unknown,v:PumpView|undefined,c:PumpPressContext):DeferredPumpPress|undefined{
 const intent=originalPumpIntent(raw,v);
 if(!intent||intent.hold||intent.role==='pump'||c.domain!=='underground/mine-2'||!c.session||
    !Number.isFinite(c.now)||![c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite))return;
 return {intent,context:{...c,foot:{...c.foot}}};
}
export function takeOriginalPumpPress(p:DeferredPumpPress,v:PumpView|undefined,c:PumpPressContext):PumpIntent|undefined{
 const q=p.context,age=c.now-q.now;
 if(!Number.isFinite(age)||age<0||age>500||c.domain!==q.domain||c.revision!==q.revision||
    c.session!==q.session||c.foot.east!==q.foot.east||c.foot.north!==q.foot.north||c.foot.height!==q.foot.height||c.foot.yaw!==q.foot.yaw)return;
 return originalPumpIntent(p.intent,v);
}