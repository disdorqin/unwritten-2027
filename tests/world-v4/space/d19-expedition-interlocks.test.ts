import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {createExpeditionInterlockCatalog,checkExpeditionOperation} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-interlocks.ts';
import type {ExpeditionHostReadback,ExpeditionOperation,ExpeditionBinding} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-interlocks.ts';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
test('actual D19 first-piece datum and host-bound interlock proposals; no side effects',()=>{
 const B='assets-source/world-v4/review-d6-pre/',names=['d19-expedition-berth-route-receipt.json','d19-station-transit-envelope-receipt.json','d19-x01-contact-motion-receipt.json','d19-x01-measured-foot-paths.json','d19-expedition-berth-voyage-receipt.json','d19-x01-ramp-walk-ab-receipt.json'],bytes=names.map(n=>fs.readFileSync(B+n)),[berth,env,contact,feet,voyage,walk]=bytes.map(b=>JSON.parse(b.toString('utf8')));
 assert(voyage.sameExactBerth&&walk.allReached&&berth.continuousFixedYawSweepClear&&contact.belowNominalContactNegativeTriangles>0);
 const selectionDigest=createHash('sha256').update(Buffer.concat(bytes)).digest('hex'),graphRevision='d19-real-berth-x01-offline-v1',contactENH=contact.exactNominalRootENH as ENH;
 const c=createExpeditionInterlockCatalog({graphRevision,selectionDigest,berthENH:env.berthENH,freeAirTopENH:[env.berthENH[0],env.berthENH[1],env.berthENH[2]+env.fixedColumnHeightM],contactENH,hoverENH:[contactENH[0],contactENH[1],contactENH[2]+.1],cockpitFootENH:feet.pathsENH[0][0],groundFootENH:feet.pathsENH[0].at(-1)});
 const b:ExpeditionBinding={shipId:'expedition-1',actorId:'pilot-1',tick:12345,generation:2,revision:8,graphRevision,selectionDigest};
 const base:ExpeditionHostReadback={...b,role:'expedition',site:'candidate-x01',stance:'berth',localDatum:c.berthENH,selectedShipLeaseReady:true,exactPoseVerified:true,sweptHullClear:true,hatch:'closed',pressureEqualized:false,gearFraction:0,rampFraction:0,foldFraction:1,moving:false,sweepClear:true,occupants:[{id:b.actorId,place:'cockpit',acceptedFootENH:c.cockpitFootENH}],controlOwner:b.actorId,supportedWalkRoute:false};
 const cases:[ExpeditionOperation,Partial<ExpeditionHostReadback>][]=[
 ['depart',{}],['arrive',{stance:'free-air-top',localDatum:c.freeAirTopENH}],['fold',{stance:'free-air-top',localDatum:c.freeAirTopENH,foldFraction:0}],['unfold',{stance:'free-air-top',localDatum:c.freeAirTopENH}],
 ['gear-deploy',{stance:'hover',localDatum:c.hoverENH,foldFraction:0}],['gear-retract',{stance:'hover',localDatum:c.hoverENH,foldFraction:0,gearFraction:1}],['contact',{stance:'hover',localDatum:c.hoverENH,gearFraction:1,foldFraction:0}],
 ['lift',{stance:'contact',localDatum:c.contactENH,gearFraction:1,foldFraction:0}],['ramp-deploy',{stance:'contact',localDatum:c.contactENH,gearFraction:1,foldFraction:0}],
 ['ramp-retract',{stance:'contact',localDatum:c.contactENH,gearFraction:1,rampFraction:1,foldFraction:0}],
 ['walk-out',{stance:'contact',localDatum:c.contactENH,gearFraction:1,rampFraction:1,foldFraction:0,hatch:'open',pressureEqualized:true,supportedWalkRoute:true,controlOwner:null}],
 ['walk-in',{stance:'contact',localDatum:c.contactENH,gearFraction:1,rampFraction:1,foldFraction:0,hatch:'open',pressureEqualized:true,supportedWalkRoute:true,controlOwner:null,occupants:[{id:b.actorId,place:'ground',acceptedFootENH:c.groundFootENH}]}]];
 let positive=0,negative=0;
 const reject=(fn:()=>unknown)=>{assert.throws(fn);negative++;};
 for(const [op,patch] of cases){
  const h={...base,...patch};const before=JSON.stringify(h),p=checkExpeditionOperation(c,b,op,()=>h);
  assert(p.requiresAuthority&&!p.mountAllowed&&p.operation===op);assert.equal(JSON.stringify(h),before);positive++;
  for(const bad of [{tick:b.tick-1},{revision:b.revision+1},{generation:1},{shipId:'other'},{actorId:'other'},{selectionDigest:'0'.repeat(64)},{selectedShipLeaseReady:false},{exactPoseVerified:false},{sweptHullClear:false},{moving:true},{sweepClear:false},{localDatum:[0,0,0]},{occupants:[]}]){
   reject(()=>checkExpeditionOperation(c,b,op,()=>({...h,...bad} as ExpeditionHostReadback)));
  }
  reject(()=>checkExpeditionOperation(c,b,op,()=>({...h,occupants:[...h.occupants,{id:'other',place:'sweep',acceptedFootENH:null}]})));
  if(op==='walk-out'||op==='walk-in'){
   for(const bad of [{hatch:'closed'},{pressureEqualized:false},{supportedWalkRoute:false},{controlOwner:b.actorId},{rampFraction:0},{gearFraction:0},{occupants:[{id:b.actorId,place:h.occupants[0].place,acceptedFootENH:[0,0,0]}]}])
    reject(()=>checkExpeditionOperation(c,b,op,()=>({...h,...bad} as ExpeditionHostReadback)));
  }else{
   for(const bad of [{hatch:'open'},{controlOwner:null},{occupants:[{...h.occupants[0],acceptedFootENH:null}]},{occupants:[...h.occupants,{id:'other',place:'cabin',acceptedFootENH:null}]},{occupants:[...h.occupants,{id:'other',place:'ground',acceptedFootENH:c.groundFootENH}]}])
    reject(()=>checkExpeditionOperation(c,b,op,()=>({...h,...bad} as ExpeditionHostReadback)));
  }
 }
 // Binding facts are copied before host readback, not after it.
 const mutable={...b,kind:'injected',unexpected:true};const intent=checkExpeditionOperation(c,mutable,'depart',binding=>{assert(Object.isFrozen(binding));mutable.actorId='other';mutable.revision++;return base;});assert.equal(intent.actorId,b.actorId);assert.equal(intent.revision,b.revision);assert.equal(intent.kind,'expedition-operation-intent-only');assert(!('unexpected' in intent));
 reject(()=>checkExpeditionOperation(c,b,'depart',()=>null));reject(()=>checkExpeditionOperation(c,{...b,tick:NaN},'depart',()=>base));reject(()=>checkExpeditionOperation(c,b,'depart',()=>({...base,foldFraction:0})));
 console.log('D19_INTERLOCK '+JSON.stringify({positive,negative,selectionDigest,sourceFiles:names,actualDatum:true,candidateOnly:true,mountAllowed:false,requiresAuthority:true,liveHost:false}));
});
