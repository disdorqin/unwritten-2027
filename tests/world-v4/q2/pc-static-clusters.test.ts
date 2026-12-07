import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AppBase, AppOptions, BatchManager, BoxGeometry, Entity, Mesh, MeshInstance, NullGraphicsDevice,
  RenderComponentSystem, StandardMaterial,
} from 'playcanvas';
import {applyStaticClusters, getStaticVisualBounds} from '../../../src/client/engine/rendering/q2/pc-static-clusters';

test('locked engine null device retains every transform, restores source layers and releases buffers', () => {
  const device = new NullGraphicsDevice();
  const app = new AppBase({id: 'q2-static-cpu-test'} as HTMLCanvasElement);
  const opts = new AppOptions();
  opts.graphicsDevice = device;
  opts.batchManager = BatchManager;
  opts.componentSystems = [RenderComponentSystem];
  app.init(opts);
  const root = new Entity('asset',app);
  app.root.addChild(root);
  const material = new StandardMaterial();
  const shared = Mesh.fromGeometry(device, new BoxGeometry());
  function source(name: string, x: number, mesh: Mesh) {
    const entity = new Entity(name, app);
    root.addChild(entity);
    entity.setPosition(x, 1, 2);
    const instance = new MeshInstance(mesh, material, entity);
    entity.addComponent('render', {meshInstances: [instance]});
    return instance;
  }
  try {
    const a = source('repeat', 10, shared);
    const b = source('repeat', 12, shared);
    const c = source('fixed', 20, Mesh.fromGeometry(device, new BoxGeometry()));
    const d = source('fixed', 21, Mesh.fromGeometry(device, new BoxGeometry()));
    const door = source('door', 25, shared);
    const custom = source('repeat', 26, shared);
    custom.setCustomAabb(custom.aabb.clone());
    const original = getStaticVisualBounds([a,b])!;
    const classify = (r: {entity: Entity}) => r.entity.name === 'door' ? null : 'local';
    const buffers = new Set(device.buffers);
    const lease = applyStaticClusters(app, root, {classify});
    assert.equal(lease.stats.instancedSources, 2);
    assert.equal(lease.stats.staticBatchSources, 2);
    assert.equal(a.instancingCount, 2);
    assert.equal(b.visible, false);
    assert.ok(custom.visible && door.visible);
    const bounds = getStaticVisualBounds([a,b])!;
    assert.deepEqual(bounds.getMin(), original.getMin());
    assert.deepEqual(bounds.getMax(), original.getMax());
    assert.ok((c.node as Entity).render!.batchGroupId >= 0);
    assert.throws(() => applyStaticClusters(app, root, {classify}), /already active/);
    root.enabled = false;
    lease.dispose();
    assert.equal((c.node as Entity).render!.batchGroupId, -1);
    assert.equal((d.node as Entity).render!.batchGroupId, -1);
    root.enabled = true;
    assert.equal(a.instancingCount, 0);
    assert.equal(b.visible, true);
    assert.deepEqual(new Set(device.buffers), buffers);
    const next = applyStaticClusters(app, root, {classify});
    lease.dispose();
    assert.throws(() => applyStaticClusters(app, root, {classify}), /already active/);
    next.dispose();
  } finally {
    root.destroy();
    material.destroy();
    app.destroy();
  }
});
