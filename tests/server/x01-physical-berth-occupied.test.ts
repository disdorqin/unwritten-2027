import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createX01SpaceMissionHost,x01ExpeditionShip,x01OriginalBerth} from '../../tools/voxel-tavern/town-blockout/x01-space-mission-host';
import type {X01DynamicBerthPort} from '../../tools/voxel-tavern/town-blockout/x01-prelaunch';
import {THRESHOLD_ASSET,THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks';
test('actual persisted physical journal blocks old berth after process reopen; absent/invalid journal fail-safe (isolated transaction fixture)',()=>{
 const dir=mkdtempSync(join(tmpdir(),'uw-d19-occupied-')),id='a'.repeat(32),other='b'.repeat(32);
 const port:X01DynamicBerthPort={ready:()=>true,reserve:(r,l,g,c)=>g()&&c({id:'isolated-fixture',principal:r.principal,epoch:r.generation,domainRevision:r.domainRevision,selectionDigest:l.selectionDigest,visualLease:l.visualLease,supportLease:l.supportLease}),advance:()=>false,finish:()=>false};
 let host=createX01SpaceMissionHost({dir,requireDynamicBerth:true,dynamicBerth:port});
 try{
  assert.equal(host.physicalBerthState(),undefined);assert.equal(host.physicalBerthOccupied(),false);assert(!host.hasPhysicalBerthMotion(id));
  const record={domainId:'weiyang-hub',domainRevision:7,shipId:x01ExpeditionShip,missionId:'physical-occupancy-fixture',seed:'fixture-only',generation:4};
  const lease={ship:x01ExpeditionShip,berth:x01OriginalBerth,generation:4,selectionDigest:host.sourceSelectionDigest(),scope:'mounted-game',mountAllowed:true,candidateOnly:false,graph:THRESHOLD_GRAPH,proof:THRESHOLD_PROOF,visualPin:THRESHOLD_ASSET.visualSha256,supportPin:THRESHOLD_ASSET.supportSha256,visualLease:'fixture-v',supportLease:'fixture-s'};
  assert(host.authorizeDeparture(id,record,0));assert(!host.physicalBerthOccupied(),'authorization alone is not motion');assert(host.admit(id,()=>true,lease));
  assert(host.hasPhysicalBerthMotion(id));assert(host.physicalBerthOccupied());assert.equal(host.physicalBerthState(),'pending');
  host.dispose();host=createX01SpaceMissionHost({dir,requireDynamicBerth:true});assert(host.physicalBerthOccupied());assert.equal(host.physicalBerthState(),'pending');assert(!host.hasPhysicalBerthMotion(other));assert(!host.canStartBerth(id,7,4,lease));
  host.dispose();writeFileSync(join(dir,other+'.x01-berth-motion.json'),'{}');host=createX01SpaceMissionHost({dir,requireDynamicBerth:true});assert(host.physicalBerthOccupied());assert.throws(()=>host.physicalBerthState());assert.throws(()=>host.hasPhysicalBerthMotion(other));
 }finally{host.dispose();rmSync(dir,{recursive:true,force:true});}
});
