import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';
import {createUndergroundTripHud} from '../../../src/client/engine/player/underground-trip-hud';
const trip={kind:'first-shaft',tripId:3,sourceDomain:'west',sourceRevision:1,targetDomain:'underground/mine',elapsedMs:24000,travelMs:25000} as const;
const arrival={sourceDomain:trip.sourceDomain,sourceRevision:trip.sourceRevision,targetDomain:trip.targetDomain,receipt:{kind:trip.kind,tripId:trip.tripId},foot:{east:1,north:2,height:3,yaw:0}} as const;
test('only fresh owned receipt is presented; elapsed estimate cannot manufacture arrival',()=>{
 let t=100;
 const b=createUndergroundMotionBridge(()=>true,()=>t),hud=createUndergroundTripHud();
 b.join('west',1,true,true);
 const packet=(version:number,protectedTrip:unknown,arrival:unknown=null,locked=true)=>({domainId:'west',domainRevision:1,version,protectedMotion:{locked,arrival},protectedTrip});
 assert(b.receive(packet(1,trip)).accepted);
 t+=1000;const p=b.presentation();assert.equal(p?.elapsedMs,25000);
 assert.equal(b.arrival(),undefined);
 assert.deepEqual(hud.sample(p,b.arrival(),true),{label:'首次下井',phase:'等待服务端抵达回执',percent:100,ready:false,canConfirm:false});
 const a={kind:trip.kind,tripId:trip.tripId,targetDomain:trip.targetDomain,foot:arrival.foot};
 assert(b.receive(packet(2,{...trip,elapsedMs:25000},a)).accepted);
 assert.deepEqual(b.arrival(),arrival);
 assert.equal(hud.sample(b.presentation(),b.arrival(),false)?.canConfirm,false);
 assert.equal(hud.sample(b.presentation(),b.arrival(),true)?.canConfirm,true);
 assert(!b.receive(packet(1,trip)).accepted);
 t+=5001;assert.equal(b.presentation(),undefined);assert.equal(b.arrival(),undefined);
 b.disconnect();assert.equal(b.presentation(),undefined);
 b.join('west',1,true,true);
 assert(b.receive(packet(1,{...trip,sourceRevision:2})).accepted);
 assert.equal(b.presentation(),undefined);assert(b.locked());
});
test('arrival remains valid even when optional presentation is malformed or older server omits it',()=>{
 const b=createUndergroundMotionBridge(()=>true,()=>100);
 b.join('west',1,true,true);
 const a={kind:trip.kind,tripId:trip.tripId,targetDomain:trip.targetDomain,foot:arrival.foot};
 assert(b.receive({domainId:'west',domainRevision:1,version:1,protectedMotion:{locked:true,arrival:a},protectedTrip:{...trip,tripId:99}}).accepted);
 assert.deepEqual(b.arrival(),arrival);assert.equal(b.presentation(),undefined);
 assert(b.receive({domainId:'west',domainRevision:1,version:2,protectedMotion:{locked:true,arrival:a}}).accepted);
 assert.deepEqual(b.arrival(),arrival);assert.equal(b.presentation(),undefined);
});
test('late elapsed samples from the same return trip cannot rewind the HUD or extend its lease',()=>{
 let now=0;
 const b=createUndergroundMotionBridge(()=>true,()=>now);
 b.join('underground/mine',2,true,true);
 const update=(version:number,elapsedMs:number)=>b.receive({
  domainId:'underground/mine',domainRevision:2,version,protectedMotion:{locked:true,arrival:null},
  protectedTrip:{kind:'return-shaft',tripId:7,sourceDomain:'underground/mine',sourceRevision:2,targetDomain:'west',elapsedMs,travelMs:25000}
 });
 assert(update(1,8000).accepted);now=1000;assert.equal(b.presentation()?.elapsedMs,9000);
 assert(update(2,7000).accepted);assert.equal(b.presentation()?.elapsedMs,9000);
 now=1200;assert(update(3,8100).accepted);assert.equal(b.presentation()?.elapsedMs,9000);
 now=4000;assert(update(4,7000).accepted);assert.equal(b.arrival(),undefined);assert(b.locked());
 now=6201;assert.equal(b.presentation(),undefined);
});
