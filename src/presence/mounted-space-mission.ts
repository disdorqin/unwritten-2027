/** Network contract only. The D19/D22 reducer is imported by the mounted
 * source adapter, not by the production server's standalone tsc root. */
export type SpaceMissionVector=Readonly<{x:number;y:number;z:number}>;
export type SpaceMissionPilot=Readonly<{move:SpaceMissionVector;turn:SpaceMissionVector;fire:boolean}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(v);
const nat=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const vec=(v:unknown):v is SpaceMissionPilot['move']=>object(v)&&Object.keys(v).sort().join(',')==='x,y,z'&&[v.x,v.y,v.z].every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1);
export type SpaceMissionIntent=Readonly<{action:'controls';missionId:string;sequence:number;pilot:SpaceMissionPilot}|{action:'release';missionId:string;sequence:number}>;
export function parseSpaceMissionIntent(v:unknown):SpaceMissionIntent|undefined{
 if(!object(v)||!id(v.missionId)||!nat(v.sequence)||v.sequence<1)return;
 if(v.action==='release'&&Object.keys(v).sort().join(',')==='action,missionId,sequence')return {action:v.action,missionId:v.missionId,sequence:v.sequence};
 if(v.action!=='controls'||Object.keys(v).sort().join(',')!=='action,missionId,pilot,sequence'||!object(v.pilot)||Object.keys(v.pilot).sort().join(',')!=='fire,move,turn'||!vec(v.pilot.move)||!vec(v.pilot.turn)||typeof v.pilot.fire!=='boolean')return;
 return {action:v.action,missionId:v.missionId,sequence:v.sequence,pilot:{move:{...v.pilot.move},turn:{...v.pilot.turn},fire:v.pilot.fire}};
}
export type SpaceMissionContact=Readonly<{principalId:string;domainId:string;domainRevision:number;connected:boolean;fresh:boolean}>;
export interface MountedSpaceMissionRuntime{
 blocksMotion(c:SpaceMissionContact):boolean;
 action(c:SpaceMissionContact,raw:unknown,now:number):boolean;
 tick(c:SpaceMissionContact,now:number):boolean;
 snapshot(c:SpaceMissionContact):unknown;
 disconnect(id:string):void;
}
