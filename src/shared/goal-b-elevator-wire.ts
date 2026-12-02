export type ElevatorDeck='lower'|'middle'|'upper';
export type ElevatorFoot=Readonly<{east:number;north:number;height:number;yaw:number}>;
export type ElevatorIntent=Readonly<{action:'call'|'ride';target:ElevatorDeck}|{action:'exit'}>;
export type ElevatorPresentation=Readonly<{deck:ElevatorDeck;target?:ElevatorDeck;elapsed:number;occupied:boolean}>;
export type ElevatorPacket=Readonly<{
 domainId:'weiyang-hub';domainRevision:number;version:number;
 frame:ElevatorPresentation;complete:boolean;actionReady:boolean;passengerFoot?:ElevatorFoot;
 /** Atomic exit acceptance carries the real target deck foot, not client input. */
 exitFoot?:ElevatorFoot;
 /** Current server-accepted stationary foot, also recovers a lost exit reply. */
 acceptedFoot?:ElevatorFoot;
}>;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const deck=(v:unknown):v is ElevatorDeck=>v==='lower'||v==='middle'||v==='upper';
const int=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const foot=(v:unknown)=>obj(v)&&[v.east,v.north,v.height,v.yaw].every(Number.isFinite)&&Math.abs(Number(v.height))<=6.001;
export function validElevatorIntent(v:unknown):v is ElevatorIntent{
 if(!obj(v))return false;const k=Object.keys(v).sort().join(',');
 return v.action==='exit'?k==='action':(v.action==='ride'||v.action==='call')&&k==='action,target'&&deck(v.target);
}
export function validElevatorPresentation(v:unknown):v is ElevatorPresentation{
 if(!obj(v)||!deck(v.deck)||typeof v.occupied!=='boolean'||typeof v.elapsed!=='number'||!Number.isFinite(v.elapsed)||v.elapsed<0)return false;
 if(v.target===undefined)return v.elapsed===0&&!v.occupied;
 if(!deck(v.target)||v.target===v.deck)return false;
 const h={lower:-6,middle:0,upper:6};
 return v.elapsed<=1.5+Math.abs(h[v.target]-h[v.deck])/1.5+1e-8;
}
export function validElevatorPacket(v:unknown):v is ElevatorPacket{
 return obj(v)&&v.domainId==='weiyang-hub'&&int(v.domainRevision)&&int(v.version)&&Number(v.version)>0&&
  validElevatorPresentation(v.frame)&&typeof v.complete==='boolean'&&typeof v.actionReady==='boolean'&&
  (v.passengerFoot===undefined||v.frame.occupied&&foot(v.passengerFoot))&&
  (v.exitFoot===undefined||!v.frame.occupied&&foot(v.exitFoot))&&
  (v.acceptedFoot===undefined||v.passengerFoot===undefined&&foot(v.acceptedFoot))&&!(v.passengerFoot&&v.exitFoot);
}
