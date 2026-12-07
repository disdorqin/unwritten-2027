import type { ProtectedArrival } from './legacy-transport-bridge';
import {parseUndergroundDepartureOffer,sameUndergroundDeparture,undergroundDepartureIntent,type UndergroundDepartureOffer} from '../../../shared/underground-protected-wire';

import {parseWinchOffer,sameWinchOffer,type WinchOffer} from './underground-winch-wire';

const underground=(d:string)=>d==='west'||d.startsWith('underground/');
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Read-only projection of the original underground authority. A cabin preview
 * never grants entry; the existing host target lease and router remain required. */
export function createUndergroundMotionBridge(validFoot:(domain:string,foot:ProtectedArrival['foot'])=>boolean,now:()=>number){
 let domain='',revision=-1,version=0,enabled=false,connected=false,awaiting=false,owned=false,recovering=false;
 let target:ProtectedArrival|undefined,receivedAt=-Infinity;
 let offers:UndergroundDepartureOffer[]=[],sequence=0;
 let winch:WinchOffer|undefined,heldWinchRevision:number|undefined;
 let pending:{sequence:number;until:number;mode:UndergroundDepartureOffer['mode']}|undefined;
 function join(d:string,r:number,supported:boolean,resetSequence=false){
  domain=d;revision=r;version=0;enabled=supported&&underground(d);connected=true;
  awaiting=enabled;owned=false;recovering=false;target=undefined;receivedAt=-Infinity;offers=[];pending=undefined;winch=undefined;heldWinchRevision=undefined;
  if(resetSequence)sequence=0;
 }
 function disconnect(){connected=false;target=undefined;offers=[];winch=undefined;heldWinchRevision=undefined;}
 function receive(raw:unknown){
  if(!connected||!enabled||!object(raw)||raw.domainId!==domain||raw.domainRevision!==revision||
    !Number.isSafeInteger(raw.version)||Number(raw.version)<=version||!object(raw.protectedMotion))return {accepted:false,recover:false};
  const motion=raw.protectedMotion;
  if(typeof motion.locked!=='boolean')return {accepted:false,recover:false};
  let next:ProtectedArrival|undefined;
  if(motion.arrival!==null){
   const a=motion.arrival;
   if(!motion.locked||!object(a)||!['first-shaft','return-shaft','lift'].includes(String(a.kind))||
     !Number.isSafeInteger(a.tripId)||Number(a.tripId)<1||typeof a.targetDomain!=='string'||!object(a.foot))return {accepted:false,recover:false};
   const pair=[domain,a.targetDomain].sort().join('|');
   if((a.kind==='first-shaft'&&domain!=='west')||pair!==(a.kind==='lift'?'underground/mine|underground/mine-2':'underground/mine|west'))return {accepted:false,recover:false};
   const {east,north,height,yaw}=a.foot;
   if(![east,north,height,yaw].every(n=>typeof n==='number'&&Number.isFinite(n)))return {accepted:false,recover:false};
   const foot={east:Number(east),north:Number(north),height:Number(height),yaw:Number(yaw)};
   if(!validFoot(a.targetDomain,foot))return {accepted:false,recover:false};
   next=Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain:a.targetDomain,foot:Object.freeze(foot),
     receipt:Object.freeze({kind:a.kind as 'first-shaft'|'return-shaft'|'lift',tripId:Number(a.tripId)})});
  }
  let recover=owned&&!motion.locked&&!awaiting&&!recovering;
  const ack=raw.departureAck;
  if(pending&&object(ack)&&ack.sequence===pending.sequence&&ack.domainRevision===revision&&typeof ack.accepted==='boolean'){
   // A board must produce ownership, an empty call must not. Any ambiguity
   // requires recovery through the existing durable principal.
   if(ack.accepted?(motion.locked!==(pending.mode==='board')):motion.locked)recover=true;
   pending=undefined;
  }
  if(recover)recovering=true;
  owned=motion.locked;awaiting=false;version=Number(raw.version);target=next;receivedAt=now();
  offers=[];
  winch=!owned&&domain==='west'&&object(raw.firstShaft)&&raw.firstShaft.coverOpen===false?parseWinchOffer(raw.firstShaft.winch,validFoot):undefined;
  if(!owned&&Array.isArray(raw.departures)&&raw.departures.length<=3){
   const parsed=raw.departures.map(a=>parseUndergroundDepartureOffer(a,domain,validFoot));
   if(parsed.every((a):a is UndergroundDepartureOffer=>!!a)&&new Set(parsed.map(a=>a.kind)).size===parsed.length)offers=parsed;
  }
  return {accepted:true,recover};
 }
 const locked=()=>awaiting||owned||recovering||!!pending;
 const departures=()=>connected&&!locked()&&now()-receivedAt<=5000?offers.slice():[];
 function request(offer:UndergroundDepartureOffer,send:(message:string)=>boolean){
  if(!departures().some(a=>sameUndergroundDeparture(a,offer))||sequence===Number.MAX_SAFE_INTEGER)return false;
  const seq=++sequence;
  pending={sequence:seq,mode:offer.mode,until:now()+6000};
  if(send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:seq,intent:undergroundDepartureIntent(offer),expectedDeparture:offer})))return true;
  pending=undefined;return false;
 }
 const winchOffer=()=>connected&&!locked()&&now()-receivedAt<=5000?winch:undefined;
 function holdWinch(offer:WinchOffer,send:(message:string)=>boolean){
  if(!sameWinchOffer(offer,winchOffer())||sequence===Number.MAX_SAFE_INTEGER)return false;
  const sent=send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,
   intent:{action:'first-shaft',operation:'crank',expectedRevision:offer.revision}}));
  if(sent)heldWinchRevision=offer.revision;
  return sent;
 }
 function releaseWinch(send:(message:string)=>boolean){
  const expectedRevision=heldWinchRevision;heldWinchRevision=undefined;
  if(!connected||domain!=='west'||expectedRevision===undefined||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,
   intent:{action:'first-shaft',operation:'release',expectedRevision}}));
 }
 return {join,disconnect,receive,locked,departures,request,winchOffer,holdWinch,releaseWinch,
  needsRecovery:()=>connected&&!!pending&&now()>=pending.until,
  arrival:()=>connected&&owned&&!pending&&!recovering&&now()-receivedAt<=5000?target:undefined};
}
