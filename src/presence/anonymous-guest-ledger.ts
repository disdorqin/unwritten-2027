import {createHash,randomBytes} from 'node:crypto';
import {closeSync,existsSync,fsyncSync,openSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {isCableRideSnapshot,type CableRideSnapshot} from '../shared/cable-ride.js';

export const guestCookieName='unwritten_guest_v1';
const ttl=30*24*60*60*1000;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const principalPattern=/^[a-f0-9]{32}$/;
export type GuestCheckpoint=Readonly<{domain:string;revision:number;foot?:Readonly<{east:number;north:number;height:number;yaw:number}>;ride?:CableRideSnapshot}>;
type GuestRow=Readonly<{version:1;principal:string;expiresAt:number;revoked:boolean;checkpoint:GuestCheckpoint}>;
type Binding=Readonly<{principal:string;checkpoint:GuestCheckpoint;expiresAt:number}>;
const validCheckpoint=(c:GuestCheckpoint)=>!!c&&typeof c.domain==='string'&&/^[a-z0-9][a-z0-9/-]{0,63}$/.test(c.domain)&&Number.isSafeInteger(c.revision)&&c.revision>=0&&
 (!c.foot||[c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite))&&
 (!c.ride||isCableRideSnapshot(c.ride)&&c.ride.domain===c.domain&&c.ride.domainRevision===c.revision);
function tokenFrom(req:IncomingMessage){
 const entries=(req.headers.cookie??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(guestCookieName+'='));
 if(entries.length!==1)return;
 const token=entries[0]!.slice(guestCookieName.length+1);return tokenPattern.test(token)?token:undefined;
}
const digest=(t:string)=>createHash('sha256').update(t).digest('hex');

/** Single-writer local durable guest authority. Opaque bearer never stored in
 * ledger; only SHA-256 filename. HttpOnly/SameSite cookie, explicit expiry,
 * revocation, atomic file replace, synchronous CAS before network acceptance.
 * A crash leaving the owner lock requires operator recovery, not unsafe reuse. */
export function createAnonymousGuestLedger(dir:string,options:{secureCookie:boolean;now?:()=>number}){
 const now=options.now??Date.now;
 const lockPath=join(dir,'.guest-writer.lock');
 const lock=openSync(lockPath,'wx',0o600);
 try{writeFileSync(lock,String(process.pid));fsyncSync(lock);}catch(e){closeSync(lock);unlinkSync(lockPath);throw e;}
 const active=new Map<string,{hash:string;owner:object}>();
 const principalIndex=new Map<string,string>();
 let closed=false;
 const path=(hash:string)=>join(dir,hash+'.json');
 function read(hash:string):GuestRow|undefined{
  if(closed||!existsSync(path(hash)))return;
  const r=JSON.parse(readFileSync(path(hash),'utf8')) as GuestRow;
  if(r.version!==1||!principalPattern.test(r.principal)||!Number.isSafeInteger(r.expiresAt)||typeof r.revoked!=='boolean'||!validCheckpoint(r.checkpoint))throw Error('Invalid guest ledger record');
  return r;
 }
 function write(hash:string,row:GuestRow){
  if(closed)throw Error('Guest ledger closed');
  const temp=join(dir,hash+'.'+randomBytes(8).toString('hex')+'.tmp');
  const fd=openSync(temp,'wx',0o600);
  try{try{writeFileSync(fd,JSON.stringify(row));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,path(hash));}catch(e){try{unlinkSync(temp);}catch{}throw e;}
 }
 function verified(req:IncomingMessage){
  const token=tokenFrom(req);if(!token)return;
  const hash=digest(token),row=read(hash);
  if(!row||row.revoked||row.expiresAt<=now())return;
  return {hash,row};
 }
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
  const auth=current(principal,owner);if(!auth||!validCheckpoint(next)||JSON.stringify(auth.row.checkpoint)!==JSON.stringify(expected))return false;
  if(next.revision<expected.revision||next.revision>expected.revision+1)return false;
  write(auth.entry.hash,{...auth.row,checkpoint:structuredClone(next)});return true;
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
   if(req.url?.split('?')[0]==='/presence/guest/revoke'){
    if(auth&&active.has(auth.row.principal)){res.writeHead(409).end();return;}
    if(auth)write(auth.hash,{...auth.row,revoked:true});
    res.setHeader('Set-Cookie',cookie('',0));res.writeHead(204).end();return;
   }
   if(auth){res.writeHead(204).end();return;}
   const token=randomBytes(32).toString('base64url'),hash=digest(token);
   write(hash,{version:1,principal:randomBytes(16).toString('hex'),expiresAt:now()+ttl,revoked:false,checkpoint:{domain:'town',revision:0}});
   res.setHeader('Set-Cookie',cookie(token,ttl/1000));res.writeHead(204).end();
  }catch{res.writeHead(503).end();}
 }
 function cookie(value:string,maxAge:number){return guestCookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(options.secureCookie?'; Secure':'');}
 /** Internal recovery only; never expose this lookup on the wire. The
  * ledger writer lock covers the transport store as well. */
 function checkpointForPrincipal(principal:string){
  if(closed||!principalPattern.test(principal))return;
  let hash=principalIndex.get(principal);
  if(!hash){
   for(const file of readdirSync(dir)){
    if(!/^[a-f0-9]{64}\.json$/.test(file))continue;
    const key=file.slice(0,-5),row=read(key);
    if(row)principalIndex.set(row.principal,key);
   }
   hash=principalIndex.get(principal);
  }
  const row=hash&&read(hash);
  if(!row||row.principal!==principal||row.revoked||row.expiresAt<=now())return;
  return structuredClone(row.checkpoint);
 }
 return {bind,commit,respond,checkpointForPrincipal,
  principal(principal:string,owner:object){return current(principal,owner)?.row.principal;},
  ownsRequest(req:IncomingMessage,principal:string,owner:object){const token=tokenFrom(req),entry=active.get(principal);return !!token&&entry?.owner===owner&&entry.hash===digest(token);},
  release(principal:string,owner:object){if(active.get(principal)?.owner===owner)active.delete(principal);},
  close(){if(closed)return;closed=true;active.clear();closeSync(lock);unlinkSync(lockPath);}};
}
export type AnonymousGuestLedger=ReturnType<typeof createAnonymousGuestLedger>;
