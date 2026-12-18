import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSpaceMissionBridge} from '../../../src/client/engine/network/space-mission-bridge';
test('flight input never clones actor/bolt arrays; public reads remain detached and expired owners cannot send',()=>{
 let now=0;const b=createSpaceMissionBridge(()=>now);
 const v={x:0,y:0,z:0},q={...v,w:1},pilot={move:v,turn:v,fire:false};
 b.join('space',1,true,true);
 assert.ok(b.receive({version:1,state:{domainId:'space',domainRevision:1,missionId:'m',shipId:'s',generation:1,departureEventId:'d',inputSequence:0,hostTick:1,missionTick:0,outcome:'active',role:'expedition',fuel:1,body:{frame:'uw-system-01',position:v,velocity:v,orientation:q,angularVelocity:v},actors:[{id:'player',role:'expedition',team:'allied',position:v,orientation:q,shield:1,hull:1}],bolts:[],wave:1}}));
 assert.notEqual(b.read()?.actors,b.read()?.actors);
 const view=b.view()!;
 assert.ok(view);
 assert.equal(view,b.view(),'one immutable projection per accepted packet');
 assert.notEqual(view.actors,b.read()?.actors);
 assert.ok(Object.isFrozen(view.actors)&&Object.isFrozen(view.actors[0]!.position));
 assert.ok(Object.isFrozen(view.body.velocity)&&Object.isFrozen(view.bolts));
 assert.throws(()=>Object.assign(view.actors[0]!.position,{x:99}),TypeError);

 assert.equal(b.locked(),true);
 const orig=globalThis.structuredClone;try{
  globalThis.structuredClone=()=>{throw Error('pilot input cloned the world');};
  assert.equal(b.view(),view,'per-frame view never clones the world');
  assert.ok(b.send(pilot,()=>true,true));assert.equal(b.send(pilot,()=>true,true),false);
 }finally{globalThis.structuredClone=orig;}
 const terminal={...b.read()!,outcome:'victory' as const};
 assert.ok(b.receive({version:2,state:terminal}));assert.notEqual(b.view(),view);assert.equal(b.locked(),false);assert.equal(b.terminal(),'victory');
 assert.equal(b.send(pilot,()=>true,true),false,'terminal result never keeps pilot controls alive');
 now=1501;assert.equal(b.view(),undefined);assert.equal(b.read(),undefined);assert.equal(b.terminal(),'victory','durable terminal outcome outlives the live control projection');
});
