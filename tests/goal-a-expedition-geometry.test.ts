import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { createGoalAExpeditionGeometry } from '../tools/voxel-tavern/town-blockout/goal-a-expedition-geometry.js';
import { createGoalAFormalViewerHost } from '../tools/voxel-tavern/town-blockout/goal-a-formal-viewer-host.js';
import { createGoalBExpeditionTransferWorldPolicy } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-transfer-policy.js';
import { goalBAnchorSamplingPoint, goalBExpeditionManifests } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest.js';
import { createGoalBWeiyangExpeditionPort } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-expedition-port.js';

test('GA21 A anchors resolve against mounted support and remain room-local, including nonzero origins', () => {
  const geometry = createGoalAExpeditionGeometry();
  try {
    assert.equal(geometry.prepare('alien-garden-dome'), false);
    for (const manifest of goalBExpeditionManifests.filter(item => item.owner === 'A')) {
      assert.equal(geometry.prepare(manifest.domainId), true, manifest.domainId);
      for (const anchor of [manifest.entry, manifest.return]) {
        const probe = goalBAnchorSamplingPoint(manifest, anchor);
        const foot = geometry.resolvePlanetAnchor(manifest.domainId, probe);
        assert.ok(foot);
        assert.deepEqual([foot.east, foot.north], [anchor.east, anchor.north]);
        assert.equal(geometry.canStand(manifest.domainId, { ...foot, height: foot.height + .5 }), false);
        assert.equal(geometry.resolvePlanetAnchor(manifest.domainId, { ...probe, east: probe.east + 1 }), undefined);
      }
    }
  } finally { geometry.dispose(); }
  assert.equal(geometry.ready('alien-red-landing'), false);
  assert.equal(geometry.prepare('alien-red-landing'), false);
});

test('Weiyang port to Red Landing and back through existing policy and real walk support', async () => {
  const geometry = createGoalAExpeditionGeometry(), port = createGoalBWeiyangExpeditionPort();
  const scene = new Scene(), viewer = createGoalAFormalViewerHost(scene);
  const hub = 'weiyang-hub', red = 'alien-red-landing';
  const gate = port.consoleApproach;
  const landing = { east: port.anchor.east, north: port.anchor.north - 3, height: port.anchor.height };
  const canStandHub = (p: typeof gate) => port.floorHeightAt(p.east, p.north) === p.height &&
    port.isWalkable(p.east, p.north, .28) && !port.blockedAt(p.east, p.north, p.height);
  const policy = createGoalBExpeditionTransferWorldPolicy(() => ({
    ...geometry,
    ready: id => id === hub || geometry.ready(id),
    prepare: id => id === hub || geometry.prepare(id),
    canStand: (id, foot) => id === hub ? canStandHub(foot) : geometry.canStand(id, foot),
    hubGate: id => port.directory.some(item => item.targets.some(target => target.domainId === id)) &&
      canStandHub(gate) ? gate : undefined,
    hubLanding: () => landing,
    // Fixture principal only: production authorization stays with B.
    authorized: principal => principal === 'test-authorized',
  }));
  const outward = { playerId: 'peer', requestId: 'expedition-out', sourceDomain: hub, targetDomain: red,
    sourceRevision: 1, acceptedPose: { ...gate, yaw: 0 } };
  try {
    assert.deepEqual(await policy.resolve(outward, 'not-authorized'), { kind: 'rejected', reason: 'locked' });
    assert.equal(geometry.ready(red), false);
    const arrival = await policy.resolve(outward, 'test-authorized');
    assert.equal(arrival.kind, 'accepted');
    if (arrival.kind !== 'accepted') return;
    assert.equal(await viewer.applyAcceptedSnapshot({ domainId: red, revision: 2 }), true);
    let foot = arrival.landing;
    const back = { ...outward, requestId: 'expedition-return', sourceRevision: 2, sourceDomain: red, targetDomain: hub };
    assert.deepEqual(await policy.resolve({ ...back, acceptedPose: foot }, 'test-authorized'),
      { kind: 'rejected', reason: 'out-of-reach' });
    for (let east = foot.east + .125; east <= 80; east += .125) {
      const next = viewer.stepAtFoot(foot, east, foot.north);
      assert.ok(next, `unsupported step E${east}`);
      foot = { ...next, yaw: foot.yaw };
    }
    assert.equal(viewer.returnIntent(foot).kind, 'request-transfer');
    const returned = await policy.resolve({ ...back, acceptedPose: foot }, 'test-authorized');
    assert.equal(returned.kind, 'accepted');
    if (returned.kind === 'accepted') assert.deepEqual(returned.landing, { ...landing, yaw: 0 });
    assert.equal(await viewer.applyAcceptedSnapshot({ domainId: hub, revision: 3 }), true);
    assert.equal(scene.children.length, 0);
  } finally { viewer.dispose(); geometry.dispose(); port.dispose(); }
});
