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
import {closeSync,existsSync,fsyncSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {loadX01StaticHull} from '../../asset-pipeline/import-source/sky-space-core/x01-static-hull.ts';
import {createDurableMountedSpaceMission,type AcceptedDeparture,type DurableSpaceOwner} from '../../asset-pipeline/import-source/sky-space-core/durable-mounted-space-mission.ts';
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
}>;

export type X01SpaceMissionHost=Readonly<{
 /** Runtime to hand to `createPresenceServer({mountedSpaceMission})`. */
 mountedSpaceMission:MountedSpaceMissionRuntime;
 /** Full server-side readback for the departure path (not the client wire). */
 read(principal:string):ReturnType<ReturnType<typeof createDurableMountedSpaceMission>['read']>;
 hasDeparture(principal:string):boolean;
 /** Write the durable departure for an already-authorized pilot. */
 authorizeDeparture(principal:string,request:X01DepartureRequest,now:number):X01DepartureRecord|undefined;
 /** Bind the accepted mission. Only this host may call it. */
 admit(principal:string,guard:()=>boolean):boolean;
 disconnect(principal:string):void;
 dispose():void;
}>;

function validRecord(raw:unknown):raw is X01DepartureRecord{
 if(!raw||typeof raw!=='object')return false;
 const r=raw as X01DepartureRecord;
 return r.version===1&&typeof r.principal==='string'&&principalPattern.test(r.principal)&&
  typeof r.domainId==='string'&&idPattern.test(r.domainId)&&Number.isSafeInteger(r.domainRevision)&&r.domainRevision>=0&&
  typeof r.selectionDigest==='string'&&hex.test(r.selectionDigest)&&
  typeof r.shipId==='string'&&idPattern.test(r.shipId)&&typeof r.missionId==='string'&&idPattern.test(r.missionId)&&
  typeof r.seed==='string'&&r.seed.length>0&&typeof r.departureEventId==='string'&&idPattern.test(r.departureEventId)&&
  Number.isSafeInteger(r.generation)&&r.generation>0&&Number.isFinite(r.authorizedAt)&&
  typeof r.witness==='string'&&hex.test(r.witness);
}

