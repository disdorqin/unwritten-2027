import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createD09ShipPresentation,d09NativeShipLeaf} from '../../../src/client/engine/world/d09-native-ship-candidate';
test('D09 fleet stale presentation closes atomically, same fresh revision may recover, new join may reset serial',()=>{
 let transforms=0;
 const root={setLocalPosition(){transforms++;},setLocalRotation(){transforms++;}};
 const packet={domain:'weiyang-hub',domainRevision:7,phase:'open',revision:21,ship:'expedition',step:20,offer:null,actuating:false};
 const find=(id:string)=>id===d09NativeShipLeaf('expedition')?root:undefined;
 const p=createD09ShipPresentation('expedition',find,7);assert(p.apply(packet));assert.equal(p.step(),20);assert.equal(transforms,2);
 p.suspend();assert.equal(p.step(),0);assert.equal(transforms,4);p.suspend();assert.equal(transforms,4);
 assert(p.apply(packet));assert.equal(p.step(),20);assert.equal(transforms,6);
 assert(!p.apply({...packet,revision:0,phase:'closed',step:0}));
 const q=createD09ShipPresentation('expedition',find,7);assert(q.apply({...packet,revision:0,phase:'closed',step:0}));assert.equal(q.step(),0);
 assert.equal(transforms,8);
});
