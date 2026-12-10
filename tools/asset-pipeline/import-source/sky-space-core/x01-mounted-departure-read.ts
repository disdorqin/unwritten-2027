import {THRESHOLD_ASSET,THRESHOLD_GRAPH,THRESHOLD_PROOF} from './expedition-threshold-interlocks';
type Selection={ship:string;berth:string;generation:number;selectionDigest:string};
type Seat=Selection&{principal:string;domainRevision:number;atOriginalBerth:boolean;pilotSeated:boolean;pc:boolean;live:boolean};
type Lease=Selection&{scope:string;mountAllowed:boolean;candidateOnly:boolean;graph:string;proof:string;visualPin:string;supportPin:string;visualLease:string;supportLease:string};
type Receipt=Selection&{principal:string;domainRevision:number;eventId:string;departureRevision:number};
export interface X01DeparturePorts{
 /** Server-side only, after the ordinary explicit pilot command. */
 seat(owner:object):Seat|undefined;
 /** Reads the current original loaded V/S and signed selection; not client fields. */
 lease():Lease|undefined;
 /** Sole durable transaction; compare seat, lease and clearance in the same
  * write, commit at most one departure per ship+generation; replays return
  * original receipt only to its same principal. Never mint from this module. */
 departOnce(owner:object,seat:Readonly<Seat>,lease:Readonly<Lease>,guard:()=>boolean):Receipt|undefined;
}
const id=(s:string)=>typeof s==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(s);
const natural=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const same=(a:Selection,b:Selection)=>a.ship===b.ship&&a.berth===b.berth&&a.generation===b.generation&&a.selectionDigest===b.selectionDigest;
export function requestOriginalX01Departure(owner:object,h:X01DeparturePorts):Readonly<Receipt>|undefined{
 try{
  const s=h.seat(owner),l=h.lease();if(!s||!l)return;
  const a=Object.freeze({...s}),b=Object.freeze({...l});
  if(!a.pc||!a.live||!a.pilotSeated||!a.atOriginalBerth||b.scope!=='mounted-game'||b.mountAllowed!==true||b.candidateOnly!==false||b.graph!==THRESHOLD_GRAPH||b.proof!==THRESHOLD_PROOF||b.visualPin!==THRESHOLD_ASSET.visualSha256||b.supportPin!==THRESHOLD_ASSET.supportSha256)return;
  const eligible=()=>{const p=h.seat(owner),q=h.lease();return !!p&&!!q&&p.pc===true&&p.live===true&&p.pilotSeated===true&&p.atOriginalBerth===true&&
   id(a.principal)&&p.principal===a.principal&&natural(a.domainRevision)&&p.domainRevision===a.domainRevision&&
   id(a.ship)&&id(a.berth)&&natural(a.generation)&&a.generation>0&&/^[a-f0-9]{64}$/.test(a.selectionDigest)&&same(a,p)&&same(a,q)&&same(a,b)&&
   q.scope==='mounted-game'&&q.mountAllowed===true&&q.candidateOnly===false&&q.graph===THRESHOLD_GRAPH&&q.proof===THRESHOLD_PROOF&&
   q.visualPin===THRESHOLD_ASSET.visualSha256&&q.supportPin===THRESHOLD_ASSET.supportSha256&&id(q.visualLease)&&id(q.supportLease)&&
   q.visualLease!==q.supportLease&&q.visualLease===b.visualLease&&q.supportLease===b.supportLease;};
  if(!eligible())return;
  const r=h.departOnce(owner,a,b,eligible);
  if(r&&same(a,r)&&r.principal===a.principal&&r.domainRevision===a.domainRevision&&natural(r.departureRevision)&&id(r.eventId))return Object.freeze({...r});
 }catch{/* unavailable or retired host stays closed */}
}
