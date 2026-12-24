/** D19 source-stage readback is a presentation binding, not a movement,
 * orbit, seat or departure entitlement. Only a live server fleet epoch
 * can hold both resource IDs; client acknowledgements cannot create them. */
export type D19ThresholdBinding=Readonly<{visualLease:string;supportLease:string}>;
export type D19ThresholdReadyIntent=D19ThresholdBinding&Readonly<{ship:'expedition';epoch:number;mountedGeneration:number}>;
const id=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(s);
const obj=(s:unknown):s is Record<string,unknown>=>!!s&&typeof s==='object'&&!Array.isArray(s);
export function readD19ThresholdBinding(v:unknown):D19ThresholdBinding|undefined{
 return obj(v)&&Object.keys(v).sort().join(',')==='supportLease,visualLease'&&id(v.visualLease)&&id(v.supportLease)&&v.visualLease!==v.supportLease?
  {visualLease:v.visualLease,supportLease:v.supportLease}:undefined;
}
export function readD19ThresholdReadyIntent(v:unknown):D19ThresholdReadyIntent|undefined{
 if(!obj(v)||Object.keys(v).sort().join(',')!=='epoch,mountedGeneration,ship,supportLease,visualLease'||v.ship!=='expedition'||!Number.isSafeInteger(v.epoch)||Number(v.epoch)<1||!Number.isSafeInteger(v.mountedGeneration)||Number(v.mountedGeneration)<1)return;
 const b=readD19ThresholdBinding({visualLease:v.visualLease,supportLease:v.supportLease});return b?{...b,ship:'expedition',epoch:Number(v.epoch),mountedGeneration:Number(v.mountedGeneration)}:undefined;
}
