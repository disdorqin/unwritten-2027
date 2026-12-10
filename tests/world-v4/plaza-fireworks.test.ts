import test from 'node:test';import assert from 'node:assert/strict';
import {createPlazaFireworks,plazaFireworksOffer} from '../../src/client/engine/interaction/plaza-fireworks';
import {makePlayerFireworksTable} from '../../src/shared/plaza-firework-score';
test('plaza offers only on grounded, certified original town stand',()=>{
 const foot={east:204,north:174,grounded:true};
 assert.ok(plazaFireworksOffer('town',foot,()=>true));
 for(const off of [{east:207},{grounded:false}])assert.ok(!plazaFireworksOffer('town',{...foot,...off},()=>true));
 assert.ok(!plazaFireworksOffer('west',foot,()=>true));assert.ok(!plazaFireworksOffer('town',foot,()=>false));
});
test('only accepted, current server show draws, using original 15 authored shells; replay cannot restart',()=>{
 let calls=0;const show=createPlazaFireworks({drawLines:()=>{calls++}});
 const e={type:'event',kind:'fireworks',seed:42,theme:'ice-blue',from:2,startAt:1250};
 for(const invalid of [{type:'fireworks-rejected'},{theme:'bad'},{from:0},{startAt:-20000},{startAt:5000}])assert.equal(show.accept({...e,...invalid},1000),false);
 show.draw(2300,true);assert.equal(calls,0);assert.ok(show.accept(e,1000));assert.equal(show.accept(e,1230),false);
 show.draw(1100,true);show.draw(2300,false);assert.equal(calls,0);
 show.draw(2300,true);assert.ok(calls>0);const n=calls;show.draw(21251,true);assert.equal(calls,n);
 assert.equal(makePlayerFireworksTable(42,'ice-blue').bursts.length,15);
});
