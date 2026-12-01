import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedMesh } from 'three';
import { createWarriorCityCandidate } from '../tools/voxel-tavern/town-blockout/underground-warrior-city-candidate.js';

test('CA02 market and tavern storage props keep both public routes open', () => {
  const city = createWarriorCityCandidate();
  try {
    const props = city.ca02MarketProps;
    assert.equal(props.kind, 'ready');
    if (props.kind !== 'ready') return;
    assert.equal(props.sites.length, 16, 'market edge plus four supported tavern-corner props');
    assert.equal(props.group.userData.assetDescriptor.assetId, 'goal-a/underground/warrior-city/ca02-market-and-tavern-props');
    assert.deepEqual([...new Set(props.sites.map((site) => site.spaceId))].sort(), [
      'city/market-arcade/rear-storage-edge', 'tavern/rear-corners',
    ]);
    assert.deepEqual([...new Set(props.sites.map((site) => site.prototypeId))].sort(), [
      'ca02/chipped-stone-column-section',
      'ca02/corner-braced-stonewood-crate',
      'ca02/hooped-square-barrel',
      'ca02/iron-wall-bracket',
      'ca02/stone-bracketed-static-torch',
      'ca02/three-tier-market-shelf',
    ]);
    assert.equal(props.colliders.length, 16);
    assert.ok(props.group.children.length >= 4);
    assert.ok(props.group.children.every((child) => child instanceof InstancedMesh));
    for (const site of props.sites) assert.equal(city.canStand(site.east, site.north), false, `${site.id} has a matching foot blocker`);
    for (const n of [-24.7, -22, -20, -18]) assert.equal(city.canStand(140, n), true, `market public route stays open at north ${n}`);
    for (const n of [16, 17, 18, 19, 20]) assert.equal(city.canStand(125, n), true, `tavern center route stays open at north ${n}`);
    assert.ok(city.colliders.length >= props.colliders.length);
  } finally {
    city.dispose();
  }
  assert.equal(city.ca02MarketProps.kind === 'ready' ? city.ca02MarketProps.group.children.length : -1, 0);
});
