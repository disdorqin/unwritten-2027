import type {CScopedEntryReceipt} from './c-scoped-aperture-admission.js';
import {validSkyDreamMask} from './sky-dream-dialogue.js';
import {validOriginalTourTicket,type OriginalTourTicket} from '../shared/world-v4/original-tour-ticket.js';
import {createHash,randomBytes} from 'node:crypto';
import {closeSync,existsSync,fsyncSync,openSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {isCableRideSnapshot,type CableRideSnapshot} from '../shared/cable-ride.js';
import type {GoalBFlightState} from '../shared/goal-b-flight-authority.js';
import {validGoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';
import {validSkyWingRecord,type SkyWingRecord} from '../shared/goal-b-sky-wing-wire.js';
import {createCommittedGuestRowCache} from './committed-guest-row-cache.js';

export const guestCookieName='unwritten_guest_v1';
export const previewGuestCookieName='unwritten_v4_preview_guest_v1';
const ttl=30*24*60*60*1000;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const principalPattern=/^[a-f0-9]{32}$/;
export type GuestCheckpoint=Readonly<{domain:string;revision:number;foot?:Readonly<{east:number;north:number;height:number;yaw:number}>;ride?:CableRideSnapshot;tourRail?:OriginalTourTicket}>;
export type GuestFlightRecord=Readonly<{domainRevision:number;state:GoalBFlightState}>;
type GuestRow=Readonly<{version:1;principal:string;expiresAt:number;revoked:boolean;checkpoint:GuestCheckpoint;
 skyWalk?:number;skyDream?:number;skyDreamEnded?:true;flight?:GuestFlightRecord;spentFuelSeconds?:number;wing?:SkyWingRecord;cScopedEntry?:CScopedEntryReceipt}>;
const validFlight=(r:GuestFlightRecord)=>!!r&&validGoalBFlightRuntimeSnapshot({domainId:'mountain',domainRevision:r.domainRevision,version:1,assembly:null,flight:r.state,launchReady:false,awaitingSky:false});
const emptyFlight=(revision:number):GuestFlightRecord=>({domainRevision:revision,state:{revision:0,inputSequence:0,flight:null}});
type Binding=Readonly<{principal:string;checkpoint:GuestCheckpoint;expiresAt:number}>;
const validCheckpoint=(c:GuestCheckpoint)=>!!c&&typeof c.domain==='string'&&/^[a-z0-9][a-z0-9/-]{0,63}$/.test(c.domain)&&Number.isSafeInteger(c.revision)&&c.revision>=0&&
 (!c.foot||[c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite))&&
 (c.tourRail===undefined||c.domain==='town'&&!!c.foot&&!c.ride&&validOriginalTourTicket(c.tourRail)&&c.tourRail.revision===c.revision)&&
 (!c.ride||isCableRideSnapshot(c.ride)&&c.ride.domain===c.domain&&c.ride.domainRevision===c.revision);
const scopedFootDistance=(a:NonNullable<GuestCheckpoint['foot']>,b:NonNullable<GuestCheckpoint['foot']>)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
function validScopedEntry(r:CScopedEntryReceipt,c:GuestCheckpoint,principal:string){
 return !!r&&r.schemaVersion===1&&r.principalId===principal&&
  (r.group==='river'&&r.domainId==='underground/mine-2'||r.group==='city'&&r.domainId==='underground/warrior-city')&&
  r.domainId===c.domain&&r.domainRevision===c.revision&&!!c.foot&&!c.ride&&!c.tourRail&&
  Number.isSafeInteger(r.generation)&&r.generation>0&&Number.isSafeInteger(r.enteredAt)&&r.enteredAt>=0&&
  [r.envelopeSha256,r.registrySha256,r.sourceRevisionSha256,r.newOwnerHash].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x));
}
function cookieEntries(req:IncomingMessage,name:string){
 return (req.headers.cookie??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));
}
function tokenFrom(req:IncomingMessage,name:string){
 const entries=cookieEntries(req,name);
 if(entries.length!==1)return;
 const token=entries[0]!.slice(name.length+1);return tokenPattern.test(token)?token:undefined;
}
const digest=(t:string)=>createHash('sha256').update(t).digest('hex');