export function createX01SpaceMissionHost(options:{dir:string;read?:(file:string)=>Uint8Array}):X01SpaceMissionHost{
 const read=options.read??(file=>readFileSync(file));
 // Pinned source closure. A drifted or edited asset throws here, never opens.
 const hull=loadX01StaticHull(read);
 // The reducer binds the accepted selection digest; it is the same pinned
 // candidate registry the voyage proofs use, never a per-run value.
 const selectionDigest=()=>createHash('sha256').update(read(REGISTRY_CANDIDATE)).digest('hex');
 let disposed=false;
 const pathFor=(principal:string)=>join(options.dir,principal+'.x01-departure.json');
 const witnessFor=(r:Omit<X01DepartureRecord,'witness'>)=>sha(['uw.x01.departure.v1',THRESHOLD_GRAPH,THRESHOLD_PROOF,r.principal,r.domainId,
   r.domainRevision,r.selectionDigest,r.shipId,r.missionId,r.seed,r.departureEventId,r.generation]);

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

 /** The accepted reducer handoff for this exact durable record. */
 function departureFor(record:X01DepartureRecord):AcceptedDeparture|undefined{
  const flight=newFlight('expedition',0);
  const body=reframe(hull.graph,{...flight.body,frame:DOCK,position:vec3(0,50000,0),velocity:Vec.ZERO},SYSTEM,flight.tick*DT);
  return {
   identity:{revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,
    selectionDigest:record.selectionDigest,departureEventId:record.departureEventId,generation:record.generation,
    departureRevision:record.domainRevision,
    header:{revision:MISSION_REV,missionId:record.missionId,owner:record.principal,shipId:record.shipId,role:'expedition',
     mode:'defense',seed:record.seed,departureFlightTick:flight.tick}},
   flight:{...flight,phase:'flight',body},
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

 const durable=options.dir?createDurableMountedSpaceMission(options.dir,owner):undefined;
 if(!durable)throw Error('X01 host requires a durable guest directory');

 const host:X01SpaceMissionHost={
  mountedSpaceMission:{...durable.runtime,disconnect(principal:string){durable.runtime.disconnect(principal);}},
  read:principal=>disposed?undefined:durable.read(principal),
  hasDeparture:principal=>!!readQuiet(principal),
  authorizeDeparture(principal,request,now){
   if(disposed||!principalPattern.test(principal))return;
   if(!request||typeof request.domainId!=='string'||!idPattern.test(request.domainId))return;
   if(!Number.isSafeInteger(request.domainRevision)||request.domainRevision<0)return;
   if(typeof request.shipId!=='string'||!idPattern.test(request.shipId))return;
   if(typeof request.missionId!=='string'||!idPattern.test(request.missionId))return;
   if(typeof request.seed!=='string'||!request.seed.length||request.seed.length>64)return;
   if(!Number.isFinite(now))return;
   // One departure per principal; a restart resumes the same ship, never a second one.
   const existing=readQuiet(principal);
   if(existing)return existing;
   const base={version:1 as const,principal,domainId:request.domainId,domainRevision:request.domainRevision,
    selectionDigest:selectionDigest(),shipId:request.shipId,missionId:request.missionId,seed:request.seed,
    departureEventId:'x01-departure-'+principal.slice(0,12)+'-'+randomBytes(6).toString('hex'),generation:1,authorizedAt:now};
   const record:X01DepartureRecord=Object.freeze({...base,witness:witnessFor(base)});
   const path=pathFor(principal),tmp=path+'.'+process.pid+'.'+randomBytes(7).toString('hex')+'.tmp';
   let fd:number|undefined,created=false;
   try{
    fd=openSync(tmp,'wx',0o600);created=true;writeFileSync(fd,JSON.stringify(record));fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(tmp,path);
   }catch{
    if(fd!==undefined)try{closeSync(fd);}catch{}
    if(created)try{unlinkSync(tmp);}catch{}
    return;
   }
   return record;
  },
  admit:(principal,guard)=>disposed?false:durable.admit(principal,guard),
  disconnect:principal=>{if(!disposed)durable.runtime.disconnect(principal);},
  dispose(){disposed=true;},
 };
 return Object.freeze(host);
}

/** Stable digest of the pinned hull identity, so a clearance witness cannot be
 * replayed against a different asset revision. */
const THRESHOLD_ASSET_DIGEST=sha(['uw.space.d19-threshold-v2.x01-expedition']);

/** Production departure authority. Every input is a real server-side read the
 * caller already owns; the module itself never invents a foot, a seat or an
 * entitlement. Kept separate from the policy closure so it can be exercised
 * without the mounted world. */
export type X01DeparturePorts=Readonly<{
 host:X01SpaceMissionHost;
 /** Existing earned orbital read (sky dream complete, assembly installed, ignited). */
 earned:(principal:string,direction:'enter'|'return')=>boolean;
 /** Live Weiyang expedition console anchor, from the mounted hub geometry. */
 consoleAnchor:()=>{east:number;north:number;height:number}|undefined;
 /** Whether that mounted hub actually stands the guest at the given foot. */
 canStand:(domainId:string,foot:{east:number;north:number;height:number})=>boolean;
 reachM?:number;
 now?:()=>number;
}>;
export function createX01DepartureAuthority(ports:X01DeparturePorts){
 const reach=ports.reachM??3;
 return (principal:string,context:{domainId:string;domainRevision:number;foot:{east:number;north:number;height:number}}):boolean=>{
  try{
   if(!principal||!context)return false;
   if(context.domainId!=='weiyang-hub')return false;
   if(ports.earned(principal,'enter')!==true)return false;
   const anchor=ports.consoleAnchor();
   if(!anchor||![anchor.east,anchor.north,anchor.height].every(Number.isFinite))return false;
   if(Math.hypot(context.foot.east-anchor.east,context.foot.north-anchor.north,context.foot.height-anchor.height)>reach)return false;
   if(!ports.canStand('weiyang-hub',context.foot))return false;
   const record=ports.host.authorizeDeparture(principal,{domainId:'weiyang-hub',domainRevision:context.domainRevision,
    shipId:'x01-expedition-01',missionId:'x01-defense-'+principal.slice(0,8),seed:'uw-x01-campaign-'+principal.slice(0,8)},
    (ports.now??Date.now)());
   if(!record)return false;
   // An already admitted mission answers the same request with the same ship
   // instead of trying (and failing) to admit a second journal.
   if(ports.host.read(principal))return true;
   return ports.host.admit(principal,()=>ports.host.hasDeparture(principal));
  }catch{return false;}
 };
}
