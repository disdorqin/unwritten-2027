/** Production X01 mission host.
 *
 * This is the missing runtime owner behind `mountedSpaceMission`: it holds the
 * durable accepted departure, certifies real static-hull clearance from the
 * pinned X01 sources, and exposes the existing D22 reducer through
 * `createDurableMountedSpaceMission`. It never mints a departure by itself and
 * never reads a client boolean; `authorizeDeparture` is called only by the
 * production server after it has checked its own state, and `admit` is called
 * only from that authorized path.
 */
import {closeSync,existsSync,fsyncSync,openSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {x01CockpitFoot,type X01SeatFoot,type X01SeatContext,type X01SeatStatus} from '../../../src/shared/world-v4/space/x01-seat-wire.ts';
export {x01CockpitFoot,type X01SeatContext,type X01SeatStatus};
import {createHash,randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {originalX01Prelaunch,X01_BERTH_HANDOFF_TICK,type X01DynamicBerthReservation,type X01DynamicBerthPort} from './x01-prelaunch.ts';
import {loadX01StaticHull} from '../../asset-pipeline/import-source/sky-space-core/x01-static-hull.ts';
import {createDurableMountedSpaceMission,type AcceptedDeparture,type DurableSpaceOwner} from '../../asset-pipeline/import-source/sky-space-core/durable-mounted-space-mission.ts';
import {requestOriginalX01Departure,type X01DeparturePorts as OriginalDeparturePorts} from '../../asset-pipeline/import-source/sky-space-core/x01-mounted-departure-read.ts';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks.ts';
import {THRESHOLD_MISSION_REV} from '../../asset-pipeline/import-source/sky-space-core/threshold-mission.ts';
import {MISSION_REV} from '../../asset-pipeline/import-source/sky-space-core/mission-session.ts';
import {newFlight,DT} from '../../asset-pipeline/import-source/sky-space-core/flight.ts';
import {DOCK,SYSTEM} from '../../asset-pipeline/import-source/sky-space-core/system.ts';
import {Vec,reframe,vec3} from '../../asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {HullMotion} from '../../asset-pipeline/import-source/sky-space-core/hull-terminal.ts';
import type {MountedSpaceMissionRuntime} from '../../../src/presence/mounted-space-mission.js';

const REGISTRY_CANDIDATE='assets-source/world-v4/review-d6-pre/registry-candidate.json';
const principalPattern=/^[a-f0-9]{32}$/;
const hex=/^[a-f0-9]{64}$/;
const idPattern=/^[A-Za-z0-9_.:/-]{1,128}$/;
const sha=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

export type X01DepartureRecord=Readonly<{
 version:1;
 physicalBerth?:true;
 principal:string;
 /** Server-canonical domain the pilot left from and its accepted revision. */
 domainId:string;
 domainRevision:number;
 selectionDigest:string;
 shipId:string;
 missionId:string;
 seed:string;
 departureEventId:string;
 generation:number;
 authorizedAt:number;
 /** Digest over the pinned hull identity + this record's authority fields. */
 witness:string;
}>;

export type X01DepartureRequest=Readonly<{
 domainId:string;
 domainRevision:number;
 shipId:string;
 missionId:string;
 seed:string;
 generation?:number;
}>;

export type X01SpaceMissionHost=Readonly<{
 /** Runtime to hand to `createPresenceServer({mountedSpaceMission})`. */
 mountedSpaceMission:MountedSpaceMissionRuntime;
 /** Full server-side readback for the departure path (not the client wire). */
 read(principal:string):ReturnType<ReturnType<typeof createDurableMountedSpaceMission>['read']>;
 hasDeparture(principal:string):boolean;
 /** Existing durable source motion only; corrupt journals throw/lock. */
 hasPhysicalBerthMotion(principal:string):boolean;
 physicalBerthState():'pending'|'departed'|undefined;
 physicalBerthOccupied():boolean;
 /** Immutable generation selection digest; never a client hash. */
 sourceSelectionDigest():string;
 /** Write the durable departure for an already-authorized pilot. */
 authorizeDeparture(principal:string,request:X01DepartureRequest,now:number,guard?:()=>boolean):X01DepartureRecord|undefined;
 /** Bind the accepted mission. Only this host may call it. */
 canStartBerth(principal:string,revision:number,epoch:number,lease:X01MountedThresholdLease):boolean;
 admit(principal:string,guard:()=>boolean,lease?:X01MountedThresholdLease):boolean;
 disconnect(principal:string):void;
 dispose():void;
}>;

function validRecord(raw:unknown):raw is X01DepartureRecord{
 if(!raw||typeof raw!=='object')return false;
 const r=raw as X01DepartureRecord;
 return r.version===1&&(r.physicalBerth===undefined||r.physicalBerth===true)&&typeof r.principal==='string'&&principalPattern.test(r.principal)&&
  typeof r.domainId==='string'&&idPattern.test(r.domainId)&&Number.isSafeInteger(r.domainRevision)&&r.domainRevision>=0&&
  typeof r.selectionDigest==='string'&&hex.test(r.selectionDigest)&&
  typeof r.shipId==='string'&&idPattern.test(r.shipId)&&typeof r.missionId==='string'&&idPattern.test(r.missionId)&&
  typeof r.seed==='string'&&r.seed.length>0&&typeof r.departureEventId==='string'&&idPattern.test(r.departureEventId)&&
  Number.isSafeInteger(r.generation)&&r.generation>0&&Number.isFinite(r.authorizedAt)&&
  typeof r.witness==='string'&&hex.test(r.witness);
}

export function createX01SpaceMissionHost(options:{dir:string;read?:(file:string)=>Uint8Array;requireDynamicBerth?:boolean;dynamicBerth?:X01DynamicBerthPort}):X01SpaceMissionHost{
 const read=options.read??(file=>readFileSync(file));
 // Pinned source closure. A drifted or edited asset throws here, never opens.
 const hull=loadX01StaticHull(read);
 const original=options.requireDynamicBerth?originalX01Prelaunch(hull,read):undefined;
 // The reducer binds the accepted selection digest; it is the same pinned
 // candidate registry the voyage proofs use, never a per-run value.
 const selectedDigest=createHash('sha256').update(read(REGISTRY_CANDIDATE)).digest('hex');
 const selectionDigest=()=>selectedDigest;
 let disposed=false,physicalJournalPresent:boolean|undefined;
 const pathFor=(principal:string)=>join(options.dir,principal+'.x01-departure.json');
 const witnessFor=(r:Omit<X01DepartureRecord,'witness'>)=>sha(['uw.x01.departure.v1',THRESHOLD_GRAPH,THRESHOLD_PROOF,r.principal,r.domainId,
   r.domainRevision,r.selectionDigest,r.shipId,r.missionId,r.seed,r.departureEventId,r.generation,...(r.physicalBerth?['physical-berth-v1']:[])]);

 function readRecord(principal:string):X01DepartureRecord|undefined{
  if(disposed||!principalPattern.test(principal))return;
  const path=pathFor(principal);
  if(!existsSync(path))return;
  const raw=JSON.parse(readFileSync(path,'utf8')) as unknown;
  if(!validRecord(raw)||raw.principal!==principal)throw Error('Invalid persisted X01 departure');
  if(witnessFor(raw)!==raw.witness)throw Error('X01 departure witness mismatch');
  return raw;
 }
 function readQuiet(principal:string){try{return readRecord(principal);}catch{return;}}
 type Motion=Readonly<{reservation:X01DynamicBerthReservation;tick:number;witness:string}>;
 const motionPath=(principal:string)=>join(options.dir,principal+'.x01-berth-motion.json');
 const motionWitness=(record:X01DepartureRecord,reservation:X01DynamicBerthReservation,tick:number)=>sha(['uw.x01.berth-motion.v1',record.witness,reservation,tick]);
 function readMotion(record:X01DepartureRecord):Motion|undefined{
  const file=motionPath(record.principal);if(!existsSync(file))return;
  const m=JSON.parse(readFileSync(file,'utf8')) as Motion,r=m.reservation;
  if(!r||r.principal!==record.principal||r.epoch!==record.generation||r.domainRevision!==record.domainRevision||r.selectionDigest!==record.selectionDigest||
   typeof r.id!=='string'||typeof r.visualLease!=='string'||typeof r.supportLease!=='string'||!idPattern.test(r.id)||!idPattern.test(r.visualLease)||!idPattern.test(r.supportLease)||r.visualLease===r.supportLease||
   !Number.isSafeInteger(m.tick)||m.tick<0||m.tick>X01_BERTH_HANDOFF_TICK||m.witness!==motionWitness(record,r,m.tick))throw Error('X01 physical berth journal identity');
  return m;
 }
 function writeMotion(record:X01DepartureRecord,reservation:X01DynamicBerthReservation,tick:number,prior:Motion|undefined){
  const current=readMotion(record);
  if(current?.witness!==prior?.witness||tick!==(prior?prior.tick+1:0))return false;
  const next:Motion={reservation,tick,witness:motionWitness(record,reservation,tick)},path=motionPath(record.principal),tmp=path+'.'+randomBytes(7).toString('hex')+'.tmp';
  let fd:number|undefined;
  try{fd=openSync(tmp,'wx',0o600);writeFileSync(fd,JSON.stringify(next));fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(tmp,path);physicalJournalPresent=true;return true;}
  catch{if(fd!==undefined)try{closeSync(fd);}catch{};try{unlinkSync(tmp);}catch{};return false;}
 }


 /** The accepted reducer handoff for this exact durable record. */
 function departureFor(record:X01DepartureRecord):AcceptedDeparture|undefined{
  if(options.requireDynamicBerth&&!record.physicalBerth)return;
  let flight;
  if(record.physicalBerth){
   const m=readMotion(record);if(!original||m?.tick!==X01_BERTH_HANDOFF_TICK)return;
   flight=original.complete(m.tick);
  }else{
   // Historical isolated reducer fixture only. Mounted production always
   // requires the physical berth and refuses this legacy 50 km handoff.
   const initial=newFlight('expedition',0),body=reframe(hull.graph,{...initial.body,frame:DOCK,position:vec3(0,50000,0),velocity:Vec.ZERO},SYSTEM,initial.tick*DT);
   flight={...initial,phase:'flight' as const,body};
  }
  return {
   identity:{revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,
    selectionDigest:record.selectionDigest,departureEventId:record.departureEventId,generation:record.generation,
    departureRevision:record.domainRevision,
    header:{revision:MISSION_REV,missionId:record.missionId,owner:record.principal,shipId:record.shipId,role:'expedition',
     mode:'defense',seed:record.seed,departureFlightTick:flight.tick}},
   flight,
   domainId:record.domainId,
   domainRevision:record.domainRevision,
  };
 }

 const owner:DurableSpaceOwner={
  readDeparture:principal=>{
   const record=readQuiet(principal);
   return record?departureFor(record):undefined;
  },
  clearHull:(_state,motion:HullMotion)=>{
   // Actual pinned static hull, never a client bit and never a target boolean.
   if(!hull.staticClear(motion))return;
   return sha(['uw.x01.hull.v1',THRESHOLD_GRAPH,THRESHOLD_ASSET_DIGEST,motion]);
  },
  verifyHistoricalHull:(_state,motion:HullMotion,witness:string)=>hull.staticClear(motion)&&witness===sha(['uw.x01.hull.v1',THRESHOLD_GRAPH,THRESHOLD_ASSET_DIGEST,motion]),
 };

 if(!options.dir)throw Error('X01 host requires a durable guest directory');
 const durable=createDurableMountedSpaceMission(options.dir,owner);
 function hasPhysicalBerthMotion(principal:string){
  if(disposed||!principalPattern.test(principal))throw Error('Invalid X01 physical berth owner');
  const record=readRecord(principal);if(!existsSync(motionPath(principal)))return false;
  if(!record?.physicalBerth||record.domainId!=='weiyang-hub'||record.shipId!==x01ExpeditionShip||record.selectionDigest!==selectedDigest||!readMotion(record))throw Error('Orphan/mismatched X01 physical berth journal');
  return true;
 }
 function physicalBerthState(){
  if(disposed)throw Error('X01 host closed');
  let departure:'pending'|'departed'|undefined;
  for(const file of readdirSync(options.dir)){
   if(!file.endsWith('.x01-berth-motion.json'))continue;
   const id=file.slice(0,-'.x01-berth-motion.json'.length);
   if(!principalPattern.test(id)||!hasPhysicalBerthMotion(id)||departure)throw Error('Invalid/multiple durable X01 berth owners');
   const record=readRecord(id)!,motion=readMotion(record)!;
   departure=motion.tick===X01_BERTH_HANDOFF_TICK&&durable.read(id)?'departed':'pending';
  }
  return departure;
 }
 function physicalBerthOccupied(){
  if(disposed)return true;
  // Existing single writer is authoritative. First selection scans ONLY the
  // X01 journal directory. Subsequent own motion commits atomically set true.
  if(physicalJournalPresent!==undefined)return physicalJournalPresent;
  try{return physicalJournalPresent=physicalBerthState()!==undefined;}catch{return physicalJournalPresent=true;}
 }

 function pending(c:import('../../../src/presence/mounted-space-mission.js').SpaceMissionContact){
  if(!options.requireDynamicBerth||!c.connected)return;
  const record=readRecord(c.principalId);
  if(!record?.physicalBerth||record.domainId!==c.domainId||record.domainRevision!==c.domainRevision||durable.read(c.principalId))return;
  const motion=readMotion(record);if(!motion)return;
  return {record,motion};
 }
 const physicalRuntime:MountedSpaceMissionRuntime={
  blocksMotion(c){return !!pending(c)||durable.runtime.blocksMotion(c);},
  action(c,raw,time){return !pending(c)&&durable.runtime.action(c,raw,time);},
  tick(c,time){
   const p=pending(c);if(!p)return durable.runtime.tick(c,time);
   if(!original||!options.dynamicBerth||!c.fresh)return false;
   const {record,motion}=p,reservation=motion.reservation;
   if(motion.tick===X01_BERTH_HANDOFF_TICK){
    return options.dynamicBerth.finish(reservation,original.pose(motion.tick),()=>durable.admit(c.principalId,()=>{
     const accepted=readMotion(record);return accepted?.witness===motion.witness;
    }));
   }
   return options.dynamicBerth.advance(reservation,original.pose(motion.tick),original.pose(motion.tick+1),()=>writeMotion(record,reservation,motion.tick+1,motion));
  },
  snapshot(c){
   const p=pending(c);if(!p||!original)return durable.runtime.snapshot(c);
   const {record,motion}=p,pose=original.pose(motion.tick);
   return {phase:'berth-prelaunch',domainId:record.domainId,domainRevision:record.domainRevision,missionId:record.missionId,shipId:record.shipId,generation:record.generation,departureEventId:record.departureEventId,tick:motion.tick,heightDelta:pose.heightDelta,foldFraction:pose.foldFraction};
  },
  disconnect:principal=>durable.runtime.disconnect(principal),
 };
 const host:X01SpaceMissionHost={
  mountedSpaceMission:options.requireDynamicBerth?physicalRuntime:durable.runtime,
  read:principal=>disposed?undefined:durable.read(principal),
  hasPhysicalBerthMotion,physicalBerthState,physicalBerthOccupied,
  hasDeparture:principal=>!!readQuiet(principal),
  sourceSelectionDigest:selectionDigest,
  authorizeDeparture(principal,request,now,guard=()=>true){
   if(disposed||!principalPattern.test(principal)||!guard()||options.requireDynamicBerth&&!options.dynamicBerth)return;
   if(!request||typeof request.domainId!=='string'||!idPattern.test(request.domainId))return;
   if(!Number.isSafeInteger(request.domainRevision)||request.domainRevision<0)return;
   if(typeof request.shipId!=='string'||!idPattern.test(request.shipId))return;
   if(typeof request.missionId!=='string'||!idPattern.test(request.missionId))return;
   if(typeof request.seed!=='string'||!request.seed.length||request.seed.length>64)return;
   if(!Number.isFinite(now)||request.generation!==undefined&&(!Number.isSafeInteger(request.generation)||request.generation<=0))return;
   // One departure per principal; a restart resumes the same ship, never a second one.
   const existing=readQuiet(principal);
   if(existing)return existing;
   const base={version:1 as const,...(options.requireDynamicBerth?{physicalBerth:true as const}:{}),principal,domainId:request.domainId,domainRevision:request.domainRevision,
    selectionDigest:selectionDigest(),shipId:request.shipId,missionId:request.missionId,seed:request.seed,
    departureEventId:'x01-departure-'+principal.slice(0,12)+'-'+randomBytes(6).toString('hex'),generation:request.generation??1,authorizedAt:now};
   const record:X01DepartureRecord=Object.freeze({...base,witness:witnessFor(base)});
   const path=pathFor(principal),tmp=path+'.'+process.pid+'.'+randomBytes(7).toString('hex')+'.tmp';
   let fd:number|undefined,created=false;
   try{
    fd=openSync(tmp,'wx',0o600);created=true;writeFileSync(fd,JSON.stringify(record));fsyncSync(fd);closeSync(fd);fd=undefined;
    if(!guard()){unlinkSync(tmp);return;}
    renameSync(tmp,path);
   }catch{
    if(fd!==undefined)try{closeSync(fd);}catch{}
    if(created)try{unlinkSync(tmp);}catch{}
    return;
   }
   return record;
  },
  canStartBerth(principal,revision,epoch,lease){return !disposed&&(!options.requireDynamicBerth||!physicalBerthOccupied()&&options.dynamicBerth?.ready(principal,revision,epoch,lease)===true);},
  admit(principal,guard,lease){
   if(disposed)return false;
   if(!options.requireDynamicBerth)return durable.admit(principal,guard);
   if(!lease||!options.dynamicBerth||!original||physicalBerthOccupied()||!guard())return false;
   const record=readRecord(principal);if(!record?.physicalBerth||record.generation!==lease.generation||record.selectionDigest!==lease.selectionDigest)return false;
   const prior=readMotion(record);if(prior)return false;
   const reserved=options.dynamicBerth.reserve(record,lease,guard,reservation=>{
    if(!guard()||reservation.principal!==record.principal||reservation.epoch!==record.generation||reservation.domainRevision!==record.domainRevision||
      reservation.selectionDigest!==record.selectionDigest||reservation.visualLease!==lease.visualLease||reservation.supportLease!==lease.supportLease||!idPattern.test(reservation.id))return false;
    return writeMotion(record,reservation,0,undefined);
   });
   // An uncommitted reservation is not an accepted departure. Do not leave
   // a dead lease epoch consuming the one actual physical departure forever.
   if(!reserved&&!readMotion(record)&&readRecord(principal)?.witness===record.witness)
    try{unlinkSync(pathFor(principal));}catch{/* fail closed on disk fault */}
   return reserved;
  },
  disconnect:principal=>{if(!disposed)durable.runtime.disconnect(principal);},
  dispose(){disposed=true;},
 };
 return Object.freeze(host);
}

/** Stable digest of the pinned hull identity, so a clearance witness cannot be
 * replayed against a different asset revision. */
const THRESHOLD_ASSET_DIGEST=sha(['uw.space.d19-threshold-v2.x01-expedition']);

/** X01 departure from the original selected expedition cockpit only.
 * The D09 read establishes a real owned cockpit near-side foot. A separate
 * explicit server seat command binds that actual epoch. The original D19
 * interlock is a second prerequisite, requiring active V/S leases. Merely
 * seeing an old station console or verifying files cannot admit departure.
 */
export const x01ExpeditionShip='x01-expedition-01' as const;
export const x01OriginalBerth='weiyang-expedition-berth' as const;
export type X01CockpitRead=Readonly<{ship:'expedition';epoch:number;domainRevision:number;foot:X01SeatFoot}>;
export type X01MountedThresholdLease=NonNullable<ReturnType<OriginalDeparturePorts['lease']>>;
export type X01DeparturePorts=Readonly<{
 host:X01SpaceMissionHost;
 earned:(principal:string,direction:'enter'|'return')=>boolean;
 /** Read ONLY the active same-principal selected cockpit from mounted D09. */
 cockpitReady:(principal:string,domainRevision:number)=>X01CockpitRead|undefined;
 /** The actual current D19 threshold lease; absence keeps launch closed. */
 thresholdLease?:(principal:string,domainRevision:number,epoch:number)=>X01MountedThresholdLease|undefined;
 canStand:(domainId:string,foot:X01SeatFoot)=>boolean;
 now?:()=>number;
}>;
const dist=(a:X01SeatFoot,b:X01SeatFoot)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);
export function createX01DepartureAuthority(ports:X01DeparturePorts){
 const seats=new Map<string,X01CockpitRead>();
 const unavailable=Object.freeze({seatable:false,seated:false,departureReady:false});
 function cockpit(principal:string,c:X01SeatContext):X01CockpitRead|undefined{
  if(!principal||!c||c.pc!==true||c.domainId!=='weiyang-hub'||!Number.isSafeInteger(c.domainRevision)||c.domainRevision<0||
     ![c.foot.east,c.foot.north,c.foot.height].every(Number.isFinite))return;
  // 'return' is the original earned read for a guest already in Weiyang.
  // 'enter' is restricted to the sky departure domain and can never work here.
  if(ports.earned(principal,'return')!==true||!ports.canStand(c.domainId,c.foot))return;
  const q=ports.cockpitReady(principal,c.domainRevision);
  if(!q||q.ship!=='expedition'||q.domainRevision!==c.domainRevision||!Number.isSafeInteger(q.epoch)||q.epoch<=0||
     ![q.foot.east,q.foot.north,q.foot.height].every(Number.isFinite)||dist(q.foot,c.foot)>.015||
     Math.hypot(q.foot.east-x01CockpitFoot.east,q.foot.north-x01CockpitFoot.north)>.18||
     Math.abs(q.foot.height-x01CockpitFoot.height)>.025)return;
  return q;
 }
 function sameSeat(principal:string,c:X01SeatContext){
  const q=cockpit(principal,c),s=seats.get(principal);
  if(!q||!s||q.epoch!==s.epoch||q.domainRevision!==s.domainRevision||dist(q.foot,s.foot)>.12){seats.delete(principal);return;}
  return q;
 }
 function seat(principal:string,c:X01SeatContext){
  try{
   const q=cockpit(principal,c);if(!q||ports.host.read(principal))return false;
   seats.set(principal,Object.freeze({...q,foot:Object.freeze({...q.foot})}));return true;
  }catch{return false;}
 }
 function attempt(principal:string,c:X01SeatContext,commit:boolean){
  let ready=false;
  const q=sameSeat(principal,c);if(!q)return false;
  const owner={principal},digest=ports.host.sourceSelectionDigest();
  const readLease=()=>{const n=sameSeat(principal,c);if(!n)return;
   const l=ports.thresholdLease?.(principal,c.domainRevision,n.epoch);
   // This is a read of actual mounted source state, not a synthesized lease.
   return l?.ship===x01ExpeditionShip&&l.berth===x01OriginalBerth&&l.generation===n.epoch&&l.selectionDigest===digest?l:undefined;
  };
  const result=requestOriginalX01Departure(owner,{
   seat:o=>{if(o!==owner)return;const n=sameSeat(principal,c);if(!n)return;
    return {principal,domainRevision:c.domainRevision,ship:x01ExpeditionShip,berth:x01OriginalBerth,
     generation:n.epoch,selectionDigest:digest,atOriginalBerth:true,pilotSeated:true,pc:true,live:true};
   },
   lease:readLease,
   departOnce(o,a,b,guard){
    if(o!==owner||!guard()||!ports.host.canStartBerth(principal,c.domainRevision,a.generation,b))return;
    ready=true;if(!commit)return; // inspect the original interlock without manufacturing a receipt
    const record=ports.host.authorizeDeparture(principal,{domainId:'weiyang-hub',domainRevision:c.domainRevision,
     shipId:x01ExpeditionShip,generation:a.generation,missionId:'x01-defense-'+principal.slice(0,8),seed:'uw-x01-campaign-'+principal.slice(0,8)},(ports.now??Date.now)(),guard);
    if(!record||record.domainId!==c.domainId||record.domainRevision!==c.domainRevision||record.shipId!==a.ship||record.generation!==a.generation||record.selectionDigest!==a.selectionDigest||!guard())return;
    if(!ports.host.read(principal)&&!ports.host.admit(principal,guard,b))return;
    return {principal,domainRevision:c.domainRevision,ship:a.ship,berth:a.berth,generation:a.generation,
     selectionDigest:a.selectionDigest,eventId:record.departureEventId,departureRevision:record.domainRevision};
   },
  });
  return commit?!!result:ready;
 }
 function depart(principal:string,c:X01SeatContext){
  try{return attempt(principal,c,true);}catch{return false;}
 }
 function status(principal:string,c:X01SeatContext):X01SeatStatus{
  try{const q=cockpit(principal,c);if(!q||ports.host.read(principal)){seats.delete(principal);return unavailable;}
   const seated=!!sameSeat(principal,c);
   return {seatable:true,seated,departureReady:seated&&attempt(principal,c,false)};
  }catch{return unavailable;}
 }
 // No player-controlled seat/launch flag is exposed. The only transition is
 // an explicit authenticated seat action using the server's accepted foot.
 return Object.assign(depart,{seat,status,disconnect:(principal:string)=>{seats.delete(principal);}});
}
