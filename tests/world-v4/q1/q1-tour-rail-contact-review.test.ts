import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {prepareTourRailContact} from '../../../src/client/engine/world/tour-rail-contact-review';
test('same verified tick gives identical authoritative/client obstacle-only contact, independent of replay ordering, disconnect or local clocks',()=>{
  const base=new URL('../../../assets-source/world-v4/legacy/q1/railway/',import.meta.url);
  const read=(f:string)=>JSON.parse(readFileSync(new URL(f,base),'utf8')),doc=read('q1-tour-rail.json'),{min,max}=read('town-rail.chunk.json').bounds;
  const a=new SupportIndex(),b=new SupportIndex(),prepare=(s:SupportIndex)=>prepareTourRailContact(s,doc.route.samples,doc.stops,{west:min[0],east:max[0],south:min[1],north:max[1],bottomH:min[2],topH:max[2]});
  const sa=prepare(a),cl=prepare(b),q={domainId:'town',east:348.9221,north:26.9998,standH:10.51,bodyHeight:1.6,radius:.3};
  assert.equal(a.bodyBlocked(q),false);assert.equal(b.bodyBlocked(q),false);
  for(const [t,expected] of [[0,true],[15000,true],[16000,false],[393000,true]] as const){
    assert.equal(sa.latch(t),true);assert.equal(cl.latch(t),true);assert.equal(cl.latch(t),true);
    assert.equal(a.bodyBlocked(q),expected);assert.equal(b.bodyBlocked(q),expected);
    assert.equal(cl.latch(t-1),false);assert.equal(b.bodyBlocked({...q,domainId:'west'}),false);
  }
  sa.close();cl.close();cl.close();assert.equal(a.bodyBlocked(q),false);assert.equal(b.bodyBlocked(q),false);assert.equal(cl.latch(394000),false);
});
