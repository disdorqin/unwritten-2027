import test from 'node:test';
import assert from 'node:assert/strict';
import {skyDreamResidentAt as at,skyDreamResidentStations as stations} from '../../../src/shared/sky-dream-residents.ts';
test('original resident locations only, never through another deck or outside the conversation radius',()=>{
 for(const [name,x,z] of stations){
  assert.equal(at(x,0,z+1),name);
  for(const p of [[x,3,z],[x,0,z+1.3],[x,-2,z],[x,NaN,z]])assert.equal(at(...p),undefined);
 }
 assert.equal(at(0,0,0),undefined);
});
