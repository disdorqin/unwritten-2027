import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundMotionBridge} from '../../src/client/engine/network/underground-motion-bridge';
test('delayed accepted shaft clocks never reverse the same visual cage or advance authority',()=>{
 let now=0;
 const bridge=createUndergroundMotionBridge(()=>true,()=>now);
 bridge.join('west',3,true);
 const snapshot=(version:number,elapsedMs:number,locked=true)=>({
  domainId:'west',domainRevision:3,version,protectedMotion:{locked,arrival:null},
  protectedTrip:{kind:'first-shaft',tripId:1,sourceDomain:'west',sourceRevision:3,targetDomain:'underground/mine',elapsedMs,travelMs:25000},
  firstShaft:{revision:2,coverOpen:true,visualRide:{id:1,first:true,departedAt:10000,travelMs:25000,elapsedMs}},
  returnCabin:{domainId:'west',domainRevision:3,revision:4,dock:'underground/mine',ride:{id:3,fromDomain:'underground/mine',toDomain:'west',departedAt:10000,travelMs:25000},elapsedMs}
 });
 const clocks=()=>[bridge.presentation()?.elapsedMs,bridge.firstShaftPresentation()?.elapsedMs,bridge.returnCabinPresentation()?.elapsedMs];
 assert(bridge.receive(snapshot(1,5000)).accepted);
 now=1500;assert.deepEqual(clocks(),[6500,6500,6500]);
 // New accepted packet is newer, but delayed relative to previous projection.
 assert(bridge.receive(snapshot(2,5200)).accepted);assert.deepEqual(clocks(),[6500,6500,6500]);
 now=2600;assert.deepEqual(clocks(),[6500,6500,6500]);
 now=3000;assert.deepEqual(clocks(),[6700,6700,6700]);
 assert.equal(bridge.arrival(),undefined);assert(bridge.locked());
 // Even displayed elapsed=25000 is not a protected arrival.
 assert(bridge.receive(snapshot(3,24500)).accepted);now+=1200;
 assert.deepEqual(clocks(),[25000,25000,25000]);assert.equal(bridge.arrival(),undefined);
 now+=5001;assert.deepEqual(clocks(),[undefined,undefined,undefined]);assert(bridge.locked());
 bridge.join('west',4,true);
 const next={...snapshot(1,0,false),domainRevision:4,protectedTrip:undefined,firstShaft:{revision:3,coverOpen:true},returnCabin:{domainId:'west',domainRevision:4,revision:5,dock:'west',elapsedMs:0}};
 assert(bridge.receive(next).accepted);assert.deepEqual(clocks(),[undefined,0,0]);assert(!bridge.locked());
 bridge.disconnect();assert.deepEqual(clocks(),[undefined,undefined,undefined]);
});
