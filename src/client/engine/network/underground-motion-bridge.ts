import {parseGuardianIntent} from '../../../shared/vault-guardian-protocol';
import {readOriginalPump,originalPumpIntent,type PumpView} from './original-pump-wire';
import {readOriginalFerry,originalFerryIntent,ferryDomain,type FerryView} from './original-ferry-wire';
import {secondMineRegisteredFeet} from '../../../shared/underground-second-mine-presence-domain';
import {readDeepGameplay,deepGameplayIntent,type DeepGameplayView} from './underground-deep-gameplay';
import {originalUndergroundRecoverySource,originalUndergroundReconnectTarget} from '../world/original-underground-recovery-domain';
import {parseMineGameplayIntent} from '../../../shared/underground-gameplay-protocol';
import type { ProtectedArrival } from './legacy-transport-bridge';
import {parseUndergroundDepartureOffer,sameUndergroundDeparture,undergroundDepartureIntent,type UndergroundDepartureOffer} from '../../../shared/underground-protected-wire';

import {originalWaterlineSite,readOriginalOre,sameOriginalOreIntent,type OriginalOreIntent,type OriginalOreView} from '../world/original-workface-ore';
import {undergroundCampPickaxe} from '../../../shared/underground-camp-pickaxe';
import {parseWinchOffer,sameWinchOffer,type WinchOffer} from './underground-winch-wire';
import {parseUndergroundTripPresentation,sameUndergroundTrip,parseReturnCabinPresentation,sameReturnCabinState,parseFirstShaftPresentation,sameFirstShaftState,type FirstShaftPresentation,type ReturnCabinPresentation,type UndergroundTripPresentation} from '../../../shared/underground-trip-presentation';

const underground=(d:string)=>d==='west'||d.startsWith('underground/');
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Read-only projection of the original underground authority. A cabin preview
 * never grants entry; the existing host target lease and router remain required. */
