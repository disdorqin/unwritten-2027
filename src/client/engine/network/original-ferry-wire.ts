/** Original same-domain ferry presentation and narrow operation gate.
 * Only the authenticated, monotonic underground snapshot enters this module.
 * Never derives a landing from animation, grants an item or changes motion. */
export const ferryDomain='underground/mine-2';
export const ferryStates=['near-docked','far-docked','near-boarded','far-boarded','near-ready','far-ready','traveling-to-near','traveling-to-far','stopped','grounded'] as const;
type State=typeof ferryStates[number];
export type FerryOperation='board'|'pole'|'travel'|'disembark';
export type FerryIntent=Readonly<{action:'ferry';operation:FerryOperation;expectedRevision:number}>;
export type FerryView=Readonly<{revision:number;state:State;progress:number;owned:boolean;exitReady:boolean}>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const principal=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
export function readOriginalFerry(raw:unknown,domain:string,locked:boolean):FerryView|undefined{
 if(domain!==ferryDomain||!obj(raw)||raw.domainId!==domain||!principal(raw.playerId)||!obj(raw.ferry))return;
 const f=raw.ferry;
 if(!Number.isSafeInteger(f.revision)||Number(f.revision)<0||!ferryStates.includes(f.state as State)||typeof f.progress!=='number'||!Number.isFinite(f.progress)||f.progress<0||f.progress>1||typeof raw.ferryExitReady!=='boolean')return;
 const state=f.state as State,aboard=state.endsWith('-boarded')||state.endsWith('-ready')||state.startsWith('traveling-');
 if(aboard?!principal(f.riderId):f.riderId!==undefined)return;
 const owned=aboard&&f.riderId===raw.playerId;
 if(owned&&!locked||raw.ferryExitReady&&(!owned||!locked||!state.endsWith('-boarded')||f.progress!==1))return;
 if(!state.startsWith('traveling-')&&f.progress!==0&&!(state.endsWith('-boarded')&&f.progress===1))return;
 return Object.freeze({revision:Number(f.revision),state,progress:f.progress,owned,exitReady:raw.ferryExitReady});
}
export function currentFerryOperation(v:FerryView|undefined,locked:boolean):FerryOperation|undefined{
 if(!v||v.exitReady)return;
 if(!locked&&!v.owned&&v.state.endsWith('-docked'))return 'board';
 if(!locked||!v.owned)return;
 if(v.state.endsWith('-ready')&&v.progress===0)return 'travel';
 if(v.state.endsWith('-boarded'))return v.progress===1?'disembark':'pole';
}
export function originalFerryIntent(raw:unknown,v:FerryView|undefined,locked:boolean):FerryIntent|undefined{
 if(!obj(raw)||Object.keys(raw).length!==3||raw.action!=='ferry'||!v||raw.expectedRevision!==v.revision||raw.operation!==currentFerryOperation(v,locked)||!raw.operation)return;
 return {action:'ferry',operation:raw.operation as FerryOperation,expectedRevision:v.revision};
}
