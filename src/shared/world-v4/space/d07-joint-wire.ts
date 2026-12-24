/** Narrow private game wire: actions contain no client position, pressure,
 * sweep or downstream admission claims. */
import {d07LeafSteps} from './d07-joint-geometry.js';
export type D07Action='balance'|'open'|'close';
export type D07JointIntent=Readonly<{action:D07Action;expectedRevision:number}>;
export type D07JointPhase='sealed'|'balanced'|'opening'|'open'|'closing';
export type D07JointPacket=Readonly<{domain:'weiyang-hub';domainRevision:number;revision:number;phase:D07JointPhase;left:number;right:number;offer?:D07Action;actuating?:true}>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nat=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const act=(v:unknown):v is D07Action=>v==='balance'||v==='open'||v==='close';
export function readD07JointIntent(raw:unknown):D07JointIntent|undefined{
 if(!obj(raw)||Object.keys(raw).sort().join(',')!=='action,expectedRevision'||!act(raw.action)||!nat(raw.expectedRevision))return;
 return {action:raw.action,expectedRevision:raw.expectedRevision};
}
export function readD07JointPacket(raw:unknown):D07JointPacket|undefined{
 if(!obj(raw)||!['domain,domainRevision,left,phase,revision,right','domain,domainRevision,left,offer,phase,revision,right','actuating,domain,domainRevision,left,phase,revision,right'].includes(Object.keys(raw).sort().join(','))||
    raw.domain!=='weiyang-hub'||!nat(raw.domainRevision)||!nat(raw.revision)||!nat(raw.left)||!nat(raw.right)||raw.left>d07LeafSteps||raw.right>d07LeafSteps)return;
 const {left,right,phase,offer,actuating}=raw;
 if(phase==='sealed'||phase==='balanced'){if(left||right)return;}
 else if(phase==='open'){if(left!==d07LeafSteps||right!==d07LeafSteps)return;}
 else if(phase==='opening'||phase==='closing'){if(right>0&&left!==d07LeafSteps||phase==='opening'&&left===d07LeafSteps&&right===d07LeafSteps||phase==='closing'&&!left&&!right)return;}
 else return;
 if(actuating!==undefined&&(actuating!==true||phase!=='opening'&&phase!=='closing'||offer!==undefined))return;
 if(offer!==undefined&&(!act(offer)||offer==='balance'&&phase!=='sealed'&&phase!=='balanced'||offer==='open'&&phase!=='balanced'||offer==='close'&&phase!=='open'))return;
 return {domain:'weiyang-hub',domainRevision:raw.domainRevision,revision:raw.revision,phase,left,right,...(offer===undefined?{}:{offer}),...(actuating===true?{actuating:true as const}:{})};
}