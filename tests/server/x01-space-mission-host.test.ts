/** Production X01 mission host: durable departure, real pinned hull clearance
 * and the existing D22 reducer behind the presence wire contract. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createX01SpaceMissionHost} from '../../tools/voxel-tavern/town-blockout/x01-space-mission-host';
import {assistedPilot} from '../../tools/asset-pipeline/import-source/sky-space-core/combat.ts';

const dir=mkdtempSync(join(tmpdir(),'uw-x01-host-')),id='a'.repeat(32),other='b'.repeat(32);
const contact=(principal=id)=>Object.freeze({principalId:principal,domainId:'weiyang-hub',domainRevision:4,connected:true,fresh:true});
const request={domainId:'weiyang-hub',domainRevision:4,shipId:'x01-expedition-01',missionId:'x01-defense-prod',seed:'uw-x01-prod'};

test('X01 host: no departure means no mission, and nothing is minted',()=>{
 try{
  const host=createX01SpaceMissionHost({dir});
  assert.equal(host.hasDeparture(id),false);
  assert.equal(host.admit(id,()=>true),false);
  assert.equal(host.read(id),undefined);
  assert.equal(host.mountedSpaceMission.blocksMotion(contact()),false);
  assert.equal(host.mountedSpaceMission.action(contact(),{action:'controls',missionId:'x01-defense-prod',sequence:1,
   pilot:{move:{x:0,y:0,z:0},turn:{x:0,y:0,z:0},fire:false}},1000),false);
  host.dispose();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('X01 host: authorized departure opens a real mission, survives restart and stays single',()=>{
 const d=mkdtempSync(join(tmpdir(),'uw-x01-host-'));
 try{
  let host=createX01SpaceMissionHost({dir:d});
  const record=host.authorizeDeparture(id,request,1000)!;
  assert.ok(record);
  assert.equal(record.domainId,'weiyang-hub');
  assert.equal(record.generation,1);
  assert.match(record.departureEventId,/^x01-departure-/);
  // A second authorization returns the original; it never mints another ship.
  assert.equal(host.authorizeDeparture(id,{...request,shipId:'x01-other'},2000)!.shipId,'x01-expedition-01');
  // Another principal never inherits it.
  assert.equal(host.hasDeparture(other),false);
  assert.equal(host.admit(other,()=>true),false);
  assert.equal(host.admit(id,()=>false),false);
  assert.equal(host.admit(id,()=>true),true);
  assert.equal(host.admit(id,()=>true),false);
  const c=contact();
  assert.equal(host.mountedSpaceMission.blocksMotion(c),true);
  const missionId=host.read(id)!.identity.header.missionId;
  assert.equal(host.mountedSpaceMission.action(c,{action:'controls',missionId,sequence:1,
   pilot:{move:{x:.1,y:0,z:0},turn:{x:0,y:0,z:0},fire:false}},1000),true);
  assert.equal(host.mountedSpaceMission.tick(c,1050),true);
  const before=host.mountedSpaceMission.snapshot(c);
  assert.ok(before&&typeof before==='object');
  // Restart: the same durable departure and journal replay the same state.
  host.dispose();
  host=createX01SpaceMissionHost({dir:d});
  assert.equal(host.hasDeparture(id),true);
  assert.equal(host.admit(id,()=>true),false,'an existing journal cannot be admitted twice');
  assert.deepEqual(host.mountedSpaceMission.snapshot(c),before);
  host.dispose();
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('X01 host: a tampered or foreign departure record stays closed',()=>{
 const d=mkdtempSync(join(tmpdir(),'uw-x01-host-'));
 try{
  const host=createX01SpaceMissionHost({dir:d});
  const record=host.authorizeDeparture(id,request,1000)!;
  host.dispose();
  const path=join(d,id+'.x01-departure.json');
  const parsed=JSON.parse(readFileSync(path,'utf8'));
  writeFileSync(path,JSON.stringify({...parsed,shipId:'forged-ship'}));
  const reopened=createX01SpaceMissionHost({dir:d});
  // Corrupt state is surfaced as 'no departure', never as a throw that would
  // stop the host, and never as a mission.
  assert.equal(reopened.hasDeparture(id),false);
  assert.equal(reopened.admit(id,()=>true),false);
  assert.equal(reopened.mountedSpaceMission.blocksMotion(contact()),false);
  // A record whose witness is recomputed but whose principal differs is rejected.
  writeFileSync(path,JSON.stringify({...record,principal:other}));
  assert.equal(reopened.hasDeparture(id),false);
  reopened.dispose();
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('X01 host: malformed requests never create a departure',()=>{
 const d=mkdtempSync(join(tmpdir(),'uw-x01-host-'));
 try{
  const host=createX01SpaceMissionHost({dir:d});
  for(const bad of [{...request,domainId:''},{...request,domainRevision:-1},{...request,shipId:'bad id'},
   {...request,missionId:''},{...request,seed:''},{...request,seed:'x'.repeat(200)}]){
   assert.equal(host.authorizeDeparture(id,bad as typeof request,1000),undefined);
  }
  assert.equal(host.authorizeDeparture('not-a-principal',request,1000),undefined);
  assert.equal(host.hasDeparture(id),false);
  host.dispose();
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('X01 seat restricts the actual connection device and rejects invented status frames',async()=>{
 const {desktopX01Request,readX01SeatFrame}=await import('../../src/shared/world-v4/space/x01-seat-wire');
 assert.equal(desktopX01Request({'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131','sec-ch-ua-mobile':'?0'}),true);
 assert.equal(desktopX01Request({'user-agent':'Mozilla/5.0 (Linux; Android 14) Mobile Chrome/131'}),false);
 assert.equal(desktopX01Request({'user-agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)','sec-ch-ua-mobile':'?1'}),false);
 assert.equal(desktopX01Request(undefined),false);
 const s={domain:'weiyang-hub',domainRevision:4,seatable:true,seated:false,departureReady:false};
 assert.ok(readX01SeatFrame(s));assert.equal(readX01SeatFrame({...s,pc:true}),undefined);
 assert.equal(readX01SeatFrame({...s,departureReady:true}),undefined);
});
test('X01 departure uses original same-domain earned return read and explicit seat plus matching D19 active lease',async()=>{
 const {createX01DepartureAuthority,x01CockpitFoot,x01ExpeditionShip,x01OriginalBerth}=await import('../../tools/voxel-tavern/town-blockout/x01-space-mission-host');
 const {createSkyDreamOrbitalRead}=await import('../../src/presence/sky-dream-orbital-read');
 const {THRESHOLD_GRAPH,THRESHOLD_PROOF,THRESHOLD_ASSET}=await import('../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks');
 const d=mkdtempSync(join(tmpdir(),'uw-x01-seat-auth-'));
 try{
  const host=createX01SpaceMissionHost({dir:d});
  const identity={};let domain='weiyang-hub',dream=14,ignited=true,stand=true,epoch=3,ready=true;
  const earned=createSkyDreamOrbitalRead({
   active:principal=>({principal,owner:identity,domain,fresh:true,connected:true}),
   skyDreamFor:()=>dream,
   readAssembly:()=>({revision:4,installed:['booster','snow-wing','navigation-core'],ignited}),
  });
  const liveLease={ship:x01ExpeditionShip,berth:x01OriginalBerth,generation:3,selectionDigest:host.sourceSelectionDigest(),scope:'mounted-game',
   mountAllowed:true,candidateOnly:false,graph:THRESHOLD_GRAPH,proof:THRESHOLD_PROOF,
   visualPin:THRESHOLD_ASSET.visualSha256,supportPin:THRESHOLD_ASSET.supportSha256,visualLease:'fixture-v-3',supportLease:'fixture-s-3'};
  // Pure source-port fixture: the actual game host must independently own
  // both leases. This test never supplies an ordinary guest or grants live play.
  let lease:import('../../tools/voxel-tavern/town-blockout/x01-space-mission-host').X01MountedThresholdLease|undefined;
  const depart=createX01DepartureAuthority({host,earned,cockpitReady:(_id,revision)=>ready?{ship:'expedition',epoch,domainRevision:revision,foot:x01CockpitFoot}:undefined,
   thresholdLease:()=>lease,canStand:()=>stand,now:()=>5000});
  const at={domainId:'weiyang-hub',domainRevision:4,pc:true,foot:x01CockpitFoot};
  assert.equal(depart.seat(id,at),false,'dream 14 denied');
  dream=15;ignited=false;assert.equal(depart.seat(id,at),false,'not ignited denied');
  ignited=true;assert.equal(earned(id,'enter'),false);assert.equal(earned(id,'return'),true);
  assert.equal(depart.seat(id,{...at,pc:false}),false);
  assert.equal(depart.seat(id,{...at,foot:{east:254,north:209.1,height:0}}),false,'old H0 console is not a pilot');
  domain='sky';assert.equal(depart.seat(id,at),false,'wrong live domain');
  domain='weiyang-hub';stand=false;assert.equal(depart.seat(id,at),false);stand=true;
  ready=false;assert.equal(depart.seat(id,at),false);ready=true;
  assert.equal(depart(id,at),false,'no implicit seat from good foot');
  assert.equal(depart.seat(id,at),true);
  assert.deepEqual(depart.status(id,at),{seatable:true,seated:true,departureReady:false});
  assert.equal(depart(id,at),false,'missing D19 runtime lease');
  lease={...liveLease,candidateOnly:true};assert.equal(depart(id,at),false,'candidate is not a mounted lease');
  lease={...liveLease,visualPin:'a'.repeat(64)};assert.equal(depart(id,at),false,'wrong V pin');
  lease={...liveLease,supportLease:liveLease.visualLease};assert.equal(depart(id,at),false,'aliased V/S leases');
  lease={...liveLease,generation:4};assert.equal(depart(id,at),false,'foreign lease epoch');
  epoch=4;assert.equal(depart(id,at),false,'seat invalidated at selection change');
  assert.equal(host.hasDeparture(id),false);
  // Explicit re-seat and matching fixture lease prove the source contract.
  assert.equal(depart.seat(id,at),true);
  assert.deepEqual(depart.status(id,at),{seatable:true,seated:true,departureReady:true});
  assert.equal(depart(id,at),true);
  assert.equal(host.read(id)?.identity.generation,4);
  host.dispose();
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('X01 reducer victory persists per guest and is the only expedition unlock',async()=>{
 const d=mkdtempSync(join(tmpdir(),'uw-x01-campaign-'));
 try{
  let host=createX01SpaceMissionHost({dir:d});
  // No mission at all: nothing unlocks.
  assert.equal(host.read(id),undefined);
  const record=host.authorizeDeparture(id,request,1000)!;
  assert.ok(record);
  assert.equal(host.admit(id,()=>true),true);
  const c=contact();
  const state=host.read(id)!;
  assert.equal(state.arena.mission.battle.outcome,'active');
  // A foreign guest without a mission never reads a cleared campaign.
  assert.equal(host.read(other),undefined);
  // Drive the production reducer with bounded, schema-valid pilot inputs.
  // assistedPilot is only a deterministic test driver; this is not player
  // gameplay or a substitute for the browser campaign acceptance.
  for(let sequence=1;sequence<=6000;sequence++){
   const current=host.read(id)!;
   if(current.arena.terminal)break;
   const raw=assistedPilot(current.arena.mission.battle);
   const clamp=(v:number)=>Math.max(-1,Math.min(1,v));
   const vector=(v:{x:number;y:number;z:number})=>({x:clamp(v.x),y:clamp(v.y),z:clamp(v.z)});
   assert.equal(host.mountedSpaceMission.action(c,{action:'controls',missionId:record.missionId,sequence,
    pilot:{move:vector(raw.move),turn:vector(raw.turn),fire:raw.fire}},1000+sequence*50),true);
   assert.equal(host.mountedSpaceMission.tick(c,1000+sequence*50),true);
  }
  assert.equal(host.read(id)!.arena.mission.battle.outcome,'victory','the actual reducer must produce the gate-bearing terminal result');
  const victory=host.read(id)!;
  host.dispose();
  host=createX01SpaceMissionHost({dir:d});
  assert.equal(host.read(id)!.arena.mission.battle.outcome,'victory','terminal journal survives host restart');
  assert.deepEqual(host.read(id),victory);
  assert.equal(host.admit(id,()=>true),false,'victory must not mint a second ship/departure');
  // The unlock rule the policy applies: a durable accepted mission whose
  // reduced outcome is victory, read for that principal only.
  const unlocked=(principal:string,from:string,to:string)=>{
   const planets=new Set(['alien-red-landing','alien-garden-dome']);
   if(!planets.has(from)&&!planets.has(to))return false;
   try{return host.read(principal)?.arena.mission.battle.outcome==='victory';}catch{return false;}
  };
  assert.equal(unlocked(id,'weiyang-hub','alien-red-landing'),true,'earned victory opens the first landing gate');
  assert.equal(unlocked(other,'weiyang-hub','alien-red-landing'),false);
  assert.equal(unlocked(id,'town','west'),false,'unrelated pairs never unlock');
  host.dispose();
 }finally{rmSync(d,{recursive:true,force:true});}
});