export function createUndergroundMotionBridge(validFoot:(domain:string,foot:ProtectedArrival['foot'])=>boolean,now:()=>number){
 let domain='',revision=-1,version=0,enabled=false,connected=false,awaiting=false,owned=false,recovering=false;
 let target:ProtectedArrival|undefined,receivedAt=-Infinity;
 let trip:UndergroundTripPresentation|undefined,tripAt=-Infinity;
 let cabin:ReturnCabinPresentation|undefined,cabinAt=-Infinity;
 let first:FirstShaftPresentation|undefined,firstAt=-Infinity;
 // Display clocks may extrapolate briefly ahead of a delayed accepted
 // packet. Keep their last displayed elapsed time only within the same
 // durable trip identity; never feed it into authority or arrival gates.
 let tripDisplayed=0,cabinDisplayed=0,firstDisplayed=0;
 let offers:UndergroundDepartureOffer[]=[],sequence=0;
 let pickaxeSite:Readonly<{east:number;north:number;height:number}>|undefined;
 let ore:OriginalOreView|undefined,waterline:OriginalOreView|undefined;
 let deep:DeepGameplayView|undefined;
 let ferry:FerryView|undefined,ferryPendingUntil=-Infinity;
 let pump:PumpView|undefined,pumpSentRevision=-1;
 let winch:WinchOffer|undefined,heldWinchRevision:number|undefined;
 let pending:{sequence:number;until:number;mode:UndergroundDepartureOffer['mode']}|undefined;
 function join(d:string,r:number,supported:boolean,resetSequence=false){
  domain=d;revision=r;version=0;enabled=supported&&underground(d);connected=true;
  awaiting=enabled;owned=false;recovering=false;target=undefined;receivedAt=-Infinity;offers=[];pending=undefined;winch=undefined;heldWinchRevision=undefined;
  trip=undefined;tripAt=-Infinity;cabin=undefined;cabinAt=-Infinity;first=undefined;firstAt=-Infinity;
  tripDisplayed=cabinDisplayed=firstDisplayed=0;pickaxeSite=undefined;ore=waterline=undefined;deep=undefined;ferry=undefined;ferryPendingUntil=-Infinity;pump=undefined;pumpSentRevision=-1;
  if(resetSequence)sequence=0;
 }
 function disconnect(){connected=false;pump=undefined;pumpSentRevision=-1;deep=undefined;ferry=undefined;ferryPendingUntil=-Infinity;target=undefined;offers=[];winch=undefined;heldWinchRevision=undefined;trip=undefined;tripAt=-Infinity;cabin=undefined;cabinAt=-Infinity;first=undefined;firstAt=-Infinity;tripDisplayed=cabinDisplayed=firstDisplayed=0;}
 function receive(raw:unknown){
  if(!connected||!enabled||!object(raw)||raw.domainId!==domain||raw.domainRevision!==revision||
    !Number.isSafeInteger(raw.version)||Number(raw.version)<=version||!object(raw.protectedMotion))return {accepted:false,recover:false};
  const motion=raw.protectedMotion;
  if(typeof motion.locked!=='boolean')return {accepted:false,recover:false};
  const nextFerry=readOriginalFerry(raw,domain,motion.locked);
  let next:ProtectedArrival|undefined;
  if(motion.arrival!==null){
   const a=motion.arrival;
   if(!motion.locked||!object(a)||!['first-shaft','return-shaft','lift','ferry'].includes(String(a.kind))||
     !Number.isSafeInteger(a.tripId)||Number(a.tripId)<1||typeof a.targetDomain!=='string'||!object(a.foot))return {accepted:false,recover:false};
   const pair=[domain,a.targetDomain].sort().join('|');
   if(a.kind==='ferry'){
    if(domain!==ferryDomain||a.targetDomain!==domain||!nextFerry?.exitReady||!nextFerry.owned||a.tripId!==nextFerry.revision)return {accepted:false,recover:false};
   }else if((a.kind==='first-shaft'&&domain!=='west')||pair!==(a.kind==='lift'?'underground/mine|underground/mine-2':'underground/mine|west'))return {accepted:false,recover:false};
   const {east,north,height,yaw}=a.foot;
   if(![east,north,height,yaw].every(n=>typeof n==='number'&&Number.isFinite(n)))return {accepted:false,recover:false};
   const foot={east:Number(east),north:Number(north),height:Number(height),yaw:Number(yaw)};
   if(!validFoot(a.targetDomain,foot))return {accepted:false,recover:false};
   if(a.kind==='ferry'){
    const p=nextFerry!.state==='far-boarded'?secondMineRegisteredFeet.farPier:secondMineRegisteredFeet.nearPier;
    if(Math.hypot(foot.east-p.east,foot.north-p.north,foot.height-p.height)>.035)return {accepted:false,recover:false};
   }
   next=Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain:a.targetDomain,foot:Object.freeze(foot),
     receipt:Object.freeze({kind:a.kind as 'first-shaft'|'return-shaft'|'lift'|'ferry',tripId:Number(a.tripId)})});
  }
  // A recovery offer comes from the authenticated underground authority.
  // It still requires the destination's original support lease and the server commit.
  if(!next&&motion.locked&&originalUndergroundRecoverySource(domain)&&raw.protectedTrip==null&&object(raw.survival)){
   const spawn=raw.survival.spawn;
   const kind=object(spawn)?spawn.kind:undefined;
   if((kind==='reconnect-fire'||kind==='wake')&&object(spawn)&&Number.isSafeInteger(spawn.ticket)&&Number(spawn.ticket)>0&&object(spawn.point)){
    const targetDomain=kind==='wake'?'town':spawn.point.layer==='underground/palace'?'underground/palace':'underground/mine';
    const {east,north,height,layer}=spawn.point;
    if(layer===targetDomain&&Number.isFinite(east)&&Number.isFinite(north)&&Number.isFinite(height)){
     const foot={east:Number(east),north:Number(north),height:Number(height),yaw:0};
     if((kind==='wake'||originalUndergroundReconnectTarget(domain,targetDomain,foot))&&validFoot(targetDomain,foot))next=Object.freeze({sourceDomain:domain,sourceRevision:revision,targetDomain,
      foot:Object.freeze(foot),receipt:Object.freeze({kind,tripId:Number(spawn.ticket)})});
    }
   }
  }
  // The original tide aborts an owned ferry before changing the player's
  // dock checkpoint. A newer stopped/grounded boat paired with the explicit
  // server unlock is that normal abort, not a lost lift/foot authority.
  const tideAbort=owned&&ferry?.owned===true&&!!nextFerry&&!nextFerry.owned&&
    nextFerry.revision>ferry.revision&&(nextFerry.state==='grounded'||nextFerry.state==='stopped')&&raw.protectedTrip==null;
  let recover=owned&&!motion.locked&&!awaiting&&!recovering&&!tideAbort;
  const ack=raw.departureAck;
  if(pending&&object(ack)&&ack.sequence===pending.sequence&&ack.domainRevision===revision&&typeof ack.accepted==='boolean'){
   // A board must produce ownership, an empty call must not. Any ambiguity
   // requires recovery through the existing durable principal.
   if(ack.accepted?(motion.locked!==(pending.mode==='board')):motion.locked)recover=true;
   pending=undefined;
  }
  if(recover)recovering=true;
  owned=motion.locked;awaiting=false;version=Number(raw.version);target=next;receivedAt=now();
  deep=!owned&&!recovering?readDeepGameplay(raw,domain):undefined;
  // A pre-action POLL response can repeat the same view while its tap is queued.
  if(!nextFerry||recovering||ferry?.revision!==nextFerry.revision||ferry.state!==nextFerry.state||ferry.owned!==nextFerry.owned)ferryPendingUntil=-Infinity;
  ferry=!recovering?nextFerry:undefined;
  const nextPump=!recovering?readOriginalPump(raw,domain):undefined;
  pump=nextPump&&(!pump||nextPump.revision>=pump.revision)?nextPump:undefined;pumpSentRevision=-1;
  ore=domain==='underground/mine'&&!owned?readOriginalOre(raw):undefined;
  waterline=domain==='underground/mine'&&!owned?readOriginalOre(raw,originalWaterlineSite):undefined;
  const t=raw.pickaxeOffer;
  pickaxeSite=domain==='underground/mine'&&!owned&&object(raw.pickaxe)&&raw.pickaxe.siteId===undergroundCampPickaxe.siteId&&raw.pickaxe.claimed===false&&object(t)&&
    typeof t.east==='number'&&typeof t.north==='number'&&typeof t.height==='number'&&validFoot(domain,{east:t.east,north:t.north,height:t.height,yaw:0})?{east:t.east,north:t.north,height:t.height}:undefined;
  const projected=owned&&!pending&&!recovering?parseUndergroundTripPresentation(raw.protectedTrip,domain,revision):undefined;
  const consistent=projected&&(!next||(next.receipt?.kind===projected.kind&&next.receipt.tripId===projected.tripId&&next.targetDomain===projected.targetDomain&&projected.elapsedMs===projected.travelMs));
  // A bad presentation packet cannot change motion ownership or the real arrival.
  if(consistent&&(!trip||sameUndergroundTrip(trip,projected))){
   // Ignore a regressing sample without refreshing the last good visual lease.
   if(!trip||projected.elapsedMs>=trip.elapsedMs){trip=projected;tripAt=receivedAt;}
  }else{trip=undefined;tripAt=-Infinity;tripDisplayed=0;}
  const observed=parseReturnCabinPresentation(raw.returnCabin,domain,revision);
  if(observed&&(!cabin||observed.revision>cabin.revision||
    sameReturnCabinState(cabin,observed)&&observed.elapsedMs>=cabin.elapsedMs)){
   if(!cabin||!sameReturnCabinState(cabin,observed))cabinDisplayed=0;
   cabin=observed;cabinAt=receivedAt;
  }else if(raw.returnCabin===undefined){cabin=undefined;cabinAt=-Infinity;cabinDisplayed=0;}
  const shaft=parseFirstShaftPresentation(raw.firstShaft,domain,revision);
  if(shaft&&(!first||shaft.revision>first.revision||sameFirstShaftState(first,shaft)&&shaft.elapsedMs>=first.elapsedMs)){
   if(!first||!sameFirstShaftState(first,shaft))firstDisplayed=0;
   first=shaft;firstAt=receivedAt;
  }else if(raw.firstShaft===undefined){first=undefined;firstAt=-Infinity;firstDisplayed=0;}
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
 const pickaxeOffer=()=>connected&&!locked()&&now()-receivedAt<=5000?pickaxeSite:undefined;
 function claimPickaxe(send:(message:string)=>boolean){
  if(!pickaxeOffer()||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,
   intent:{action:'pickaxe',operation:'claim',siteId:undergroundCampPickaxe.siteId}}));
 }
 const oreView=(later=false)=>connected&&!locked()&&now()-receivedAt<=5000?(later?waterline:ore):undefined;
 function useOre(intent:OriginalOreIntent,send:(message:string)=>boolean){
  if((!sameOriginalOreIntent(intent,oreView())&&!sameOriginalOreIntent(intent,oreView(true),originalWaterlineSite))||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent}));
 }
 function strikeSnake(targetId:string,send:(message:string)=>boolean){
  if(!connected||locked()||now()-receivedAt>5000||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent:{action:'combat',operation:'strike',targetId}}));
 }
 function snowAction(value:unknown,send:(message:string)=>boolean){
  const intent=parseMineGameplayIntent(value)??parseGuardianIntent(value);
  if(intent?.action!=='snow-combat'||domain!=='underground/mine'||!connected||locked()||now()-receivedAt>5000||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent}));
 }
 function crystalWinch(send:(message:string)=>boolean){
  if(domain!=='underground/mine'||!connected||locked()||now()-receivedAt>5000||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent:{action:'crystal-gate',operation:'open-mine',expectedRevision:0}}));
 }
 const deepView=()=>connected&&!locked()&&now()-receivedAt>=0&&now()-receivedAt<=5000?deep:undefined;
 function requestDeepGameplay(value:unknown,send:(message:string)=>boolean){
  const intent=deepGameplayIntent(value,domain,deepView());
  if(!intent||sequence===Number.MAX_SAFE_INTEGER)return false;
  return send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent}));
 }
 const ferryView=()=>connected&&!awaiting&&!recovering&&!pending&&now()-receivedAt>=0&&now()-receivedAt<=5000?ferry:undefined;
 function requestFerry(value:unknown,send:(message:string)=>boolean){
  const intent=originalFerryIntent(value,ferryView(),owned);
  if(!intent||sequence===Number.MAX_SAFE_INTEGER||now()<ferryPendingUntil)return false;
  const sent=send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent}));
  if(sent)ferryPendingUntil=now()+1500;
  return sent;
 }
 const pumpView=()=>connected&&!awaiting&&!recovering&&now()-receivedAt>=0&&now()-receivedAt<=5000?pump:undefined;
 function requestPump(value:unknown,send:(message:string)=>boolean){
  const v=pumpView(),intent=originalPumpIntent(value,v);
  if(!intent||locked()||sequence===Number.MAX_SAFE_INTEGER||intent.hold&&pumpSentRevision===intent.expectedRevision)return false;
  const sent=send(JSON.stringify({type:'event',kind:'underground-action',domainRevision:revision,sequence:++sequence,intent}));
  if(sent&&intent.hold)pumpSentRevision=intent.expectedRevision;return sent;
 }
 return {pumpView,requestPump,ferryView,requestFerry,deepView,requestDeepGameplay,crystalWinch,snowAction,strikeSnake,join,disconnect,receive,locked,departures,request,winchOffer,holdWinch,releaseWinch,pickaxeOffer,claimPickaxe,oreView,useOre,
  presentation():UndergroundTripPresentation|undefined{
   const age=now()-tripAt;
   if(!connected||!owned||pending||recovering||!trip||!Number.isFinite(age)||age<0||age>5000)return;
   tripDisplayed=Math.min(trip.travelMs,Math.max(tripDisplayed,trip.elapsedMs+Math.min(1500,age)));
   return Object.freeze({...trip,elapsedMs:tripDisplayed});
  },
  firstShaftPresentation(){
   const age=now()-firstAt;
   if(!connected||recovering||!first||!Number.isFinite(age)||age<0||age>5000)return;
   const elapsedMs=firstDisplayed=first.ride?Math.min(first.ride.travelMs,Math.max(firstDisplayed,first.elapsedMs+Math.min(1500,age))):0;
   return Object.freeze({...first,elapsedMs,now:first.ride?first.ride.departedAt+elapsedMs:0});
  },
  returnCabinPresentation(){
   const age=now()-cabinAt;
   if(!connected||recovering||!cabin||!Number.isFinite(age)||age<0||age>5000)return;
   const elapsedMs=cabinDisplayed=cabin.ride?Math.min(cabin.ride.travelMs,Math.max(cabinDisplayed,cabin.elapsedMs+Math.min(1500,age))):0;
   return Object.freeze({...cabin,elapsedMs,now:cabin.ride?cabin.ride.departedAt+elapsedMs:0});
  },
  needsRecovery:()=>connected&&!!pending&&now()>=pending.until,
  arrival:()=>connected&&owned&&!pending&&!recovering&&now()-receivedAt<=5000?target:undefined};
}
