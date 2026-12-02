import {existsSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import type {GuestCheckpoint} from './anonymous-guest-ledger.js';
import type {ElevatorDeck,ElevatorFoot} from '../shared/goal-b-elevator-wire.js';
type Rider=Readonly<{id:string;domainRevision:number;foot:ElevatorFoot}>;
type Trip=Readonly<{from:ElevatorDeck;to:ElevatorDeck;startedAt:number;rider?:Rider}>;
export type WeiyangElevatorReceipt=Readonly<{revision:number;deck:ElevatorDeck;trip?:Trip}>;
type Exit=Readonly<{id:string;domainRevision:number;foot:ElevatorFoot}>;
type Pending=Readonly<{next:WeiyangElevatorReceipt;exit:Exit;source:GuestCheckpoint;target:GuestCheckpoint}>;
type Row=Readonly<{version:1;car:WeiyangElevatorReceipt;pending?:Pending}>;
export type ElevatorJournalStore=Readonly<{load():Row|undefined;save(row:Row):void}>;
const deck=(x:unknown):x is ElevatorDeck=>x==='lower'||x==='middle'||x==='upper';
const heights={lower:-6,middle:0,upper:6};
const principal=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const revision=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const foot=(p:ElevatorFoot|undefined)=>!!p&&[p.east,p.north,p.height,p.yaw].every(Number.isFinite);
const atCar=(p:ElevatorFoot|undefined,d:ElevatorDeck)=>foot(p)&&Math.abs(p!.east-256)<=1.22&&Math.abs(p!.north-256)<=1.22&&Math.abs(p!.height-heights[d])<=.025;
const duration=(t:Trip)=>1500+Math.abs(heights[t.to]-heights[t.from])/1.5*1000;
const validCar=(c:WeiyangElevatorReceipt)=>!!c&&revision(c.revision)&&deck(c.deck)&&(!c.trip||(
 c.trip.from===c.deck&&deck(c.trip.to)&&c.trip.to!==c.deck&&Number.isFinite(c.trip.startedAt)&&c.trip.startedAt>=0&&(!c.trip.rider||
 principal(c.trip.rider.id)&&revision(c.trip.rider.domainRevision)&&atCar(c.trip.rider.foot,c.trip.from))));
function validPending(car:WeiyangElevatorReceipt,p:Pending){
 const r=car.trip?.rider;
 return !!r&&!!p&&validCar(p.next)&&p.next.revision===car.revision+1&&p.next.deck===car.trip!.to&&!p.next.trip&&
 p.exit.id===r.id&&p.exit.domainRevision===r.domainRevision&&atCar(p.exit.foot,p.next.deck)&&
 p.source.domain==='weiyang-hub'&&p.source.revision===r.domainRevision&&!p.source.ride&&same(p.source.foot,r.foot)&&
 same(p.target,{...p.source,foot:p.exit.foot})&&
 p.exit.foot.east===r.foot.east&&p.exit.foot.north===r.foot.north&&p.exit.foot.yaw===r.foot.yaw;
}
const valid=(r:Row)=>!!r&&r.version===1&&validCar(r.car)&&(!r.pending||validPending(r.car,r.pending));
/** Called only by the existing guest-ledger writer. This file owns the
 * physical car, never guest identity, membership, or a second guest row. */
export function createWeiyangElevatorFileStore(dir:string):ElevatorJournalStore{
 const file=join(dir,'weiyang-elevator-v1.json');
 return {load(){if(!existsSync(file))return;const row=JSON.parse(readFileSync(file,'utf8')) as Row;if(!valid(row))throw Error('Invalid elevator journal');return row;},
  save(row){if(!valid(row))throw Error('Invalid elevator journal write');const tmp=file+'.'+randomUUID()+'.tmp';
   try{writeFileSync(tmp,JSON.stringify(row),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);}
   catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}}
 };
}
type Options=Readonly<{
 store:ElevatorJournalStore;now():number;
 /** Existing guest ledger checkpointForPrincipal; undefined means revoked,
  * expired or missing, NOT an ordinary disconnected valid identity. */
 checkpoint(id:string):GuestCheckpoint|undefined;
 /** Synchronous sole guest owner CAS. No peer may publish a new pose until
  * this journal returns; source foot must already be durably checkpointed
  * before a ride action is admitted. */
 commitGuest(id:string,source:GuestCheckpoint,target:GuestCheckpoint):boolean;
}>;
/** Durable write-ahead intent, with no second copy of accepted guest state.
 * Recovery after guest CAS but before car finalize uses the exact checkpoint.
 * An unexpected checkpoint fails closed; no arbitrary coordinate repair. */
export function createWeiyangElevatorJournal(o:Options){
 let row=o.store.load()??{version:1,car:{revision:0,deck:'middle'}} as Row;
 if(!valid(row))throw Error('Invalid recovered elevator journal');
 const save=(next:Row)=>{o.store.save(next);row=next;};
 function reconcile(){
  const p=row.pending;
  if(p){
   const c=o.checkpoint(p.exit.id);
   if(!c||same(c,p.target))save({version:1,car:p.next});
   else if(same(c,p.source))save({version:1,car:row.car});
   else throw Error('Elevator guest checkpoint diverged from durable intent');
  }
  const t=row.car.trip;
  // A valid offline guest retains their ride. Expired/revoked identities
  // release the car only after the original physical journey ends.
  if(t?.rider&&o.now()>=t.startedAt+duration(t)&&!o.checkpoint(t.rider.id))
   save({version:1,car:{revision:row.car.revision+1,deck:t.to}});
 }
 function read(){reconcile();return structuredClone(row.car);}
 function commit(prior:WeiyangElevatorReceipt,next:WeiyangElevatorReceipt,exit:Exit|undefined,guard:()=>boolean){
  reconcile();
  if(!validCar(next)||!same(row.car,prior)||next.revision!==prior.revision+1||!guard())return false;
  const t=prior.trip;
  if(!exit){
   if(t){
    if(t.rider||next.trip||next.deck!==t.to||o.now()<t.startedAt+duration(t))return false;
   }else{
    const n=next.trip;if(!n||next.deck!==prior.deck||n.startedAt>o.now()||o.now()-n.startedAt>1000)return false;
    if(n.rider){const c=o.checkpoint(n.rider.id);if(!c||c.domain!=='weiyang-hub'||c.revision!==n.rider.domainRevision||c.ride||!same(c.foot,n.rider.foot))return false;}
   }
   save({version:1,car:structuredClone(next)});return true;
  }
  if(!t?.rider||o.now()<t.startedAt+duration(t))return false;
  const source=o.checkpoint(exit.id);if(!source)return false;
  const target={...source,foot:{...exit.foot}},pending={next:structuredClone(next),exit:structuredClone(exit),source,target};
  if(!validPending(prior,pending))return false;
  save({version:1,car:row.car,pending});
  // A throw or interrupted process leaves the intent durable; reconcile on
  // next read. A false return is not permitted to erase an actual commit.
  const committed=o.commitGuest(exit.id,source,target);
  const live=o.checkpoint(exit.id);
  if(same(live,target)){save({version:1,car:pending.next});return true;}
  if(!committed&&same(live,source)){save({version:1,car:prior});return false;}
  if(!live){save({version:1,car:pending.next});return false;}
  throw Error('Elevator guest CAS returned an inconsistent checkpoint');
 }
 return {read,commit};
}
