import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseCollisionSidecar, toSupportColliders } from '../../src/client/engine/physics/collision-sidecar.ts';

const fixtures = [
  {
    chunk: 'assets-source/world-v4/legacy/meteor-crater.chunk.json',
    assetId: 'uw.crater.meteor-crater.floor-worklight.01',
    uri: 'q1/collision/uw.crater.meteor-crater.floor-worklight.01.collision.json',
    colliders: 18,
  },
  {
    chunk: 'assets-source/world-v4/legacy/underground-crystal.chunk.json',
    assetId: 'uw.underground.underground-crystal.warrior-forge-dressing.01',
    uri: 'q1/collision/uw.underground.underground-crystal.warrior-forge-dressing.01.collision.json',
    colliders: 2,
  },
];

test('Q1 fixed-SHA world-space captures enter legacy chunks as blocker-only data', () => {
  const deliberatelyNonIdentity = {
    position: [700, 800, 900], rotation: [0, 0, 0, 1], scale: [2, 3, 4],
  };
  for (const fixture of fixtures) {
    const chunk = JSON.parse(readFileSync(fixture.chunk, 'utf8'));
    const asset = chunk.assets.find((item) => item.assetId === fixture.assetId);
    assert.ok(asset, `${fixture.assetId} exists in its canonical chunk`);
    assert.equal(asset.collision.uri, fixture.uri);
    assert.equal(asset.collision.supportRequired, false,
      'the captured source has zero floors and cannot certify walkable support');

    const raw = JSON.parse(readFileSync(`assets-source/world-v4/legacy/${fixture.uri}`, 'utf8'));
    const sidecar = parseCollisionSidecar(raw, fixture.assetId);
    assert.deepEqual(sidecar.frame, { space: 'world', axes: 'THREE' });
    assert.equal(sidecar.floors.length, 0);
    assert.equal(sidecar.colliders.length, fixture.colliders);

    const converted = toSupportColliders(sidecar, `${chunk.chunkId}/${fixture.assetId}`, deliberatelyNonIdentity,
      { domainId: chunk.domainId });
    const withoutPlacementTransform = toSupportColliders(sidecar, `${chunk.chunkId}/${fixture.assetId}`,
      undefined, { domainId: chunk.domainId });
    assert.deepEqual(converted.blockers, withoutPlacementTransform.blockers,
      'v1 world-space blockers are transformed once by axis conversion, never by manifest placement');
    assert.equal(converted.floors.length, 0);
    assert.equal(converted.blockers.length, fixture.colliders);
    assert.ok(converted.blockers.every((collider) => collider.walkable === false));
  }
});
