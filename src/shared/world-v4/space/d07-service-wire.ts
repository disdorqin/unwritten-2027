/** Private source-candidate wire. Only server can publish leaf state. */
export const d07ServiceGates={
 west:{leaves:['west-leaf--6--1','west-leaf--6-1'] as const,plane:319.54,south:319,north:320.8},
 inner:{leaves:['outfit-airlock-left','outfit-airlock-right'] as const,plane:409.24,south:408.7,north:414.29},
 outer:{leaves:['dock-outer-airlock-left','dock-outer-airlock-right'] as const,plane:419.34,south:414.29,north:422},
} as const;
export type ServiceGate=keyof typeof d07ServiceGates;
export const serviceGateIds=Object.keys(d07ServiceGates) as ServiceGate[];
export const serviceLeafIds=serviceGateIds.flatMap(g=>d07ServiceGates[g].leaves);
export type ServiceAction='balance'|'open'|'close';
export type ServiceIntent=Readonly<{action:ServiceAction;gate:ServiceGate;expectedRevision:number}>;
type Phase='sealed'|'balanced'|'opening'|'open'|'closing';
export type D07ServicePacket=Readonly<{domain:'weiyang-hub';domainRevision:number;revision:number;phase:Phase;gate:ServiceGate|null;steps:Readonly<Record<string,number>>;offer:ServiceIntent|null;actuating:boolean}>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nat=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const validGate=(v:unknown):v is ServiceGate=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(d07ServiceGates,v);
export function readD07ServiceIntent(v:unknown):ServiceIntent|undefined{
 if(!obj(v)||Object.keys(v).sort().join(',')!=='action,expectedRevision,gate'||!validGate(v.gate)||
   (v.action!=='balance'&&v.action!=='open'&&v.action!=='close')||!nat(v.expectedRevision))return;
 return {gate:v.gate,action:v.action,expectedRevision:v.expectedRevision};
}
export function readD07ServicePacket(v:unknown):D07ServicePacket|undefined{
 if(!obj(v)||Object.keys(v).sort().join(',')!=='actuating,domain,domainRevision,gate,offer,phase,revision,steps'||
    v.domain!=='weiyang-hub'||!nat(v.domainRevision)||!nat(v.revision)||typeof v.actuating!=='boolean'||
    (v.gate!==null&&!validGate(v.gate))||!obj(v.steps)||Object.keys(v.steps).sort().join(',')!==[...serviceLeafIds].sort().join(','))return;
 const steps=v.steps as Record<string,number>;if(serviceLeafIds.some(id=>!nat(steps[id])||steps[id]!>20))return;
 const phase=v.phase,gate=v.gate;
 if(phase!=='sealed'&&phase!=='balanced'&&phase!=='opening'&&phase!=='open'&&phase!=='closing')return;
 if((phase==='sealed')!==(gate===null))return;
 const pair=gate?d07ServiceGates[gate].leaves:undefined;
 if(serviceLeafIds.some(id=>!pair?.includes(id as never)&&steps[id]!==0))return;
 const left=pair?steps[pair[0]]!:0,right=pair?steps[pair[1]]!:0;
 if((phase==='sealed'||phase==='balanced')&&(left||right)||phase==='open'&&(left!==20||right!==20)||
   (phase==='opening'||phase==='closing')&&(right>0&&left!==20||phase==='opening'&&left===20&&right===20||phase==='closing'&&!left&&!right))return;
 const offer=v.offer===null?null:readD07ServiceIntent(v.offer);if(offer===undefined)return;
 if(offer&&(offer.expectedRevision!==v.revision||offer.action==='open'&&(phase!=='balanced'||offer.gate!==gate)||offer.action==='balance'&&phase!=='sealed'&&phase!=='balanced'||offer.action==='close'&&(phase!=='open'||offer.gate!==gate)))return;
 if(v.actuating&&(phase!=='opening'&&phase!=='closing'||offer!==null))return;
 return {domain:'weiyang-hub',domainRevision:v.domainRevision,revision:v.revision,phase,gate,steps:{...steps},offer,actuating:v.actuating};
}
