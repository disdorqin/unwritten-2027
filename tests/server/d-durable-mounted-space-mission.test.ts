import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createDurableMountedSpaceMission,type AcceptedDeparture,type DurableSpaceOwner} from '../../tools/asset-pipeline/import-source/sky-space-core/durable-mounted-space-mission';
import {THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks';
import {THRESHOLD_MISSION_REV} from '../../tools/asset-pipeline/import-source/sky-space-core/threshold-mission';
import {MISSION_REV} from '../../tools/asset-pipeline/import-source/sky-space-core/mission-session';
import {newFlight,DT} from '../../tools/asset-pipeline/import-source/sky-space-core/flight';
import {DOCK,SYSTEM} from '../../tools/asset-pipeline/import-source/sky-space-core/system';
import {loadX01StaticHull} from '../../tools/asset-pipeline/import-source/sky-space-core/x01-static-hull';
import {Vec,reframe,vec3} from '../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index';
import {createSpaceMissionJournal} from '../../src/presence/mounted-space-mission-journal';

test('typed mission journal replays actual reducer and original static hull after disconnect/restart; fixture live lease is not production admission',()=>{
 const dir=mkdtempSync(join(tmpdir(),'uw-typed-space-')),id='a'.repeat(32),foreign='b'.repeat(32);
 const hull=loadX01StaticHull(readFileSync);
 const f=newFlight('expedition',100);
 const body=reframe(hull.graph,{...f.body,frame:DOCK,position:vec3(0,50000,0),velocity:Vec.ZERO},SYSTEM,f.tick*DT);
 const accepted:AcceptedDeparture={identity:{revision:THRESHOLD_MISSION_REV,graphRevision:THRESHOLD_GRAPH,sourceProofDigest:THRESHOLD_PROOF,
  selectionDigest:'c'.repeat(64),departureEventId:'x01-test-departure',generation:1,departureRevision:1,
  header:{revision:MISSION_REV,missionId:'x01-test-mission',owner:id,shipId:'x01-test-ship',role:'expedition',mode:'defense',seed:'test-1',departureFlightTick:f.tick}},
  flight:{...f,phase:'flight',body},domainId:'weiyang-hub',domainRevision:1};
 let receipt:AcceptedDeparture|undefined,lease=true,history=true;
 const proof=(m:unknown)=>createHash('sha256').update(JSON.stringify(['isolated-test-lease',m])).digest('hex');
 const owner:DurableSpaceOwner={
  readDeparture:p=>p===id?receipt:undefined,
  clearHull:(_s,m)=>lease&&hull.staticClear(m)?proof(m):undefined,
  verifyHistoricalHull:(_s,m,p)=>history&&hull.staticClear(m)&&proof(m)===p,
 };
 const c={principalId:id,domainId:'weiyang-hub',domainRevision:1,connected:true,fresh:true};
 const controls={action:'controls',missionId:'x01-test-mission',sequence:1,pilot:{move:{x:.1,y:0,z:0},turn:{x:0,y:0,z:0},fire:false}};
 try{
  let host=createDurableMountedSpaceMission(dir,owner);
  assert.equal(host.admit(id,()=>true),false);
  assert.equal(host.runtime.blocksMotion(c),false);
  receipt=accepted;
  assert.equal(host.admit(id,()=>false),false);
  assert.equal(host.admit(id,()=>true),true);
  assert.equal(host.admit(id,()=>true),false);
  assert.equal(host.runtime.blocksMotion({...c,principalId:foreign}),false);
  assert.equal(host.runtime.action(c,controls,1000),true);
  assert.equal(host.runtime.action(c,controls,1001),false);
  assert.equal(host.runtime.tick(c,1050),true);
  const row=createSpaceMissionJournal(dir).readStrict(id)!;
  assert.equal(row.commands.length,2);assert.equal(row.inputSequence,1);assert.ok(row.hullClearDigest);
  const before=host.runtime.snapshot(c);
  lease=false;
  assert.throws(()=>host.runtime.tick(c,1100),/hull or fuel denied/);
  assert.deepEqual(createSpaceMissionJournal(dir).readStrict(id),row);
  lease=true;host.runtime.disconnect(id);
  host=createDurableMountedSpaceMission(dir,owner);
  assert.deepEqual(host.runtime.snapshot(c),before);
  assert.equal(host.runtime.action(c,controls,1200),false);
  assert.equal(host.runtime.tick(c,1250),true);
  assert.deepEqual(host.read(id)!.arena.mission.commands.at(-1)!.pilot,{move:Vec.ZERO,turn:Vec.ZERO,fire:false});
  host.runtime.disconnect(id);history=false;
  assert.throws(()=>host.runtime.blocksMotion(c),/hull or fuel denied/);
  history=true;receipt={...accepted,domainRevision:2};
  assert.throws(()=>host.runtime.blocksMotion(c),/changed authoritative departure/);
  receipt=accepted;
  assert.equal(host.runtime.blocksMotion(c),true);
  host.runtime.disconnect(id);
  const path=join(dir,id+'.mission.json'),corrupt=JSON.parse(readFileSync(path,'utf8'));
  corrupt.commands[1].payload.witness='0'.repeat(64);
  writeFileSync(path,JSON.stringify(corrupt));
  assert.throws(()=>host.runtime.blocksMotion(c),/hull or fuel denied/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
