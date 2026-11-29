import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { mountWestCraterRoad } from '../tools/voxel-tavern/town-blockout/town-za22-crater-road.js';
import { mountUndergroundDomainHost, undergroundMineSpec } from '../tools/voxel-tavern/town-blockout/underground-domain-host.js';
import { createUndergroundMineLayout } from '../tools/voxel-tavern/town-blockout/underground-mine-layout.js';

test('GA06 workface dressing is grounded, physically blocks its props, preserves the main aisle and owns no gameplay authority', () => {
  const parent = new Group();
  const road = mountWestCraterRoad(260, () => 10.7773);
  const host = mountUndergroundDomainHost({ parent, road });
  assert.equal(host.kind, 'ready');
  if (host.kind !== 'ready') assert.fail('mounted mine host required');
  try {
    const art = host.workfaceDressing;
    assert.ok(art && art.kind === 'ready');
    if (!art || art.kind !== 'ready') assert.fail('supported workface niche required');
    assert.ok(art.parts.length >= 25);
    assert.equal(art.parts.some(part => /ore-target|ore-vein|loot|pickup|reward/i.test(part.id)), false);
    assert.equal('targets' in art, false);
    assert.equal('interaction' in art, false);

    const mine = createUndergroundMineLayout(undergroundMineSpec);
    const solids = art.parts.filter(part => part.solid);
    assert.ok(solids.length >= 10);
    for (const part of solids) {
      const [east, y, north] = part.center;
      const floor = mine.queryPassage(east, north, .12, 2.2, 'open')?.floor;
      assert.equal(floor, art.site.floor, `${part.id} support anchor`);
      assert.ok(y - part.size[1] / 2 >= floor! - .001, `${part.id} must not hang below the real floor`);
    }

    // The crate is solid through the ordinary host clearance path; the aisle
    // and the real westward player route remain open at normal standing height.
    const crate = host.mounted.toWorld([-27.28, -91, 79.0])!;
    assert.equal(host.passageAt(crate.east, crate.north), undefined);
    let foot = host.mounted.toWorld([-30, -91, 76])!;
    for (let x = -29.9; x <= -24; x += .1) {
      const next = host.mounted.toWorld([x, -91, 76])!;
      const move = host.resolveMineStep(foot, next, 'standing');
      assert.ok(move, `workface props must not block the established aisle at local x=${x}`);
      foot = move.foot;
    }
    assert.ok(host.oreSurvey?.kind === 'ready');
    if (host.oreSurvey?.kind === 'ready') assert.equal(host.oreSurvey.ordinary.length, 5);
  } finally {
    host.mounted.dispose();
  }
  assert.equal(parent.children.length, 0, 'host disposal releases the dressing and all owned scene children');
});
