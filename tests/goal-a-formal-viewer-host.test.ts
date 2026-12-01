import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains.js';
import { createGoalAFormalViewerHost } from '../tools/voxel-tavern/town-blockout/goal-a-formal-viewer-host.js';

test('formal viewer mounts only accepted Goal-A domains and clears on other accepted domains', async () => {
  const scene = new Scene();
  const host = createGoalAFormalViewerHost(scene, { lod: 2 });
  try {
    assert.equal(host.current().ready, false);
    for (let i = 0; i < GOAL_A_DOMAINS.length; i++) {
      const domain = GOAL_A_DOMAINS[i];
      assert.equal(await host.applyAcceptedSnapshot({ domainId: domain.id, revision: i + 1 }), true);
      assert.equal(host.current().mountedDomain, domain.id);
      assert.equal(host.current().ready, true);
      assert.equal(scene.children.length, 1);
    }
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'weiyang-hub', revision: 5 }), true);
    assert.equal(host.current().ready, false);
    assert.equal(scene.children.length, 0);
  } finally { host.dispose(); }
});

test('Goal-A return and movement are local candidates over mounted support, never transfer completion', async () => {
  const scene = new Scene();
  const host = createGoalAFormalViewerHost(scene, { lod: 2 });
  try {
    const domain = GOAL_A_DOMAINS[0];
    assert.equal(host.stepAtFoot({ east: domain.return.east, north: domain.return.north, height: 0 }, domain.return.east, domain.return.north), undefined);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: domain.id, revision: 10 }), true);
    const info = host.current();
    assert.equal(info.mountedDomain, domain.id);
    const ready = host.readyInfo();
    assert.ok(ready);
    const hostScene = scene.children[0];
    assert.ok(hostScene);

    const anchor = ready.return;
    const intent = host.returnIntent({ east: anchor.east, north: anchor.north, height: anchor.height });
    assert.deepEqual(intent, { kind: 'request-transfer', sourceDomain: domain.id, targetDomain: 'weiyang-hub',
      authority: 'server-required', anchorId: anchor.id, terrainRevision: ready.terrainRevision });
    assert.ok(host.stepAtFoot({ east: anchor.east, north: anchor.north, height: anchor.height }, anchor.east + .1, anchor.north),
      'small movement remains supported by the authored terrain');
    assert.equal(host.stepAtFoot({ east: anchor.east, north: anchor.north, height: anchor.height }, anchor.east + 1, anchor.north), undefined,
      'large movement jumps are rejected rather than teleporting');
    assert.equal(host.returnIntent({ east: 0, north: 0, height: anchor.height }).kind, 'out-of-reach');
    assert.ok(hostScene);
  } finally { host.dispose(); }
});

test('stale/mismatched snapshots are ignored; disconnect unloads and dispose is terminal', async () => {
  const scene = new Scene();
  const host = createGoalAFormalViewerHost(scene, { lod: 2 });
  const domain = GOAL_A_DOMAINS[0];
  try {
    assert.equal(await host.applyAcceptedSnapshot({ domainId: domain.id, revision: 20 }), true);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'weiyang-hub', revision: 19 }), false);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: 'weiyang-hub', revision: 20 }), false);
    assert.equal(host.current().mountedDomain, domain.id);
    assert.equal(await host.applyAcceptedSnapshot(undefined), true);
    assert.equal(host.current().ready, false);
    assert.equal(scene.children.length, 0);
    assert.equal(await host.applyAcceptedSnapshot({ domainId: domain.id, revision: 20 }), true,
      'same accepted revision can be restored after transient disconnect');
  } finally { host.dispose(); }
  assert.equal(host.current().disposed, true);
  assert.equal(await host.applyAcceptedSnapshot({ domainId: domain.id, revision: 21 }), false);
  assert.equal(scene.children.length, 0);
});
