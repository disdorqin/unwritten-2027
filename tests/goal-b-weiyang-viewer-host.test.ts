import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene, Mesh, BoxGeometry, MeshStandardMaterial } from 'three';
import { createGoalBWeiyangViewerHost } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-viewer-host.js';
import { goalBExpeditionHubDomain } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-transfer-adapter.js';
import type { createGoalBWeiyangScene } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene.js';

async function fixture() {
  return createGoalBWeiyangViewerHost(new Scene(), {
    createScene: async () => await (await import('../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene.js'))
      .createGoalBWeiyangScene({ loader: { loadAsync: async () => {
        const model = new Group();
        model.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff })));
        return { scene: model };
      } } as never }) as Awaited<ReturnType<typeof createGoalBWeiyangScene>>,
  });
}

test('ordinary host keeps Weiyang detached until the accepted hub domain arrives and releases on exit', async () => {
  const host = await fixture();
  try {
    assert.equal(host.status().ready, false);
    assert.equal(await host.applyAcceptedDomain({ domainId: 'alien-red-landing', revision: 1 }), true);
    assert.equal(host.status().ready, false);
    assert.equal(host.activitySnapshot(), undefined);

    assert.equal(await host.applyAcceptedDomain({ domainId: goalBExpeditionHubDomain, revision: 2 }), true);
    assert.equal(host.status().ready, true);
    assert.equal(host.status().expeditionTargets, 6);
    const local = host.activitySnapshot();
    assert.equal(local?.authority, 'local-only');
    assert.equal(local?.navigation.activityId, 'weiyang.navigation-simulation');
    assert.equal(local?.navigation.localOnly, true);

    assert.equal(await host.applyAcceptedDomain({ domainId: 'alien-red-landing', revision: 3 }), true);
    assert.equal(host.status().ready, false);
    assert.equal(host.activitySnapshot(), undefined);
  } finally { await host.dispose(); }
});

test('movement and expedition intent require accepted hub, console footing and never open gates', async () => {
  const host = await fixture();
  try {
    assert.equal(host.step({ east: 294, north: 256, height: 0 }, 294.1, 256, 'middle'), undefined);
    assert.equal(await host.applyAcceptedDomain({ domainId: goalBExpeditionHubDomain, revision: 4 }), true);
    assert.ok(host.step({ east: 294, north: 256, height: 0 }, 294.1, 256, 'middle'));
    assert.ok(host.stepAtHeight({ east: 294, north: 256, height: 0 }, 294.1, 256),
      'the ordinary viewer resolves the deck from accepted foot height');
    assert.equal(host.stepAtHeight({ east: 294, north: 256, height: 40 }, 294.1, 256), undefined,
      'unmapped heights cannot be treated as a valid deck');

    const before = host.status();
    const noAuthority = host.selectExpeditionTarget({ east: 256, north: 240, height: 0 }, 'alien-red-landing');
    assert.equal(noAuthority.kind, 'out-of-reach');
    const selection = host.selectExpeditionTarget({ east: 253.75, north: 208.75, height: 0 }, 'alien-red-landing');
    assert.equal(selection.kind, 'request-transfer');
    if (selection.kind === 'request-transfer') {
      assert.equal(selection.authority, 'server-required');
      assert.equal(selection.sourceDomain, goalBExpeditionHubDomain);
      assert.equal(selection.targetDomain, 'alien-red-landing');
    }
    assert.deepEqual(host.status(), before);
  } finally { await host.dispose(); }
});

test('the ordinary-viewer return intent is only exposed on the physical hub throat and stays server-owned', async () => {
  const host = await fixture();
  try {
    assert.equal(host.selectReturnTarget({ east: 256, north: 218, height: 0 }).kind, 'unavailable');
    assert.equal(await host.applyAcceptedDomain({ domainId: goalBExpeditionHubDomain, revision: 5 }), true);
    assert.equal(host.selectReturnTarget({ east: 280, north: 256, height: 0 }).kind, 'out-of-reach');
    assert.deepEqual(host.selectReturnTarget({ east: 256, north: 215.2, height: 0 }), {
      kind: 'request-transfer', sourceDomain: goalBExpeditionHubDomain, targetDomain: 'town', authority: 'server-required',
    });
  } finally { await host.dispose(); }
});

test('stale accepted domain snapshots cannot remount a departed Weiyang scene', async () => {
  const host = await fixture();
  try {
    assert.equal(await host.applyAcceptedDomain({ domainId: goalBExpeditionHubDomain, revision: 10 }), true);
    assert.equal(await host.applyAcceptedDomain({ domainId: 'alien-garden-dome', revision: 11 }), true);
    assert.equal(await host.applyAcceptedDomain({ domainId: goalBExpeditionHubDomain, revision: 9 }), false);
    assert.equal(host.status().ready, false);
  } finally { await host.dispose(); }
});