/** Single-writer local durable guest authority. Opaque bearer never stored in
 * ledger; only SHA-256 filename. HttpOnly/SameSite cookie, explicit expiry,
 * revocation, atomic file replace, synchronous CAS before network acceptance.
 * A crash leaving the owner lock requires operator recovery, not unsafe reuse. */
export function createAnonymousGuestLedger(dir:string,options:{secureCookie:boolean;previewCookie?:boolean;now?:()=>number}){
 const previewCookie=options.previewCookie===true;
 if(previewCookie&&!options.secureCookie)throw Error('The isolated preview guest cookie requires HTTPS');
 const cookieName=previewCookie?previewGuestCookieName:guestCookieName;
 const now=options.now??Date.now;
 const lockPath=join(dir,'.guest-writer.lock');
 const lock=openSync(lockPath,'wx',0o600);
 try{writeFileSync(lock,String(process.pid));fsyncSync(lock);}catch(e){closeSync(lock);unlinkSync(lockPath);throw e;}
 const active=new Map<string,{hash:string;owner:object}>();
 const principalIndex=new Map<string,string>();
 const committed=createCommittedGuestRowCache<GuestRow>();
 // Derived occupancy metadata only, never a second authentication or write
 // authority. Lazily rebuild under the existing exclusive writer lock.
 type ContactRow=Readonly<{principalId:string;domainId:string;expiresAt:number;foot?:NonNullable<GuestCheckpoint['foot']>}>;
 let domainIndex:Map<string,Map<string,ContactRow>>|undefined;
 const indexedDomain=new Map<string,string>();
 function indexRow(index:Map<string,Map<string,ContactRow>>,row:GuestRow,hash:string){
  principalIndex.set(row.principal,hash);
  const old=indexedDomain.get(row.principal);
  if(old!==undefined){const group=index.get(old);group?.delete(row.principal);if(!group?.size)index.delete(old);indexedDomain.delete(row.principal);}
  if(row.revoked)return;
  const c=row.checkpoint,group=index.get(c.domain)??new Map<string,ContactRow>();
  group.set(row.principal,{principalId:row.principal,domainId:c.domain,expiresAt:row.expiresAt,foot:c.foot&&structuredClone(c.foot)});
  index.set(c.domain,group);indexedDomain.set(row.principal,c.domain);
 }
 function ensureDomainIndex(){
  if(domainIndex)return domainIndex;
  const next=new Map<string,Map<string,ContactRow>>();
  // Do not fill/evict the live auth cache with every inactive guest.
  indexedDomain.clear();
  try{
   for(const file of readdirSync(dir)){
    if(!/^[a-f0-9]{64}\.json$/.test(file))continue;
    const key=file.slice(0,-5),row=readDisk(key);if(row)indexRow(next,row,key);
   }
  }catch(error){indexedDomain.clear();throw error;}
  return domainIndex=next;
 }
 let closed=false;
 const path=(hash:string)=>join(dir,hash+'.json');
 function read(hash:string):GuestRow|undefined{
  if(closed)return;
  return committed.read(hash,()=>readDisk(hash));
 }
 function readDisk(hash:string):GuestRow|undefined{
  if(closed||!existsSync(path(hash)))return;
  const r=JSON.parse(readFileSync(path(hash),'utf8')) as GuestRow;
  if(r.version!==1||(r.skyWalk!==undefined&&(!Number.isInteger(r.skyWalk)||r.skyWalk<0||r.skyWalk>7))||(r.skyDream!==undefined&&!validSkyDreamMask(r.skyDream))||(r.skyDreamEnded!==undefined&&(r.skyDreamEnded!==true||r.skyDream!==15))||!principalPattern.test(r.principal)||!Number.isSafeInteger(r.expiresAt)||typeof r.revoked!=='boolean'||!validCheckpoint(r.checkpoint)||
   r.spentFuelSeconds!==undefined&&(!Number.isFinite(r.spentFuelSeconds)||r.spentFuelSeconds<0)||
   (r.flight!==undefined&&(!validFlight(r.flight)||r.flight.domainRevision>r.checkpoint.revision))||
   (r.wing!==undefined&&(!validSkyWingRecord(r.wing)||r.wing.domainRevision>r.checkpoint.revision))||
   (r.cScopedEntry!==undefined&&(!previewCookie||!validScopedEntry(r.cScopedEntry,r.checkpoint,r.principal))))throw Error('Invalid guest ledger record');
  return r;
 }
 function write(hash:string,row:GuestRow){
  if(closed)throw Error('Guest ledger closed');
  const temp=join(dir,hash+'.'+randomBytes(8).toString('hex')+'.tmp');
  const fd=openSync(temp,'wx',0o600);
  try{try{writeFileSync(fd,JSON.stringify(row));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,path(hash));}catch(e){try{unlinkSync(temp);}catch{}throw e;}
  committed.publish(hash,row);
  principalIndex.set(row.principal,hash);
  if(domainIndex)indexRow(domainIndex,row,hash);
 }
 function verifiedToken(token:string|undefined){
  if(!token)return;
  const hash=digest(token),row=read(hash);
  if(!row||row.revoked||row.expiresAt<=now())return;
  return {hash,row};
 }
 function verified(req:IncomingMessage){return verifiedToken(tokenFrom(req,cookieName));}
 function bind(req:IncomingMessage,owner:object):Binding|undefined{
  const auth=verified(req);if(!auth||active.has(auth.row.principal))return;
  active.set(auth.row.principal,{hash:auth.hash,owner});
  principalIndex.set(auth.row.principal,auth.hash);
  return {principal:auth.row.principal,checkpoint:structuredClone(auth.row.checkpoint),expiresAt:auth.row.expiresAt};
 }
 function current(principal:string,owner?:object){
  const entry=active.get(principal);if(!entry||(owner&&entry.owner!==owner))return;
  const row=read(entry.hash);if(!row||row.principal!==principal||row.revoked||row.expiresAt<=now())return;
  return {entry,row};
 }
 function commit(principal:string,owner:object,expected:GuestCheckpoint,next:GuestCheckpoint){
  if(expected.tourRail!==undefined||next.tourRail!==undefined)return false;
  const auth=current(principal,owner);if(!auth||auth.row.cScopedEntry||!validCheckpoint(next)||JSON.stringify(auth.row.checkpoint)!==JSON.stringify(expected))return false;
  if(next.revision<expected.revision||next.revision>expected.revision+1)return false;
  const endsDream=expected.domain==='sky'&&next.domain!=='sky'&&next.revision===expected.revision+1&&auth.row.skyDream===15;
  write(auth.entry.hash,{...auth.row,checkpoint:structuredClone(next),...(endsDream?{skyDreamEnded:true as const}:{})});return true;
 }
 /** The same isolated guest row, same lock, same atomic checkpoint CAS.
  * Ordinary walking/transfer cannot bypass an outstanding aperture receipt. */
 function scopedEntryFor(principal:string,owner:object){
  if(!previewCookie)return;const r=current(principal,owner)?.row.cScopedEntry;
  return r&&structuredClone(r);
 }
 function commitScopedEntry(principal:string,owner:object,expected:GuestCheckpoint,prior:CScopedEntryReceipt|undefined,next:CScopedEntryReceipt|undefined,guard:()=>boolean){
  if(!previewCookie||Boolean(prior)===Boolean(next))return false;
  const auth=current(principal,owner);
  if(!auth||JSON.stringify(auth.row.checkpoint)!==JSON.stringify(expected)||JSON.stringify(auth.row.cScopedEntry)!==JSON.stringify(prior)||next&&!validScopedEntry(next,expected,principal)||!guard())return false;
  const live=current(principal,owner);if(!live||JSON.stringify(live.row)!==JSON.stringify(auth.row))return false;
  const {cScopedEntry:_old,...row}=live.row;
  write(live.entry.hash,next?{...row,cScopedEntry:structuredClone(next)}:row);return true;
 }
 function commitScopedStep(principal:string,owner:object,expected:GuestCheckpoint,next:GuestCheckpoint,receipt:CScopedEntryReceipt,guard:()=>boolean){
  if(!previewCookie||!expected.foot||!next.foot||!validCheckpoint(next)||!validScopedEntry(receipt,next,principal)||
    next.domain!==expected.domain||next.revision!==expected.revision||expected.ride||expected.tourRail||scopedFootDistance(expected.foot,next.foot)>.7+1e-9)return false;
  const auth=current(principal,owner);
  if(!auth||JSON.stringify(auth.row.checkpoint)!==JSON.stringify(expected)||JSON.stringify(auth.row.cScopedEntry)!==JSON.stringify(receipt)||!guard())return false;
  const live=current(principal,owner);if(!live||JSON.stringify(live.row)!==JSON.stringify(auth.row))return false;
  write(live.entry.hash,{...live.row,checkpoint:structuredClone(next)});return true;
 }
 function durableScopedEntries(){
  if(!previewCookie)return [];
  if(closed)throw Error('Scoped occupancy writer closed');
  const entries:CScopedEntryReceipt[]=[];
  // No expiry/revocation/contact-index filtering. Even disconnected guests
  // hold the generation until an authenticated safe-source release.
  for(const file of readdirSync(dir)){
   if(!/^[a-f0-9]{64}\.json$/.test(file))continue;
   const r=readDisk(file.slice(0,-5));if(r?.cScopedEntry)entries.push(structuredClone(r.cScopedEntry));
  }
  return entries;
 }
 /** Same writer and CAS as walking; only authenticated host rail services may call this. */
 function commitTourRail(principal:string,owner:object,expected:GuestCheckpoint,next:GuestCheckpoint,guard:()=>boolean){
  if(expected.domain!=='town'||next.domain!=='town'||next.revision!==expected.revision||expected.ride||next.ride||
     !expected.foot||!next.foot||!validCheckpoint(next)||Boolean(expected.tourRail)===Boolean(next.tourRail))return false;
  if(next.tourRail&&JSON.stringify(expected.foot)!==JSON.stringify(next.foot))return false;
  const before=current(principal,owner);if(!before||JSON.stringify(before.row.checkpoint)!==JSON.stringify(expected)||!guard())return false;
  const auth=current(principal,owner);if(!auth||JSON.stringify(auth.row.checkpoint)!==JSON.stringify(expected))return false;
  write(auth.entry.hash,{...auth.row,checkpoint:structuredClone(next)});return true;
 }
 /** Fuel grants remain monotone in F2's inventory. Only this guest row
  * records expenditure; the effective balance is grants minus spent.
  * Flight snapshot, expenditure and mountain touchdown share one rename.
  * This avoids a two-file debit/landing transaction and survives reconnect. */
 function flightFor(principal:string,owner:object){
  const auth=current(principal,owner);if(!auth||auth.row.checkpoint.domain!=='mountain')return;
  const {checkpoint,flight}=auth.row;
  return structuredClone(flight?.domainRevision===checkpoint.revision?flight:emptyFlight(checkpoint.revision));
 }
 function availableFuel(principal:string,owner:object,granted:number){
  const auth=current(principal,owner),spent=auth?.row.spentFuelSeconds??0;
  if(!auth||!Number.isFinite(granted)||granted<spent)return;
  return granted-spent;
 }
 function commitFlight(principal:string,owner:object,expectedCheckpoint:GuestCheckpoint,expected:GuestFlightRecord,
  next:GuestFlightRecord,granted:number,landing:GuestCheckpoint['foot']|undefined,guard:()=>boolean):GuestCheckpoint|undefined{
  const auth=current(principal,owner);if(!auth)return;
  const row=auth.row,c=row.checkpoint,prior=row.flight?.domainRevision===c.revision?row.flight:emptyFlight(c.revision);
  if(c.domain!=='mountain'||c.ride||JSON.stringify(c)!==JSON.stringify(expectedCheckpoint)||
   JSON.stringify(prior)!==JSON.stringify(expected)||!validFlight(next)||next.domainRevision!==c.revision||
   next.state.revision!==prior.state.revision+1||next.state.inputSequence<prior.state.inputSequence||!next.state.flight)return;
  const spent=row.spentFuelSeconds??0,available=granted-spent,after=next.state.flight.fuelSeconds;
  if(!Number.isFinite(granted)||available<0||after<0||after>available+1e-7)return;
  const active=prior.state.flight&&prior.state.flight.phase!=='landed';
  if(active&&Math.abs(prior.state.flight!.fuelSeconds-available)>1e-6)return;
  if(!active&&next.state.flight.phase!=='rolling'&&next.state.flight.phase!=='airborne')return;
  if(!active&&Math.abs(after-available)>1e-6)return;
  const debit=Math.max(0,available-after);
  const checkpoint=landing?{...c,foot:{...landing}}:c;
  if(landing&&(next.state.flight.phase!=='landed'||Math.hypot(landing.east-next.state.flight.point.east,landing.north-next.state.flight.point.north,landing.height-next.state.flight.point.height)>.08)||
   !validCheckpoint(checkpoint)||!guard())return;
  // Guard may evaluate the live owner and pose; re-read before the write.
  const live=current(principal,owner);if(!live||JSON.stringify(live.row)!==JSON.stringify(row))return;
  write(auth.entry.hash,{...row,checkpoint:structuredClone(checkpoint),flight:structuredClone(next),spentFuelSeconds:spent+debit});
  return structuredClone(checkpoint);
 }
 function respond(req:IncomingMessage,res:ServerResponse){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'){res.writeHead(405).end();return;}
  const origin=req.headers.origin;
  if(origin){try{const u=new URL(origin);if(u.host!==req.headers.host||!['http:','https:'].includes(u.protocol)){res.writeHead(403).end();return;}}catch{res.writeHead(403).end();return;}}
  // No cross-site issuance or revocation via an HTML form.
  if(req.headers['x-unwritten-guest']!=='1'){res.writeHead(403).end();return;}
  try{
   const auth=verified(req);
   // Only the normal first-party HTTPS POST can migrate an existing Beta
   // guest. Never fall back from a supplied preview cookie or in bind/WS/POLL.
   const legacyToken=previewCookie&&origin?.startsWith('https://')&&!auth&&!cookieEntries(req,cookieName).length
     ?tokenFrom(req,guestCookieName):undefined;
   const legacy=verifiedToken(legacyToken); // this isolated ledger only
   if(req.url?.split('?')[0]==='/presence/guest/revoke'){
    const target=auth??legacy;
    if(target&&(active.has(target.row.principal)||target.row.cScopedEntry)){res.writeHead(409).end();return;}
    if(target)write(target.hash,{...target.row,revoked:true});
    res.setHeader('Set-Cookie',cookie('',0));res.writeHead(204).end();return;
   }
   if(auth){res.writeHead(204).end();return;}
   const remaining=legacy?Math.floor((legacy.row.expiresAt-now())/1000):0;
   if(legacyToken&&remaining>0){
    // Same opaque credential, same durable row and expiry. Never overwrite,
    // clear, or rotate the original 3.x cookie.
    res.setHeader('Set-Cookie',cookie(legacyToken,remaining));res.writeHead(204).end();return;
   }
   const token=randomBytes(32).toString('base64url'),hash=digest(token);
   write(hash,{version:1,principal:randomBytes(16).toString('hex'),expiresAt:now()+ttl,revoked:false,checkpoint:{domain:'town',revision:0}});
   res.setHeader('Set-Cookie',cookie(token,ttl/1000));res.writeHead(204).end();
  }catch{res.writeHead(503).end();}
 }
 function cookie(value:string,maxAge:number){return cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(options.secureCookie?'; Secure':'');}
 /** Internal recovery only; never expose this lookup on the wire. The
  * ledger writer lock covers the transport store as well. */
 function checkpointForPrincipal(principal:string){
  if(closed||!principalPattern.test(principal))return;
  let hash=principalIndex.get(principal);
  if(!hash){
   ensureDomainIndex();
   hash=principalIndex.get(principal);
  }
  const row=hash&&read(hash);
  if(!row||row.principal!==principal||row.revoked||row.expiresAt<=now())return;
  return structuredClone(row.checkpoint);
 }
 function skyWalkFor(owner:object,id:string){const a=current(id,owner);return a?(a.row.skyWalk??0):undefined;}
 function commitSkyWalk(owner:object,id:string,prior:GuestCheckpoint,foot:NonNullable<GuestCheckpoint['foot']>,bit:number){
  const a=current(id,owner),next={...prior,foot};if(!a||a.row.skyDreamEnded===true||prior.domain!=='sky'||prior.ride||prior.tourRail||![1,2,4].includes(bit)||!validCheckpoint(next)||JSON.stringify(a.row.checkpoint)!==JSON.stringify(prior)||((a.row.skyWalk??0)&bit))return false;
  write(a.entry.hash,{...a.row,skyWalk:(a.row.skyWalk??0)|bit,checkpoint:structuredClone(next)});return true;
 }
 function skyDreamFor(owner:object,id:string){const a=current(id,owner);return a?(a.row.skyDream??0):undefined;}
 function skyDreamActiveFor(owner:object,id:string){
  const r=current(id,owner)?.row;
  return !!r&&r.checkpoint.domain==='sky'&&!!r.checkpoint.foot&&!r.checkpoint.ride&&!r.checkpoint.tourRail&&r.skyDreamEnded!==true;
 }
 function commitSkyDream(owner:object,id:string,before:number,after:number,guard:()=>boolean){
  const a=current(id,owner),c=a?.row.checkpoint,bit=after^before;
  if(!a||!c?.foot||c.domain!=='sky'||c.ride||c.tourRail||a.row.skyDreamEnded===true||(a.row.skyDream??0)!==before||
   !validSkyDreamMask(after)||after<=before||(bit&(bit-1))!==0||!guard()||current(id,owner)?.row!==a.row)return false;
  write(a.entry.hash,{...a.row,skyDream:after});return true;
 }
 function wingFor(id:string,owner:object){
  const auth=current(id,owner),c=auth?.row.checkpoint;
  if(!auth||!c||c.domain!=='sky'||c.ride)return;
  const r=auth.row.wing;
  return structuredClone(r?.domainRevision===c.revision?r:{domainRevision:c.revision,revision:0,inputSequence:0,checkpoint:null});
 }
 function commitWing(id:string,owner:object,expectedCheckpoint:GuestCheckpoint,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean){
  const auth=current(id,owner);if(!auth)return false;
  const row=auth.row,c=row.checkpoint,old=wingFor(id,owner);
  if(c.domain!=='sky'||!c.foot||c.ride||JSON.stringify(c)!==JSON.stringify(expectedCheckpoint)||
   !old||JSON.stringify(old)!==JSON.stringify(prior)||!validSkyWingRecord(next)||next.domainRevision!==c.revision||
   next.revision!==old.revision+1||next.inputSequence<old.inputSequence||!next.checkpoint||old.checkpoint?.status==='landed'||!guard())return false;
  const live=current(id,owner);if(!live||JSON.stringify(live.row)!==JSON.stringify(row))return false;
  write(auth.entry.hash,{...row,wing:structuredClone(next)});return true;
 }
 function contactsForDomain(domain:string){
  if(closed)return [];
  const out:{principalId:string;domainId:string;foot:NonNullable<GuestCheckpoint['foot']>}[]=[];
  const time=now();
  for(const r of ensureDomainIndex().get(domain)?.values()??[]){
   if(r.expiresAt>time&&r.foot)out.push({principalId:r.principalId,domainId:domain,foot:structuredClone(r.foot)});
  }
  return out;
 }
 function acceptedDomains(){
  const ids=new Set<string>();
  if(closed)return ids;
  const time=now();
  for(const [domain,rows] of ensureDomainIndex())for(const row of rows.values())if(row.expiresAt>time){ids.add(domain);break;}
  return ids;
 }
 return {scopedEntryFor,commitScopedEntry,commitScopedStep,durableScopedEntries,skyWalkFor,commitSkyWalk,bind,commit,skyDreamFor,skyDreamActiveFor,commitSkyDream,commitTourRail,respond,checkpointForPrincipal,flightFor,availableFuel,commitFlight,wingFor,commitWing,contactsForDomain,acceptedDomains,
  principal(principal:string,owner:object){return current(principal,owner)?.row.principal;},
  ownsRequest(req:IncomingMessage,principal:string,owner:object){const token=tokenFrom(req,cookieName),entry=active.get(principal);return !!token&&entry?.owner===owner&&entry.hash===digest(token);},
  release(principal:string,owner:object){if(active.get(principal)?.owner===owner)active.delete(principal);},
  close(){if(closed)return;closed=true;active.clear();committed.clear();domainIndex?.clear();indexedDomain.clear();principalIndex.clear();closeSync(lock);unlinkSync(lockPath);}};
}
export type AnonymousGuestLedger=ReturnType<typeof createAnonymousGuestLedger>;
