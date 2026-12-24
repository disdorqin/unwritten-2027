import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';

const mine='underground/mine-2',playerId='ab'.repeat(16),domainRevision=6;
const boarded={domainId:mine,domainRevision,version:1,playerId,protectedMotion:{locked:true,arrival:null},
 ferry:{state:'traveling-to-far',revision:5,progress:.4,riderId:playerId},ferryExitReady:false};
const tidal=(state:string,revision=6)=>({...boarded,version:2,protectedMotion:{locked:false,arrival:null},ferry:{state,revision,progress:0}});
const fresh=()=>{
 const bridge=createUndergroundMotionBridge(()=>true,()=>1000);
 bridge.join(mine,domainRevision,true);
 assert(bridge.receive(boarded).accepted);assert(bridge.locked());
 assert(bridge.ferryView()?.owned);
 return bridge;
};

test('authoritative low/high tide cancellation releases only the old ferry dock, not a recovery trip',()=>{
 for(const state of ['grounded','stopped']){
  const b=fresh();
  assert.deepEqual(b.receive(tidal(state)),{accepted:true,recover:false});
  assert.equal(b.arrival(),undefined);
  assert.equal(b.ferryView()?.state,state);
  assert.equal(b.locked(),false);
 }
});

test('a stale, unrelated or malformed release still requires authority recovery',()=>{
 for(const r of [tidal('grounded',5),tidal('near-docked'),{...tidal('stopped'),ferryExitReady:true},{...tidal('stopped'),ferry:undefined}]){
  const b=fresh();
  assert.deepEqual(b.receive(r),{accepted:true,recover:true});
  assert.equal(b.arrival(),undefined);assert(b.locked());
 }
 const cameraStillLocked=fresh();
 assert(cameraStillLocked.receive({...tidal('grounded'),protectedMotion:{locked:true,arrival:null}}).accepted);
 assert(cameraStillLocked.locked(),'tidal art without a server motion release never grants movement');
 const lift=createUndergroundMotionBridge(()=>true,()=>1000);
 lift.join(mine,domainRevision,true);
 assert(lift.receive({...boarded,ferry:undefined}).accepted);
 assert.deepEqual(lift.receive(tidal('grounded')),{accepted:true,recover:true},'water state cannot release an owned lift');
});
