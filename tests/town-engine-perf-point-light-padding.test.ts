import assert from 'node:assert/strict';
import test from 'node:test';
import {pointLightPadding} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/point-light-padding';

test('zero-strength slots bound variants without clipping lights',()=>{
 for(let eligible=0;eligible<=80;eligible++)for(let excluded=0;excluded<=eligible;excluded++){
  const pad=pointLightPadding(eligible,excluded), active=eligible-excluded;
  assert.ok(pad>=0&&pad<=Math.min(7,excluded));
  assert.ok(active+pad>=active&&active+pad<=eligible);
  assert.ok((active+pad)%8===0||active+pad===eligible);
 }
 assert.equal(pointLightPadding(34,29),3);
 assert.equal(pointLightPadding(34,2),0);
});
