import {readFile,mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import type {createPresenceServer} from '../../src/presence/server';
import type {MountedGoalBTransportFactory,MountedGoalBTransport} from '../../src/presence/mounted-goal-b-transport-port';
import type {GuestCheckpoint,AnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import type {SkyWingRecord} from '../../src/shared/goal-b-sky-wing-wire';
import {loadGDLedgerCacheCandidate} from './gd-ledger-cache-candidate';
type CandidateLedger=AnonymousGuestLedger&{
 wingFor(id:string,owner:object):SkyWingRecord|undefined;
 commitWing(id:string,owner:object,checkpoint:GuestCheckpoint,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean):boolean;
 contactsForDomain(domain:string):readonly {principalId:string;domainId:string;foot:NonNullable<GuestCheckpoint['foot']>}[];
};
type CandidateOptions=Omit<NonNullable<Parameters<typeof createPresenceServer>[0]>,'anonymousGuest'>&{
 anonymousGuest?:CandidateLedger;
 mountedGoalBTransport?:MountedGoalBTransportFactory;
};
function editor(source:string){
 let s=source.replace(/\r\n/g,'\n');
 return {edit(old:string,next:string){if(s.split(old).length!==2)throw Error('GC source drift: '+old.slice(0,120));s=s.replace(old,next);},result:()=>s};
}
/** Review-only checked patch of the exact sole-writer ledger. The production
 * source is never overwritten by this harness. */
export function wingLedgerCandidate(source:string){
 const p=editor(source);
 p.edit("import {validGoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';","import {validGoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';\nimport {validSkyWingRecord,type SkyWingRecord} from '../shared/goal-b-sky-wing-wire.js';");
 p.edit("flight?:GuestFlightRecord;spentFuelSeconds?:number}>;","flight?:GuestFlightRecord;spentFuelSeconds?:number;wing?:SkyWingRecord}>;");
 p.edit("r.flight!==undefined&&(!validFlight(r.flight)||r.flight.domainRevision>r.checkpoint.revision))throw", "(r.flight!==undefined&&(!validFlight(r.flight)||r.flight.domainRevision>r.checkpoint.revision))||\n   (r.wing!==undefined&&(!validSkyWingRecord(r.wing)||r.wing.domainRevision>r.checkpoint.revision)))throw");
 p.edit(" return {bind,commit,respond,checkpointForPrincipal,flightFor,availableFuel,commitFlight,",` function wingFor(id:string,owner:object){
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
  for(const file of readdirSync(dir)){
   if(!/^[a-f0-9]{64}\\.json$/.test(file))continue;
   const r=read(file.slice(0,-5)),c=r?.checkpoint;
   if(r&&!r.revoked&&r.expiresAt>now()&&c?.domain===domain&&c.foot)out.push({principalId:r.principal,domainId:domain,foot:structuredClone(c.foot)});
  }
  return out;
 }
 function acceptedDomains(){
  const ids=new Set<string>();
  if(closed)return ids;
  for(const file of readdirSync(dir)){
   if(!/^[a-f0-9]{64}\\.json$/.test(file))continue;
   const r=read(file.slice(0,-5));if(r&&!r.revoked&&r.expiresAt>now())ids.add(r.checkpoint.domain);
  }
  return ids;
 }
 return {bind,commit,respond,checkpointForPrincipal,flightFor,availableFuel,commitFlight,wingFor,commitWing,contactsForDomain,acceptedDomains,`);
 return p.result();
}
/** Exact GC server candidate. Hooks only private transport events, existing
 * accepted feet, tick, lock and correction. The sole existing router remains
 * the only authority to commit a world-domain transfer. */
export function transportServerCandidate(source:string){
 const p=editor(source);
 p.edit("import type {MountedFlightFactory,MountedFlightContext} from './mounted-flight-port.js';", "import type {MountedFlightFactory,MountedFlightContext} from './mounted-flight-port.js';\nimport type {MountedGoalBTransportFactory,MountedGoalBTransport,GoalBContact} from './mounted-goal-b-transport-port.js';\nimport type {SkyWingRecord} from '../shared/goal-b-sky-wing-wire.js';");
 p.edit("  anonymousGuest?: AnonymousGuestLedger;",`  anonymousGuest?: AnonymousGuestLedger&Partial<{
    wingFor(id:string,owner:object):SkyWingRecord|undefined;
    commitWing(id:string,owner:object,checkpoint:GuestCheckpoint,prior:SkyWingRecord,next:SkyWingRecord,guard:()=>boolean):boolean;
    contactsForDomain(domain:string):readonly {principalId:string;domainId:string;foot:NonNullable<GuestCheckpoint['foot']>}[];
  }>;
  mountedGoalBTransport?:MountedGoalBTransportFactory;`);
 p.edit("  function flightBlocks(p:Peer){",`  const goalBLedger=options.anonymousGuest;
  const goalBBusy=new WeakSet<Peer>(),goalBFault=new WeakSet<Peer>(),goalBVersions=new WeakMap<Peer,number>();
  function goalBPeer(id:string){return [...peers.values()].find(p=>p.name&&p.guestPrincipal===id&&['sky','weiyang-hub'].includes(p.worldDomain)&&goalBLedger?.principal(id,p)===id);}
  function goalBContext(id:string):GoalBContact|undefined{
    const p=goalBPeer(id),r=p?.record,d=p&&worldDomains.get(p.worldDomain);
    if(!p||!r||!d||cableRideStore.get(String(p.id)))return;
    const f=presenceLocalFootToWorld(d,{east:r.east/100,north:r.north/100,height:r.height/100});
    if(!f)return;
    return {principalId:id,domainId:p.worldDomain,domainRevision:p.worldRevision,foot:{...f,yaw:r.yaw*Math.PI*2/65536},fresh:p.recordAt!==undefined&&now()>=p.recordAt&&now()-p.recordAt<=cableRidePoseMaxAgeMs,connected:true};
  }
  if(options.mountedGoalBTransport&&(!goalBLedger?.wingFor||!goalBLedger.commitWing||!goalBLedger.contactsForDomain))throw Error('Mounted Goal B needs durable guest writer ports');
  let mountedGoalB:MountedGoalBTransport|undefined;
  function goalBBlocked(p:Peer){
    if(!mountedGoalB||!p.guestPrincipal||!['sky','weiyang-hub'].includes(p.worldDomain))return false;
    try{return goalBFault.has(p)||goalBBusy.has(p)||mountedGoalB.blocksMotion(p.guestPrincipal);}catch{return true;}
  }
  function goalBContacts(){
    const byId=new Map((goalBLedger?.contactsForDomain?.('weiyang-hub')??[]).map(c=>[c.principalId,c]));
    for(const p of peers.values())if(p.guestPrincipal&&p.worldDomain==='weiyang-hub'){
      const c=goalBContext(p.guestPrincipal);if(c)byId.set(c.principalId,{principalId:c.principalId,domainId:c.domainId,foot:c.foot});
    }
    return [...byId.values()];
  }
  function goalBCorrection(p:Peer,foot:NonNullable<GuestCheckpoint['foot']>){
    const d=worldDomains.get(p.worldDomain),local=d&&worldFootToPresenceLocal(d,foot);
    if(!local)throw Error('Unsafe committed transport exit');
    p.record={id:p.id,east:Math.round(local.east*100),north:Math.round(local.north*100),height:Math.round(local.height*100),
      yaw:Math.round(((foot.yaw%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*65536)&65535,seq:((p.record?.seq??0)+1)&65535};
    p.recordAt=now();p.guestMotionAt=p.recordAt;p.version++;syncWorldResumeTicket(p);
    send(p,JSON.stringify({type:'world-domain-foot',domain:p.worldDomain,revision:p.worldRevision,version:p.version,foot}));
  }
  mountedGoalB=await options.mountedGoalBTransport?.({
    now,wallNow,context:goalBContext,checkpoint:id=>goalBLedger!.checkpointForPrincipal(id),
    checkpointWalk(id){const p=goalBPeer(id),c=goalBContext(id);if(!p||!c?.fresh||mountedGoalB?.blocksMotion(id)||!p.guestCheckpoint||p.guestCheckpoint.ride)return false;
      const cp={domain:c.domainId,revision:c.domainRevision,foot:c.foot};return persistGuest(p,cp);},
    contacts:goalBContacts,
    readWing(id){const p=goalBPeer(id);return p&&goalBLedger!.wingFor!(id,p);},
    commitWing(id,prior,next,guard){const p=goalBPeer(id),cp=p?.guestCheckpoint;if(!p||!cp)return false;
      return goalBLedger!.commitWing!(id,p,cp,prior,next,()=>goalBPeer(id)===p&&p.guestCheckpoint===cp&&guard());},
    commitGuest(id,source,target){const p=goalBPeer(id);if(!p||JSON.stringify(p.guestCheckpoint)!==JSON.stringify(source)||!goalBLedger!.commit(id,p,source,target))return false;
      p.guestCheckpoint=target;return true;},
  });
  function publishGoalB(p:Peer,exitFoot?:NonNullable<GuestCheckpoint['foot']>){
    if(!mountedGoalB||!p.guestPrincipal||!['sky','weiyang-hub'].includes(p.worldDomain)||goalBFault.has(p))return;
    try{const v=(goalBVersions.get(p)??0)+1,m=mountedGoalB.snapshot(p.guestPrincipal,p.worldRevision,v,exitFoot);
      if(m){goalBVersions.set(p,v);send(p,JSON.stringify({type:'event',...m}));}
    }catch{goalBFault.add(p);}
  }
  async function receiveGoalBAction(p:Peer,m:Record<string,unknown>){
    if(!mountedGoalB||!p.guestPrincipal||m.domainRevision!==p.worldRevision||goalBBusy.has(p)||goalBFault.has(p)||!allowEvent(p,now()))return;
    const c=goalBContext(p.guestPrincipal);if(!c?.fresh)return;
    goalBBusy.add(p);
    try{
      const r=await mountedGoalB.action(c.principalId,c.domainRevision,m.kind as 'sky-wing-action'|'weiyang-elevator-action',m.intent);
      if(peers.get(p.id)!==p||p.worldRevision!==c.domainRevision)return;
      if(r.accepted&&r.exitFoot)goalBCorrection(p,r.exitFoot);
      publishGoalB(p,r.accepted?r.exitFoot:undefined);
    }catch{
      // If the guest CAS succeeded but journal finalize failed, do not
      // resume ordinary movement from the obsolete floor. Reconnect/restart
      // reads the exact durable guest checkpoint and reconciles the journal.
      goalBFault.add(p);
    }finally{goalBBusy.delete(p);}
  }
  let lastGoalBTick=now(),goalBTickBusy=false;
  function tickGoalB(time:number){
    if(!mountedGoalB||goalBTickBusy||time-lastGoalBTick<100)return;
    lastGoalBTick=time;goalBTickBusy=true;
    const active=[...peers.values()].filter(p=>p.guestPrincipal&&['sky','weiyang-hub'].includes(p.worldDomain));
    for(const p of active)if(goalBBlocked(p))p.recordAt=time;
    void mountedGoalB.tick(active.flatMap(p=>p.guestPrincipal&&!goalBFault.has(p)?[p.guestPrincipal]:[]))
      .then(()=>{for(const p of active)if(peers.get(p.id)===p)publishGoalB(p);})
      .catch(()=>{for(const p of active)goalBFault.add(p);}).finally(()=>{goalBTickBusy=false;});
  }
  function flightBlocks(p:Peer){`);
 p.edit("    return !flightBlocks(p)||!!(p.guestPrincipal&&mountedFlight&&target==='sky'&&mountedFlight.awaitingSky(p.guestPrincipal));",`    if(goalBBlocked(p)){
      if(!p.guestPrincipal||goalBFault.has(p)||goalBBusy.has(p)||!mountedGoalB?.allowsTransfer(p.guestPrincipal,target))return false;
    }
    return !flightBlocks(p)||!!(p.guestPrincipal&&mountedFlight&&target==='sky'&&mountedFlight.awaitingSky(p.guestPrincipal));`);
 p.edit("checkpointGuestWalk(peer,true);\n    if(peer.guestPrincipal){mountedFlight?.disconnect(peer.guestPrincipal);", "checkpointGuestWalk(peer,true);\n    if(peer.guestPrincipal){mountedGoalB?.disconnect(peer.guestPrincipal);mountedFlight?.disconnect(peer.guestPrincipal);");
 p.edit("!peer.record||peer.guestCheckpoint.ride||cableRideStore.get(String(peer.id))||flightBlocks(peer))return;", "!peer.record||peer.guestCheckpoint.ride||cableRideStore.get(String(peer.id))||flightBlocks(peer)||goalBBlocked(peer))return;");
 p.edit("'summit-passport','flight-action','zodiac-star-action'].includes(String(message.kind))", "'summit-passport','flight-action','zodiac-star-action','sky-wing-action','weiyang-elevator-action'].includes(String(message.kind))");
 p.edit("      if(flightBlocks(peer)&&message.kind!=='world-domain-transfer')return;", "      if(message.kind==='sky-wing-action'||message.kind==='weiyang-elevator-action'){void receiveGoalBAction(peer,message as Record<string,unknown>);return;}\n      if((flightBlocks(peer)||goalBBlocked(peer))&&message.kind!=='world-domain-transfer')return;");
 p.edit("if(flightBlocks(peer)||refreshMountedRide(peer)||refreshUnderground(peer))return;", "if(flightBlocks(peer)||goalBBlocked(peer)||refreshMountedRide(peer)||refreshUnderground(peer))return;");
 p.edit("!flightBlocks(peer)&&!cableRideStore.get(String(peer.id))", "!flightBlocks(peer)&&!goalBBlocked(peer)&&!cableRideStore.get(String(peer.id))");
 p.edit("    tickFlights(time);", "    tickFlights(time);tickGoalB(time);");
 return p.result();
}
export async function loadGDTransportCandidate(){
 const ledger=await loadGDLedgerCacheCandidate(wingLedgerCandidate);
 const file=fileURLToPath(new URL('../../src/presence/server.ts',import.meta.url));
 const original=(await readFile(file,'utf8')).replace(/\r\n/g,'\n');
 if(original.includes('function goalBBlocked(p:Peer)')&&original.includes('tickFlights(time);tickGoalB(time);')){
  const m=await import('../../src/presence/server') as {createPresenceServer:(o:CandidateOptions)=>ReturnType<typeof createPresenceServer>};
  return {createPresenceServer:m.createPresenceServer,createAnonymousGuestLedger:ledger.createAnonymousGuestLedger as (dir:string,o:{secureCookie:boolean;now?:()=>number})=>CandidateLedger,
   original,candidate:original,ledgerOriginal:ledger.original,ledgerCandidate:ledger.candidate,dispose:ledger.dispose};
 }
 const candidate=transportServerCandidate(original);
 const root=fileURLToPath(new URL('../../.evidence/',import.meta.url));await mkdir(root,{recursive:true});
 const dir=await mkdtemp(resolve(root,'gd-transport-'));
 const path=resolve(dir,'server.ts');
 await writeFile(path,candidate.replace(/from '((?:\.\.?\/)[^']+)'/g,(_m,s:string)=>'from '+JSON.stringify(pathToFileURL(resolve(dirname(file),s.replace(/\.js$/,'.ts'))).href)),'utf8');
 try{
  const m=await import(pathToFileURL(path).href) as {createPresenceServer:(o:CandidateOptions)=>ReturnType<typeof createPresenceServer>};
  return {createPresenceServer:m.createPresenceServer,createAnonymousGuestLedger:ledger.createAnonymousGuestLedger as (dir:string,o:{secureCookie:boolean;now?:()=>number})=>CandidateLedger,
   original,candidate,ledgerOriginal:ledger.original,ledgerCandidate:ledger.candidate,dispose:async()=>{await ledger.dispose();await rm(dir,{recursive:true,force:true});}};
 }catch(e){await ledger.dispose();await rm(dir,{recursive:true,force:true});throw e;}
}
