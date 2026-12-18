import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stampSites,nearOriginalStamp,originalStampPieces,readOriginalStamps} from '../../src/client/engine/world/original-town-stamp-markers';

test('3.6 plaza post uses authored offset, sizes and strict camera proximity',()=>{
  const plaza=stampSites[0];
  assert.deepEqual(plaza,['plaza',223,184]);
  const pieces=originalStampPieces(plaza,12,false);
  assert.deepEqual(pieces.map(p=>p.center),[[223.64,12.44,-184],[223.64,12.91,-184]]);
  assert.deepEqual(pieces.map(p=>p.size),[[.19,.9,.2],[.42,.31,.19]]);
  assert(nearOriginalStamp({x:223,y:13.62,z:-180},plaza,12));
  for(const camera of [{x:257,y:13.62,z:-184},{x:223,y:30,z:-184},{x:223,y:12,z:-150}]){
    assert(!nearOriginalStamp(camera,plaza,12));
  }
});

test('same 3.6 storage only changes existing collected head colour',()=>{
  const plaza=stampSites[0],plain=originalStampPieces(plaza,12,false),collected=originalStampPieces(plaza,12,true);
  assert.deepEqual([...readOriginalStamps({getItem:k=>{assert.equal(k,'unwritten:2027-town-passport');return '["plaza","bogus",42]';}})],['plaza']);
  assert.deepEqual([...readOriginalStamps({getItem:()=>'{broken'})],[]);
  assert.deepEqual([...readOriginalStamps()],[]);
  assert.deepEqual(collected[0],plain[0]);
  assert.notDeepEqual(collected[1]!.color,plain[1]!.color);
  assert.deepEqual(collected[1]!.center,plain[1]!.center);
});
