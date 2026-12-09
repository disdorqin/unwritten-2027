import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AppBase, AppOptions, BatchManager, BoxGeometry, Entity, Mesh, MeshInstance, NullGraphicsDevice,
  RenderComponentSystem, StandardMaterial, Texture,
} from 'playcanvas';
import {
  collectDrawInstances, collectSceneDrawInstances, createPrewarmSession, planFirstTurnPrewarm, planMountedDelta,
  plannedInstances, stepPrewarm, stepTextureUpload,
} from '../../../src/client/engine/rendering/q2/first-turn-prewarm';

function harness() {
  const device = new NullGraphicsDevice();
  const app = new AppBase({ id: 'q2-prewarm-test' } as HTMLCanvasElement);
  const opts = new AppOptions();
  opts.graphicsDevice = device;
  opts.batchManager = BatchManager;
  opts.componentSystems = [RenderComponentSystem];
  app.init(opts);
  const root = new Entity('asset', app);
  app.root.addChild(root);
  return { device, app, root };
}

function addInstance(root: Entity, app: AppBase, name: string, material: StandardMaterial, mesh: Mesh) {
  const entity = new Entity(name, app);
  root.addChild(entity);
  const instance = new MeshInstance(mesh, material, entity);
  entity.addComponent('render', { meshInstances: [instance] });
  return instance;
}

test('Q2-PREWARM groups by pipeline signature and still plans instances with culling disabled', () => {
  const { device, app, root } = harness();
  try {
    const wood = new StandardMaterial();
    const stone = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    const a = addInstance(root, app, 'a', wood, box);
    const b = addInstance(root, app, 'b', wood, box);
    const c = addInstance(root, app, 'c', stone, box);
    const hidden = addInstance(root, app, 'hidden', wood, box);
    hidden.visible = false;
    const unculled = addInstance(root, app, 'unculled', stone, box);
    unculled.cull = false;

    const plan = planFirstTurnPrewarm(collectDrawInstances(root));
    // Only the hidden instance is out of scope: an unculled instance is still drawn every frame.
    assert.equal(plan.totalInstances, 4);
    // One group per distinct material: the pipeline signature includes the material id.
    assert.equal(plan.groups.length, 2);
    const woodGroup = plan.groups.find(group => group.instances.includes(a))!;
    assert.deepEqual(woodGroup.instances.sort((x, y) => x.node.name.localeCompare(y.node.name)), [a, b]);
    const stoneGroup = plan.groups.find(group => group.instances.includes(c))!;
    assert.ok(stoneGroup.instances.includes(unculled), 'a cull-disabled instance still needs its pipeline');
    assert.ok(!plan.groups.some(group => group.instances.includes(hidden)));
    const reasons = Object.fromEntries(plan.skipped.map(entry => [entry.reason, entry.count]));
    assert.equal(reasons['already hidden; not part of the interactive draw set'], 1);
    assert.equal(plan.skipped.length, 1);
    assert.ok(plan.geometryBytes > 0, 'geometry bytes are exact, not a guess');
  } finally { app.destroy(); }
});

test('Q2-PREWARM a step leaves an already unculled instance unculled', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    const instance = addInstance(root, app, 'a', material, box);
    instance.cull = false;
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    stepPrewarm(session, { render: () => {} });
    assert.equal(instance.cull, false, 'the step must restore the host value, not force culling on');
    assert.equal(instance.visible, true);
  } finally { app.destroy(); }
});

