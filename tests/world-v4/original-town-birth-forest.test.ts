import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {originalTownBirthForestPanorama,originalTownBirthForestPin} from '../../src/client/engine/world/original-town-birth-forest';
test('fixed wide-view forest is the four bounded A banks, no detailed substitute',()=>{
  assert(originalTownBirthForestPanorama(223,180));
  assert(!originalTownBirthForestPanorama(192,192));
  assert(!originalTownBirthForestPanorama(218,192)); // strict distance >26
  assert(!originalTownBirthForestPanorama(288,384));
  assert(!originalTownBirthForestPanorama(NaN,180));
  const bytes=readFileSync('public'+originalTownBirthForestPin.uri);
  assert.equal(bytes.length,originalTownBirthForestPin.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),originalTownBirthForestPin.sha256);
  const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const nodes=j.nodes.filter((n:{mesh?:number})=>n.mesh!==undefined);
  assert.equal(nodes.length,8);
  assert.deepEqual(nodes.map((n:any)=>j.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes._COLOR_0].count),
    [447,453,453,67,466,305,305,84]);
});
