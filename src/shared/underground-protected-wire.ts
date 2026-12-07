/** Additive preparation hint to the original underground-action frame.
 * It is never a grant; the server recomputes it from accepted geometry. */
export type DepartureFoot=Readonly<{east:number;north:number;height:number;yaw:number}>;
export type UndergroundDepartureOffer=Readonly<{
 kind:'first-shaft'|'return-shaft'|'lift';mode:'board'|'call';targetDomain:string;
 foot:DepartureFoot;sourceFoot:DepartureFoot;expectedRevision?:number;
}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function foot(v:unknown):DepartureFoot|undefined{
 if(!object(v)||![v.east,v.north,v.height,v.yaw].every(n=>typeof n==='number'&&Number.isFinite(n)))return;
 return Object.freeze({east:Number(v.east),north:Number(v.north),height:Number(v.height),yaw:Number(v.yaw)});
}
export function parseUndergroundDepartureOffer(raw:unknown,sourceDomain:string,validFoot:(domain:string,p:DepartureFoot)=>boolean):UndergroundDepartureOffer|undefined{
 if(!object(raw)||!['first-shaft','return-shaft','lift'].includes(String(raw.kind))||!['board','call'].includes(String(raw.mode))||typeof raw.targetDomain!=='string')return;
 const kind=raw.kind as UndergroundDepartureOffer['kind'],mode=raw.mode as UndergroundDepartureOffer['mode'];
 const pair=[sourceDomain,raw.targetDomain].sort().join('|');
 if(pair!==(kind==='lift'?'underground/mine|underground/mine-2':'underground/mine|west')||kind==='first-shaft'&&(sourceDomain!=='west'||mode!=='board'))return;
 if(kind==='lift'?raw.expectedRevision!==undefined:!Number.isSafeInteger(raw.expectedRevision)||Number(raw.expectedRevision)<0)return;
 const p=foot(raw.foot),s=foot(raw.sourceFoot);
 if(!p||!s||!validFoot(raw.targetDomain,p)||!validFoot(sourceDomain,s))return;
 return Object.freeze({kind,mode,targetDomain:raw.targetDomain,foot:p,sourceFoot:s,...(kind==='lift'?{}:{expectedRevision:Number(raw.expectedRevision)})});
}
const dist=(a:DepartureFoot,b:DepartureFoot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
const yaw=(a:DepartureFoot,b:DepartureFoot)=>Math.abs(Math.atan2(Math.sin(a.yaw-b.yaw),Math.cos(a.yaw-b.yaw)));
export function sameUndergroundDeparture(a:UndergroundDepartureOffer|undefined,b:UndergroundDepartureOffer|undefined,tolerance=.000001):boolean{
 return !!a&&!!b&&a.kind===b.kind&&a.mode===b.mode&&a.targetDomain===b.targetDomain&&a.expectedRevision===b.expectedRevision&&
 dist(a.sourceFoot,b.sourceFoot)<=tolerance&&dist(a.foot,b.foot)<=tolerance&&yaw(a.sourceFoot,b.sourceFoot)<=.02&&yaw(a.foot,b.foot)<=.02;
}
export function undergroundDepartureIntent(a:UndergroundDepartureOffer){
 return a.kind==='lift'?{action:'lift',operation:'depart',targetDomain:a.targetDomain}:{action:a.kind,operation:'depart',expectedRevision:a.expectedRevision};
}
export function matchesUndergroundDepartureIntent(a:UndergroundDepartureOffer,intent:Record<string,unknown>){
 const expected=undergroundDepartureIntent(a);
 return Object.keys(intent).length===Object.keys(expected).length&&Object.entries(expected).every(([key,value])=>intent[key]===value);
}
