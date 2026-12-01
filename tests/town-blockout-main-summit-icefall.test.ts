import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMainSummitBlock, mainSummitLayout } from '../tools/voxel-tavern/town-blockout/main-summit-block';
import { createMainSummitIcefall, icefallSpec } from '../tools/voxel-tavern/town-blockout/main-summit-icefall';

test('icefall drapes the surveyed face with six rope stakes and a high top anchor', context => {
  const block = createMainSummitBlock(mainSummitLayout, 347, 100);
  context.after(() => block.dispose());
  const icefall = createMainSummitIcefall(block.heightAt);
  context.after(() => icefall.dispose());
  assert.equal(icefall.stakes.length, icefallSpec.stakeCount);
  const first = icefall.stakes[0]!;
  const last = icefall.stakes.at(-1)!;
  assert.ok(last.height > first.height + 30, 'stakes climb the fall');
  assert.ok(icefall.topAnchor.height > last.height, 'top anchor crowns the fall');
  assert.ok(icefall.topAnchor.north === icefallSpec.northTo);
  const sheet = icefall.group.getObjectByName('icefall-sheet');
  assert.ok(sheet, 'ice sheet mounted');
  const mesh=sheet as import('three').Mesh;
  const vertices=mesh.geometry.getAttribute('position'),normals=mesh.geometry.getAttribute('normal');
  assert.ok(vertices.count>2000);
  for(let i=0;i<vertices.count;i++){
    const expected=block.heightAt(vertices.getX(i),-vertices.getZ(i));
    assert.ok(expected!==undefined&&Math.abs(vertices.getY(i)-expected-.075)<.0001);
    assert.ok(normals.getY(i)>0,'ice sheet must face the sky, not rock');
  }
  const rope = icefall.group.getObjectByName('icefall-rope');
  assert.ok(rope, 'rope line mounted');
});