test('Q2-PREWARM a step draws only its own groups and always restores visibility and culling', () => {
  const { device, app, root } = harness();
  try {
    const first = new StandardMaterial();
    const second = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    const a = addInstance(root, app, 'a', first, box);
    const b = addInstance(root, app, 'b', second, box);
    const plan = planFirstTurnPrewarm(collectDrawInstances(root));
    assert.equal(plan.groups.length, 2);
    const session = createPrewarmSession(plan);

    const drawn: string[][] = [];
    const render = () => {
      drawn.push([a, b].filter(instance => instance.visible).map(instance => instance.node.name));
    };
    const step = stepPrewarm(session, { render, budget: { maxGroups: 1 } });
    assert.equal(step.groups, 1);
    assert.equal(step.remaining, 1);
    assert.equal(step.done, false);
    // Exactly one group was drawn, and it was drawn with frustum culling disabled.
    assert.equal(drawn[0].length, 1);
    assert.equal(a.visible, true);
    assert.equal(a.cull, true, 'culling is restored after the step');
    assert.equal(b.visible, true);
    assert.equal(b.cull, true);

    const last = stepPrewarm(session, { render, budget: { maxGroups: 1 } });
    assert.equal(last.done, true);
    assert.equal(last.remaining, 0);
    assert.equal(drawn[1].length, 1);
    assert.notEqual(drawn[0][0], drawn[1][0], 'each step warms a different group');
    assert.equal(session.steps, 2);
  } finally { app.destroy(); }
});

test('Q2-PREWARM a throwing render still restores every instance', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    const a = addInstance(root, app, 'a', material, box);
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    assert.throws(() => stepPrewarm(session, { render: () => { throw new Error('host render failed'); } }), /host render failed/);
    assert.equal(a.visible, true);
    assert.equal(a.cull, true);
  } finally { app.destroy(); }
});

test('Q2-PREWARM a byte budget still takes one group so a huge group cannot deadlock the loop', () => {
  const { device, app, root } = harness();
  try {
    const first = new StandardMaterial();
    const second = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', first, box);
    addInstance(root, app, 'b', second, box);
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    const step = stepPrewarm(session, { render: () => {}, budget: { maxGroups: 8, maxBytes: 1 } });
    assert.equal(step.groups, 1, 'a zero or tiny byte budget must not stall the plan');
    assert.equal(step.remaining, 1);
  } finally { app.destroy(); }
});

test('Q2-PREWARM an empty plan is done immediately and never renders', () => {
  const { app, root } = harness();
  try {
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    assert.equal(session.done, true);
    let rendered = 0;
    const step = stepPrewarm(session, { render: () => { rendered += 1; } });
    assert.equal(step.done, true);
    assert.equal(rendered, 0);
  } finally { app.destroy(); }
});

test('Q2-PREWARM the scene-layer collector sees instances the hierarchy walk cannot', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', material, box);
    const orphan = new MeshInstance(box, material, new Entity('orphan', app));
    // The static batcher registers its baked instance straight onto a layer, never an entity.
    const layer = app.scene.layers.layerList.find(candidate => candidate.enabled)!;
    layer.addMeshInstances([orphan]);

    const fromHierarchy = collectDrawInstances(root);
    assert.ok(!fromHierarchy.includes(orphan));
    const fromScene = collectSceneDrawInstances(app);
    assert.ok(fromScene.includes(orphan), 'planning must cover batched instances');
    assert.ok(fromScene.length >= fromHierarchy.length);
  } finally { app.destroy(); }
});

test('Q2-PREWARM texture bytes are counted once per texture across instances', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const texture = new Texture(device, { width: 8, height: 8, format: device.getRenderableHdrFormat?.() ?? undefined });
    (material as unknown as Record<string, unknown>).diffuseMap = texture;
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', material, box);
    addInstance(root, app, 'b', material, box);
    const plan = planFirstTurnPrewarm(collectDrawInstances(root));
    // 8*8*4 base bytes plus the mip chain, charged once even though two instances share the material.
    assert.equal(plan.textureBytes, Math.round(8 * 8 * 4 * 4 / 3));
  } finally { app.destroy(); }
});

