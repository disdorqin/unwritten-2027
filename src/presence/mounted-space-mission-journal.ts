/** D-owned reference implementation of the durable port required by
 * `createMountedSpaceMissionRuntime` (sky-space-core/mounted-space-mission-runtime).
 *
 * It performs ONLY atomic CAS over an append-only command journal keyed by the
 * owner's departure identity. It never binds a mission, never grants a hull,
 * never reads a client boolean, and does not lower the `offline-candidate`
 * scope gate in threshold-mission.ts. The authority that owns the real
 * departure event must bind + commit the first entry (see close-d.md); until
 * then `read` returns undefined and every action/tick fails closed.
 *
 * Single-writer note: this file is D domain. Solar wires it into the mounted
 * host via tools/f4-handoff/close-d-host.patch; no public file is edited here.
 */
import {existsSync,readFileSync,writeFileSync,renameSync,openSync,closeSync,fsyncSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';

export type MissionJournalEntry=Readonly<{
  version:1;
  principal:string;
  /** Opaque bound departure identity hash; the host recomputes and compares. */
  identityHash:string;
  domainId:string;
  domainRevision:number;
  /** Last CAS-accepted input sequence; monotonic, never a client tick. */
  inputSequence:number;
  /** Append-only accepted control/tick commands, replayed by the host reducer. */
  commands:readonly Readonly<{sequence:number;kind:'controls'|'release'|'tick';payload?:unknown}>[];
  /** Host-supplied net hull clearance proof at the last accepted tick. */
  hullClearDigest?:string;
}>;
const principalPattern=/^[a-f0-9]{32}$/;
const sha=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const valid=(e:unknown):e is MissionJournalEntry=>{
 if(!e||typeof e!=='object')return false;
 const r=e as MissionJournalEntry;
 return r.version===1&&typeof r.principal==='string'&&principalPattern.test(r.principal)&&typeof r.identityHash==='string'&&/^[a-f0-9]{64}$/.test(r.identityHash)&&
  typeof r.domainId==='string'&&Number.isSafeInteger(r.domainRevision)&&r.domainRevision>=0&&
  Number.isSafeInteger(r.inputSequence)&&r.inputSequence>=0&&Array.isArray(r.commands)&&
  // 6000 is the reducer tick limit, not the combined tick + input log limit.
  r.commands.length<=24000&&r.commands.every(c=>!!c&&typeof c==='object'&&Number.isSafeInteger(c.sequence)&&c.sequence>=0&&['controls','release','tick'].includes(c.kind))&&
  (r.hullClearDigest===undefined||typeof r.hullClearDigest==='string'&&/^[a-f0-9]{64}$/.test(r.hullClearDigest));
};

export function createSpaceMissionJournal(dir:string){
 const pathFor=(principal:string)=>join(dir,principal+'.mission.json');
 function readStrict(principal:string):MissionJournalEntry|undefined{
  if(!principalPattern.test(principal))return;
  const p=pathFor(principal);
  if(!existsSync(p))return;
  const e=JSON.parse(readFileSync(p,'utf8'));
  if(!valid(e)||e.principal!==principal)throw Error('Invalid persisted space mission journal');
  return e;
 }
 return {
  /** Only the bound owner's own entry; undefined means no accepted mission. */
  read(principal:string):MissionJournalEntry|undefined{
   try{return readStrict(principal);}catch{return;}
  },
  /** Mounted readers must distinguish absent state from corrupt state, so a
   * damaged active flight never silently becomes an ordinary walking guest. */
  readStrict,
  /** CAS: the caller passes the exact prior entry it read; atomic file replace
   * plus an in-content digest prevents a stale writer from advancing state. */
  commit(prior:MissionJournalEntry|undefined,next:MissionJournalEntry):boolean{
   if(!valid(next))return false;
   const p=pathFor(next.principal);
   let disk:MissionJournalEntry|undefined;
   if(existsSync(p)){try{disk=JSON.parse(readFileSync(p,'utf8'));}catch{return false;}if(!valid(disk)||disk.principal!==next.principal)return false;}
   if(prior!==undefined&&!valid(prior))return false;
   const priorDigest=prior?sha(prior):null,diskDigest=disk?sha(disk):null;
   if(priorDigest!==diskDigest)return false;
   if(next.domainRevision<(disk?.domainRevision??-1)||next.inputSequence<(disk?.inputSequence??-1))return false;
   // An existing departure cannot be silently rebound, truncated or rewritten.
   if(disk&&(next.identityHash!==disk.identityHash||next.commands.length<disk.commands.length||disk.commands.some((c,i)=>sha(c)!==sha(next.commands[i]))))return false;
   const tmp=p+'.'+process.pid+'.'+randomBytes(8).toString('hex')+'.tmp';
   let fd:number|undefined,created=false;
   try{
    fd=openSync(tmp,'wx',0o600);created=true;writeFileSync(fd,JSON.stringify(next));fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(tmp,p);return true;
   }catch{if(fd!==undefined)try{closeSync(fd);}catch{}if(created)try{unlinkSync(tmp);}catch{}return false;}
  },
  /** Type-only helper for hosts to prove a command is well formed. */
  valid,
 };
}
