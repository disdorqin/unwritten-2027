import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene } from 'three';
import { createAcceptedDomainSceneMount } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-runtime';
import { goalBExpeditionHubDomain } from '../tools/voxel-tavern/town-blockout/goal-b-expedition-transfer-adapter';

function resource() {
  const group = new Group();
  let disposed = 0;
  return { group, dispose() { disposed++; }, disposed: () => disposed };
}

test('Weiyang composition mounts only for an accepted hub snapshot and releases on domain exit', async () => {
  const scene = new Scene();
  const resources: ReturnType<typeof resource>[] = [];
  const runtime = createAcceptedDomainSceneMount(scene, goalBExpeditionHubDomain, () => {
    const next = resource(); resources.push(next); return next;
  });

  assert.equal(await runtime.applyAcceptedState({ domainId: 'alien-red-landing', revision: 1 }), true);
  assert.equal(scene.children.length, 0);
  assert.equal(resources.length, 0);

  assert.equal(await runtime.applyAcceptedState({ domainId: goalBExpeditionHubDomain, revision: 2 }), true);
  assert.equal(scene.children.length, 1);
  assert.equal(runtime.status().mounted, true);

  assert.equal(await runtime.applyAcceptedState({ domainId: 'alien-red-landing', revision: 3 }), true);
  assert.equal(scene.children.length, 0);
  assert.equal(resources[0]!.disposed(), 1);
  await runtime.dispose();
  await runtime.dispose();
  assert.equal(resources[0]!.disposed(), 1);
});

test('reconnect can restore the same accepted revision after link loss released its scene', async () => {
  const scene = new Scene();
  const resources: ReturnType<typeof resource>[] = [];
  const runtime = createAcceptedDomainSceneMount(scene, goalBExpeditionHubDomain, () => {
    const next = resource(); resources.push(next); return next;
  });

  const accepted = { domainId: goalBExpeditionHubDomain, revision: 7 } as const;
  await runtime.applyAcceptedState(accepted);
  await runtime.applyAcceptedState(undefined);
  assert.equal(scene.children.length, 0);
  assert.equal(resources[0]!.disposed(), 1);
  assert.equal(await runtime.applyAcceptedState(accepted), true);
  assert.equal(scene.children.length, 1);
  assert.equal(resources.length, 2);
  await runtime.dispose();
  assert.equal(resources[1]!.disposed(), 1);
});

test('stale revisions and same-revision domain changes cannot mount a different scene', async () => {
  const scene = new Scene();
  let created = 0;
  const runtime = createAcceptedDomainSceneMount(scene, goalBExpeditionHubDomain, () => {
    created++; return resource();
  });
  await runtime.applyAcceptedState({ domainId: goalBExpeditionHubDomain, revision: 9 });

  assert.equal(await runtime.applyAcceptedState({ domainId: 'alien-garden-dome', revision: 8 }), false);
  assert.equal(await runtime.applyAcceptedState({ domainId: 'alien-garden-dome', revision: 9 }), false);
  assert.equal(scene.children.length, 1);
  assert.equal(created, 1);
  await runtime.dispose();
});

test('an in-flight GLB scene finishing after an accepted domain exit is disposed, not mounted', async () => {
  const scene = new Scene();
  let finish!: (value: ReturnType<typeof resource>) => void;
  let created!: ReturnType<typeof resource>;
  let announceFactoryStart!: () => void;
  const factoryStarted = new Promise<void>(resolve => { announceFactoryStart = resolve; });
  const runtime = createAcceptedDomainSceneMount(scene, goalBExpeditionHubDomain, () => {
    announceFactoryStart();
    return new Promise<ReturnType<typeof resource>>(resolve => { finish = value => { created = value; resolve(value); }; });
  });

  const entering = runtime.applyAcceptedState({ domainId: goalBExpeditionHubDomain, revision: 1 });
  await factoryStarted;
  const leaving = runtime.applyAcceptedState({ domainId: 'alien-signal-relay', revision: 2 });
  finish(resource());
  await Promise.all([entering, leaving]);
  assert.equal(scene.children.length, 0);
  assert.equal(created!.disposed(), 1);
  await runtime.dispose();
  assert.equal(created!.disposed(), 1);
});
