import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCraterDisplayReader,craterDisplayNear,parseCraterDisplaySnapshot} from '../../src/shared/crater-workshop-display-wire';
const state={revision:4,workshop:{dayIndex:0,bellows:{pressure:.3,stroke:.3,heldMs:0,cast:false,inBand:false},calibration:{angles:[0,0,0],locked:[false,false,false]},scale:{kg:0},sorting:{bins:{stardust:0,scrap:0,rubble:0}},track:{thrown:true}},pack:{cores:{stardust:1,scrap:0,rubble:0},held:null,canEquip:['stardust']}};
test('nearby public machine and own pack projections are bounded, revision-scoped and expire',()=>{
 let now=100;const b=createCraterDisplayReader(()=>now),msg={domainRevision:2,sequence:1,state};
 assert.deepEqual(parseCraterDisplaySnapshot(state),state);
 assert(b.receive(msg,'west',2));assert.equal(b.read('west',2)?.workshop.track.thrown,true);
 const first=b.read('west',2);now=101;assert.equal(b.read('west',2),first,'render loops reuse the received snapshot');
 assert.equal(b.receive(msg,'west',2),false);assert.equal(b.read('town',2),undefined);assert.equal(b.read('west',3),undefined);
 assert.equal(b.receive({...msg,sequence:2,state:{...state,revision:3}},'west',2),false);
 now=1101;assert.equal(b.read('west',2),undefined);
 assert(b.receive({...msg,sequence:2},'west',2));assert(b.receive({...msg,sequence:3,state:null},'west',2));assert.equal(b.read('west',2),undefined);
 b.clear();assert(b.receive(msg,'west',2));
 for(const bad of [{...state,pack:{...state.pack,canEquip:['scrap']}},{...state,workshop:{...state.workshop,bellows:{...state.workshop.bellows,pressure:2}}},{...state,pack:{...state.pack,held:{id:1,kind:'stardust'}}}])assert.equal(parseCraterDisplaySnapshot(bad),undefined);
 const sites=[{center:{east:0,north:0,height:0}}];assert(craterDisplayNear({east:12,north:0,height:0},sites));assert(!craterDisplayNear({east:12.01,north:0,height:0},sites));assert(!craterDisplayNear({east:0,north:0,height:13},sites));
});
