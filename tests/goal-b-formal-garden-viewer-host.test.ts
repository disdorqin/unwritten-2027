import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene } from 'three';
import { createGoalBFormalGardenViewerHost } from '../tools/voxel-tavern/town-blockout/goal-b-formal-garden-viewer-host.js';

function fixture(domainId: 'alien-garden-dome' | 'alien-garden-isles', counters: { disposed: number }) {
  const group = new Group();
  const anchor = Object.freeze({ east: 80, north: 64, height: 0 });
  const room = Object.freeze({ domainId, group, scene: Object.freeze({
    surfaceAt(east: number, north: number, feet: number) {
      if (east < 0 || east > 512 || north < 0 || north > 512 || Math.abs(feet) > .55) return undefined;
      return Object.freeze({ height: 0 });
    },
    blocked(east: number, north: number) { return east > 81 && north > 64; },
    anchors: Object.freeze({ return: anchor }), dispose() { counters.disposed++; },
  }) });
  return Object.freeze({
    getRoom(id: string) { return id === domainId ? room : undefined; },
    terrain: Object.freeze({ 'alien-garden-dome': Object.freeze({ sampler: Object.freeze({ revision: 'fixture-ga21' }) }),
      'alien-garden-isles': Object.freeze({ sampler: Object.freeze({ revision: 'fixture-ga21' }) }) }),
    dispose() { counters.disposed++; },
  }) as unknown as Awaited<ReturnType<typeof import('../tools/voxel-tavern/town-blockout/goal-b-floating-garden-rooms.js').buildGoalBFloatingGardenSharedTerrainRooms>>;
}

test('accepted snapshots mount only the two garden domains, with local support and server-required return intent', async () => {
  const target = new Scene(), counters = { disposed: 0 };
  const host = createGoalBFormalGardenViewerHost(target, { buildRooms: () => fixture('alien-garden-dome', counters) });
  try {
    assert.equal(host.supports('alien-garden-dome'), true);
    assert.equal(host.supports('alien-red-landing'), false);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'alien-garden-dome', revision: 2 }), true);
    assert.equal(host.current().mountedDomain, 'alien-garden-dome');
    assert.equal(target.children.length, 1);
    assert.deepEqual(host.returnIntent({ east: 80, north: 64, height: 0 }), {
      kind: 'request-transfer', sourceDomain: 'alien-garden-dome', targetDomain: 'weiyang-hub',
      authority: 'server-required', anchorId: 'alien-garden-dome:return', terrainRevision: 'fixture-ga21',
    });
    assert.equal(host.returnIntent({ east: 0, north: 0, height: 0 }).kind, 'out-of-reach');
    assert.equal(host.stepAtFoot({ east: 80, north: 64, height: 0 }, 81.1, 65), undefined,
      'blocked local collision prevents movement');
    assert.equal(host.stepAtFoot({ east: 80, north: 64, height: 0 }, 80.36, 64), undefined,
      'large jumps are not accepted');
  } finally { host.dispose(); }
  assert.equal(target.children.length, 0);
  assert.equal(counters.disposed, 1, 'shared package releases once and owns its scene resources');
});

test('isles support/revision lifecycle, disconnect recovery and unsupported accepted domains', async () => {
  const target = new Scene(), counters = { disposed: 0 };
  const host = createGoalBFormalGardenViewerHost(target, { buildRooms: () => fixture('alien-garden-isles', counters) });
  try {
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'alien-garden-isles', revision: 4 }), true);
    assert.equal(host.stepAtFoot({ east: 10, north: 10, height: 0 }, 10.1, 10)?.east, 10.1);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'alien-garden-dome', revision: 3 }), false);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'alien-garden-dome', revision: 4 }), false);
    assert.equal(host.current().mountedDomain, 'alien-garden-isles');
    assert.equal(await host.applyAcceptedSnapshot(undefined), true);
    assert.equal(target.children.length, 0);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'alien-garden-isles', revision: 4 }), true,
      'same revision can recover after transport disconnect');
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'weiyang-hub', revision: 5 }), true);
    assert.equal(host.current().ready, false);
    assert.equal(target.children.length, 0);
  } finally { host.dispose(); }
});

test('failed and superseded async loads dispose candidate resources without mounting stale rooms', async () => {
  const target = new Scene(), counters = { disposed: 0 };
  let resolve!: (value: ReturnType<typeof fixture>) => void;
  const host = createGoalBFormalGardenViewerHost(target, { buildRooms: () => new Promise(resolveBuild => { resolve = resolveBuild; }) });
  const pending = host.applyAcceptedSnapshot({ domainId: 'alien-garden-dome', revision: 1 });
  await host.applyAcceptedSnapshot(undefined);
  resolve(fixture('alien-garden-dome', counters));
  assert.equal(await pending, false);
  assert.equal(target.children.length, 0);
  assert.equal(counters.disposed, 1, 'candidate package releases once');
  const failed = createGoalBFormalGardenViewerHost(target, { buildRooms: async () => { throw new Error('asset load failed'); } });
  assert.equal(await failed.applyAcceptedSnapshot({ domainId: 'alien-garden-isles', revision: 1 }), false);
  assert.match(failed.current().failure ?? '', /asset load failed/);
  failed.dispose(); host.dispose();
});
