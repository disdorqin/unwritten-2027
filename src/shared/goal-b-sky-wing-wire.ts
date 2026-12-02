import {createSnowWingFlight,type SnowWingCheckpoint} from './snow-wing.js';
export type SkyWingDomain='town'|'mountain'|'west'|'summit';
export type SkyWingPoint=Readonly<{east:number;north:number;height:number}>;
export type SkyWingReturnCheckpoint=Readonly<{status:'flying'|'landed'|'rejected';engine:SnowWingCheckpoint;reason?:string}>;
export type SkyWingRecord=Readonly<{domainRevision:number;revision:number;inputSequence:number;checkpoint:SkyWingReturnCheckpoint|null}>;
export type SkyWingIntent={action:'launch'|'release'}|{action:'controls';controls:{sequence:number;pitch:number;turn:number}};
export type SkyWingPacket=Readonly<{domainId:'sky';domainRevision:number;version:number;departure:SkyWingPoint;launchReady:boolean;record:SkyWingRecord;arrivalDomain?:SkyWingDomain}>;
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const int=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0;
const point=(x:unknown):x is SkyWingPoint=>obj(x)&&[x.east,x.north,x.height].every(Number.isFinite);
const domain=(x:unknown):x is SkyWingDomain=>['town','mountain','west','summit'].includes(String(x));
export function validSkyWingIntent(x:unknown):x is SkyWingIntent{
 if(!obj(x))return false;
 const keys=Object.keys(x).sort().join(',');
 if(x.action==='launch'||x.action==='release')return keys==='action';
 if(x.action!=='controls'||keys!=='action,controls'||!obj(x.controls))return false;
 const c=x.controls;return Object.keys(c).sort().join(',')==='pitch,sequence,turn'&&int(c.sequence)&&
 [c.pitch,c.turn].every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1);
}
export function validSkyWingRecord(x:unknown):x is SkyWingRecord{
 if(!obj(x)||!int(x.domainRevision)||!int(x.revision)||!int(x.inputSequence))return false;
 const c=x.checkpoint;if(c===null)return true;
 if(!obj(c)||!['flying','landed','rejected'].includes(String(c.status))||!obj(c.engine))return false;
 if(c.reason!==undefined&&(typeof c.reason!=='string'||!['obstructed-or-outside-airspace','unsupported-touchdown','rejected'].includes(c.reason)))return false;
 if(c.status!=='rejected'&&c.reason!==undefined)return false;
 const engine=createSnowWingFlight(()=>undefined);
 if(!engine.restore(c.engine as SnowWingCheckpoint))return false;
 const phase=engine.snapshot()?.phase;
 return c.status==='rejected'||(c.status==='landed'?phase==='landed':phase!=='landed');
}
export function validSkyWingPacket(x:unknown):x is SkyWingPacket{
 if(!obj(x)||x.domainId!=='sky'||!int(x.domainRevision)||!int(x.version)||Number(x.version)<1||!point(x.departure)||typeof x.launchReady!=='boolean'||!validSkyWingRecord(x.record)||x.record.domainRevision!==x.domainRevision)return false;
 const status=x.record.checkpoint?.status;
 return (status==='landed'?domain(x.arrivalDomain):x.arrivalDomain===undefined)&&(!x.launchReady||status===undefined||status==='rejected');
}