test('Q2-PREWARM texture upload steps upload each texture once and skip already-uploaded ones', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const big = new Texture(device, { width: 16, height: 16 });
    const small = new Texture(device, { width: 4, height: 4 });
    (material as unknown as Record<string, unknown>).diffuseMap = big;
    (material as unknown as Record<string, unknown>).normalMap = small;
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', material, box);

    const plan = planFirstTurnPrewarm(collectDrawInstances(root));
    assert.equal(plan.textures.length, 2);
    // Largest first, so the expensive upload gets a step of its own.
    assert.equal(plan.textures[0], big);
    const session = createPrewarmSession(plan);
    assert.equal(session.texturesDone, false);

    const uploaded: Texture[] = [];
    big.upload = () => { uploaded.push(big); };
    small.upload = () => { uploaded.push(small); };
    const first = stepTextureUpload(session, { budget: { maxTextures: 1 } });
    assert.equal(first.uploaded, 1);
    assert.equal(first.remaining, 1);
    assert.equal(first.done, false);
    assert.deepEqual(uploaded, [big]);

    const second = stepTextureUpload(session, { budget: { maxTextures: 4 } });
    assert.equal(second.uploaded, 1);
    assert.equal(second.done, true);
    assert.equal(session.texturesDone, true);
    assert.deepEqual(uploaded, [big, small]);

    // A finished session uploads nothing and never calls upload() again.
    const third = stepTextureUpload(session, { budget: { maxTextures: 4 } });
    assert.equal(third.uploaded, 0);
    assert.equal(third.done, true);
    assert.equal(uploaded.length, 2);
  } finally { app.destroy(); }
});

test('Q2-PREWARM a texture the engine no longer needs is counted, not re-uploaded', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    const texture = new Texture(device, { width: 8, height: 8 });
    (material as unknown as Record<string, unknown>).diffuseMap = texture;
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', material, box);
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    (texture as unknown as { _needsUpload: boolean })._needsUpload = false;
    (texture as unknown as { _needsMipmapsUpload: boolean })._needsMipmapsUpload = false;
    let calls = 0;
    texture.upload = () => { calls += 1; };
    const step = stepTextureUpload(session);
    assert.equal(step.uploaded, 0);
    assert.equal(step.alreadyUploaded, 1);
    assert.equal(calls, 0, 're-uploading a settled texture would be wasted GPU work');
  } finally { app.destroy(); }
});

test('Q2-PREWARM a byte budget still takes one texture so a huge texture cannot stall the loop', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial();
    (material as unknown as Record<string, unknown>).diffuseMap = new Texture(device, { width: 32, height: 32 });
    (material as unknown as Record<string, unknown>).normalMap = new Texture(device, { width: 32, height: 32 });
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    addInstance(root, app, 'a', material, box);
    const session = createPrewarmSession(planFirstTurnPrewarm(collectDrawInstances(root)));
    let calls = 0;
    for (const texture of session.plan.textures) texture.upload = () => { calls += 1; };
    const step = stepTextureUpload(session, { budget: { maxTextures: 8, maxBytes: 1 } });
    assert.equal(step.uploaded, 1);
    assert.equal(calls, 1);
    assert.equal(step.remaining, 1);
  } finally { app.destroy(); }
});

test('Q2-PREWARM a mounted delta plans only what an earlier plan did not cover', () => {
  const { device, app, root } = harness();
  try {
    const resident = new StandardMaterial();
    const arriving = new StandardMaterial();
    const box = Mesh.fromGeometry(device, new BoxGeometry());
    const a = addInstance(root, app, 'resident', resident, box);
    const first = planFirstTurnPrewarm(collectDrawInstances(root));
    const covered = plannedInstances(first);
    assert.ok(covered.has(a));

    const b = addInstance(root, app, 'arriving', arriving, box);
    const delta = planMountedDelta(collectDrawInstances(root), covered);
    assert.equal(delta.totalInstances, 1);
    assert.deepEqual(delta.groups.flatMap(group => group.instances), [b]);
    // The resident instance is not re-warmed, so the delta cannot redo finished work.
    assert.ok(!delta.groups.some(group => group.instances.includes(a)));
  } finally { app.destroy(); }
});

test('Q2-PREWARM weak coverage distinguishes identical geometry by instance identity', () => {
  const { device, app, root } = harness();
  try {
    const material = new StandardMaterial(), mesh = Mesh.fromGeometry(device, new BoxGeometry());
    const resident = addInstance(root, app, 'resident', material, mesh);
    const guest = addInstance(root, app, 'guest', material, mesh);
    const covered = new WeakSet([resident]), live = collectDrawInstances(root);
    const delta = planMountedDelta(live, covered);
    assert.deepEqual([...plannedInstances(delta)], [guest]);
    for (const instance of plannedInstances(delta)) covered.add(instance);
    assert.equal(planMountedDelta(live, covered).totalInstances, 0);
  } finally { app.destroy(); }
});
