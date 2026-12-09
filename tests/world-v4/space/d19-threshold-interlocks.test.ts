import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createThresholdExpeditionCatalog,checkThresholdExpeditionOperation,THRESHOLD_GRAPH,THRESHOLD_PROOF,THRESHOLD_ASSET,type ThresholdHostReadback} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks.ts';
import type {ExpeditionBinding,ExpeditionOperation} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-interlocks.ts';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
const B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-threshold-v2/variant.json';
const read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('D19 threshold V2 source, actual accepted feet, stance and both V/S leases bind every operation',()=>{
 const files=['d12-d19-variant-ab-compiler-receipt.json','d19-expedition-berth-route-receipt.json','d19-station-transit-envelope-receipt.json','d19-stowed-hull-corridors-receipt.json','d19-threshold-v2-berth-voyage-receipt.json','d19-threshold-v2-hull-envelope-receipt.json','d19-x01-contact-motion-receipt.json','d19-x01-contact-supplement.json','d19-x01-threshold-v2-controller-receipt.json','d19-x01-threshold-v2-feet.json','d19-x01-threshold-v2-geometry-receipt.json'].map(p=>B+p).concat(V).sort();
 const sourceRows=files.map(p=>[p,sha(p)]);assert.equal(createHash('sha256').update(JSON.stringify(sourceRows)).digest('hex'),THRESHOLD_PROOF);
 const v=read(V),f=read(B+'d19-x01-threshold-v2-feet.json'),g=read(B+'d19-x01-threshold-v2-geometry-receipt.json'),voyage=read(B+'d19-threshold-v2-berth-voyage-receipt.json');
 assert.deepEqual([v.assetId,v.sha256,v.sidecarSha256],[THRESHOLD_ASSET.assetId,THRESHOLD_ASSET.visualSha256,THRESHOLD_ASSET.supportSha256]);assert.equal(sha('public'+v.uri),v.sha256);assert.equal(sha(v.sidecar),v.sidecarSha256);
 assert(voyage.sameExactBerth&&voyage.unchangedExteriorEnvelope&&g.failures.length===0&&f.zeroResidual);
 // A fixture digest for a selected registry, distinct from source proof.
 // Only the real host can attest actual registry selection.
 const selectionDigest=sha(B+'registry-candidate.json');
 const c=createThresholdExpeditionCatalog(selectionDigest,THRESHOLD_PROOF),base=c.base;
 assert.deepEqual(base.cockpitFootENH,f.out[0]);assert.deepEqual(base.groundFootENH,f.out.at(-1));
 const b:ExpeditionBinding={shipId:'expedition-1',actorId:'pilot-1',tick:12345,generation:2,revision:8,graphRevision:THRESHOLD_GRAPH,selectionDigest};
 const common={...b,sourceProofDigest:THRESHOLD_PROOF,role:'expedition' as const,site:'candidate-x01' as const,stance:'berth' as const,localDatum:base.berthENH,selectedShipLeaseReady:true,exactPoseVerified:true,sweptHullClear:true,hatch:'closed' as const,pressureEqualized:false,gearFraction:0,rampFraction:0,foldFraction:1,moving:false,sweepClear:true,occupancyComplete:true,controlOwner:b.actorId,supportedWalkRoute:false};
 const cases:[ExpeditionOperation,Partial<ThresholdHostReadback>][]=[
 ['depart',{}],['arrive',{stance:'free-air-top',localDatum:base.freeAirTopENH}],['fold',{stance:'free-air-top',localDatum:base.freeAirTopENH,foldFraction:0}],['unfold',{stance:'free-air-top',localDatum:base.freeAirTopENH}],
 ['gear-deploy',{stance:'hover',localDatum:base.hoverENH,foldFraction:0}],['gear-retract',{stance:'hover',localDatum:base.hoverENH,foldFraction:0,gearFraction:1}],['contact',{stance:'hover',localDatum:base.hoverENH,gearFraction:1,foldFraction:0}],
 ['lift',{stance:'contact',localDatum:base.contactENH,gearFraction:1,foldFraction:0}],['ramp-deploy',{stance:'contact',localDatum:base.contactENH,gearFraction:1,foldFraction:0}],
 ['ramp-retract',{stance:'contact',localDatum:base.contactENH,gearFraction:1,rampFraction:1,foldFraction:0}],
 ['walk-out',{stance:'contact',localDatum:base.contactENH,gearFraction:1,rampFraction:1,foldFraction:0,hatch:'open',pressureEqualized:true,supportedWalkRoute:true,controlOwner:null}],
 ['walk-in',{stance:'contact',localDatum:base.contactENH,gearFraction:1,rampFraction:1,foldFraction:0,hatch:'open',pressureEqualized:true,supportedWalkRoute:true,controlOwner:null}]];
 let positive=0,denied=0;
 const reject=(fn:()=>unknown)=>{assert.throws(fn);denied++;};
 for(const [op,patch] of cases){
  const z={...common,...patch},frame=z.stance==='berth'||z.stance==='free-air-top'?'station-assembly-enh':'candidate-x01-chart-enh';
  const cockpit=z.localDatum.map((x,i)=>x+base.cockpitFootENH[i]-base.contactENH[i]) as unknown as ENH;
  const h:ThresholdHostReadback={...z,occupants:[{id:b.actorId,place:op==='walk-in'?'ground':'cockpit',acceptedFootENH:op==='walk-in'?base.groundFootENH:cockpit,footFrame:frame,acceptedFootSupportReady:true}],threshold:{shipId:b.shipId,generation:b.generation,revision:b.revision,assetId:THRESHOLD_ASSET.assetId,assetRevision:THRESHOLD_ASSET.revision,visualSha256:THRESHOLD_ASSET.visualSha256,supportSha256:THRESHOLD_ASSET.supportSha256,visualLeaseId:'threshold-v-1',supportLeaseId:'threshold-s-1',visualReady:true,supportReady:true,visualRootENH:z.localDatum,supportRootENH:z.localDatum,visualYawRadians:0,supportYawRadians:0,frame}};
  let calls=0;const p=checkThresholdExpeditionOperation(c,b,op,()=>{calls++;return h;});assert.equal(calls,1);assert.equal(p.operation,op);assert(!p.mountAllowed&&p.requiresAuthority);assert.equal(p.sourceProofDigest,THRESHOLD_PROOF);assert.deepEqual(p.thresholdLeases,{visualLeaseId:'threshold-v-1',supportLeaseId:'threshold-s-1'});assert(Object.isFrozen(p.thresholdLeases));positive++;
  for(const bad of [{sourceProofDigest:'f'.repeat(64)},{occupancyComplete:false},{graphRevision:'d19-real-berth-x01-offline-v1'},{selectionDigest:'e'.repeat(64)},{generation:1},{revision:9},{tick:1},{occupants:[]}]){
   reject(()=>checkThresholdExpeditionOperation(c,b,op,()=>({...h,...bad} as ThresholdHostReadback)));
  }
  for(const bad of [{shipId:'other'},{generation:1},{revision:9},{assetId:'old'},{assetRevision:'old'},{visualSha256:'a'.repeat(64)},{supportSha256:'b'.repeat(64)},{visualLeaseId:''},{supportLeaseId:'threshold-v-1'},{visualReady:false},{supportReady:false},{frame:frame==='station-assembly-enh'?'candidate-x01-chart-enh':'station-assembly-enh'},{visualRootENH:[0,0,0]},{supportRootENH:[0,0,0]},{visualYawRadians:.001},{supportYawRadians:.001}]){
   reject(()=>checkThresholdExpeditionOperation(c,b,op,()=>({...h,threshold:{...h.threshold,...bad}} as ThresholdHostReadback)));
  }
  for(const bad of [{acceptedFootENH:null},{acceptedFootENH:[0,0,0]},{acceptedFootSupportReady:false},{footFrame:frame==='station-assembly-enh'?'candidate-x01-chart-enh':'station-assembly-enh'}]){
   reject(()=>checkThresholdExpeditionOperation(c,b,op,()=>({...h,occupants:[{...h.occupants[0],...bad}]} as ThresholdHostReadback)));
  }
  reject(()=>checkThresholdExpeditionOperation(c,b,op,()=>({...h,occupants:[...h.occupants,{id:'unlocated',place:'cabin',acceptedFootENH:null,footFrame:frame,acceptedFootSupportReady:false}]})));
  reject(()=>checkThresholdExpeditionOperation(c,{...b,graphRevision:'d19-real-berth-x01-offline-v1'},op,()=>h));
  reject(()=>checkThresholdExpeditionOperation({...c,base:{...c.base,cockpitFootENH:[0,0,0]}},b,op,()=>h));
  reject(()=>checkThresholdExpeditionOperation({...c,base:{...c.base,graphRevision:'d19-real-berth-x01-offline-v1'}},b,op,()=>h));
 }
 reject(()=>createThresholdExpeditionCatalog(selectionDigest,'0'.repeat(64)));assert.equal(positive,12);
 console.log('D19_THRESHOLD_INTERLOCK '+JSON.stringify({positive,denied,sourceProofDigest:THRESHOLD_PROOF,sourceFiles:sourceRows,actualFeet:true,graphRevision:THRESHOLD_GRAPH,sourceAndSelectionSeparate:true,allStancesBound:true,candidateOnly:true,mountAllowed:false,liveHost:false,requiresAuthority:true}));
});
