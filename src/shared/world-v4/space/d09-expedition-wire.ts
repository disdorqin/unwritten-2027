/** Restricted single-expedition game packet. Other ship branches are not admitted. */
export type D09ExpeditionIntent=Readonly<{ship:'expedition';action:'open'|'close';expectedRevision:number}>;
export type D09ExpeditionPacket=Readonly<{domain:'weiyang-hub';domainRevision:number;ship:'expedition';phase:'closed'|'opening'|'open'|'closing';step:number;revision:number;offer:'open'|'close'|null;actuating:boolean}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nat=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
export function readD09ExpeditionIntent(v:unknown):D09ExpeditionIntent|undefined{
 if(!object(v)||Object.keys(v).sort().join(',')!=='action,expectedRevision,ship'||v.ship!=='expedition'||!nat(v.expectedRevision)||v.action!=='open'&&v.action!=='close')return;
 return {ship:v.ship,action:v.action,expectedRevision:v.expectedRevision};
}
export function readD09ExpeditionPacket(v:unknown):D09ExpeditionPacket|undefined{
 if(!object(v)||Object.keys(v).sort().join(',')!=='actuating,domain,domainRevision,offer,phase,revision,ship,step'||v.domain!=='weiyang-hub'||v.ship!=='expedition'||
   !nat(v.domainRevision)||!nat(v.revision)||!nat(v.step)||v.step>20||typeof v.actuating!=='boolean')return;
 const {phase,step,offer,actuating}=v;
 if(phase==='closed'?step!==0:phase==='open'?step!==20:phase==='opening'?step===20:phase==='closing'?step===0:true)return;
 if(offer!==null&&(offer==='open'?phase!=='closed':offer==='close'?phase!=='open':true)||actuating&&phase!=='opening'&&phase!=='closing')return;
 return {domain:'weiyang-hub',domainRevision:v.domainRevision,ship:'expedition',phase,step,revision:v.revision,offer,actuating} as D09ExpeditionPacket;
}
