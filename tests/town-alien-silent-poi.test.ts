import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, BufferGeometry, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import {
  createSilentImpactCrater, createSilentObservationCenter,
  createSilentRelayStation, createSilentStargazingPlatform,
} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/silent-signal-pois';

function hitsBlocker(asset: { collision: readonly { center: readonly [number, number, number]; size: readonly [number, number, number]; yaw?: number; role: string }[] }, point: readonly [number, number, number]): boolean {
  return asset.collision.some((shape) => {
    if (shape.role !== 'blocker') return false;
    const dx = point[0] - shape.center[0], dy = point[1] - shape.center[1], dz = point[2] - shape.center[2];
    const yaw = shape.yaw ?? 0;
    const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const localZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(localX) <= shape.size[0] / 2 && Math.abs(dy) <= shape.size[1] / 2 && Math.abs(localZ) <= shape.size[2] / 2;
  });
}

test('GA24: relay, observation array, and open-air platform are measurable low-poly assets', () => {
  const assets = [createSilentRelayStation(), createSilentObservationCenter(), createSilentStargazingPlatform()];
  try {
    assert.deepEqual(assets.map(({ id }) => id), [
      'signal-relay-station', 'observation-center-array', 'silent-stargazing-platform',
    ]);
    assert.deepEqual(assets.map(({ size }) => [size.east, size.north]), [[24, 28], [40, 32], [60.6, 32]],
      'relay retains the six-step north apron; viewing deck remains 48×32m plus west stair apron');
    assert.ok(assets[0].collision.some(({ yaw }) => yaw !== undefined), 'hex wall collision retains its wall rotation');
    assert.equal(assets[2].collision.filter(({ role }) => role === 'support').length, 17,
      'the raised 48×32m deck has sixteen real stair treads along its west approach');
    const reflector=assets[0].group.getObjectByName('goal-a/silent-radio/concave-reflector') as Mesh;
    assert.ok(reflector?.isMesh);
    const geometry=reflector.geometry,p=geometry.getAttribute('position'),index=geometry.getIndex()!;
    for(let i=0;i<index.count;i+=3){
      const a=new Vector3().fromBufferAttribute(p,index.getX(i));
      const b=new Vector3().fromBufferAttribute(p,index.getX(i+1));
      const c=new Vector3().fromBufferAttribute(p,index.getX(i+2));
      assert.ok(b.sub(a).cross(c.sub(a)).z>1e-8,'reflector fronts face its receivers without degenerate triangles');
    }
    assert.equal(assets[0].group.children.filter(n=>n.name.startsWith('goal-a/silent-relay/solar-panel-')).length,3);
    assert.equal(hitsBlocker(assets[0], [0, 1.3, -4.42]), false, 'relay doorway remains a real clear capsule corridor');
    assert.equal(hitsBlocker(assets[0], [0, 1.8, 4.42]), true, 'relay shell blocks the rear wall');
    const observatoryMarks = assets[1].group.getObjectByName('goal-a:silent-signal:ca03-observatory-chart-marks');
    assert.ok(observatoryMarks, 'CA03 fixed calibration marks are mounted on the accessible central star chart');
    assert.equal(observatoryMarks!.userData.assetDescriptor.assetId, 'goal-a/silent-observatory/ca03-chart-marks');
    assert.equal(observatoryMarks!.userData.assetDescriptor.renderClass, 'S0');
    assert.equal(observatoryMarks!.userData.assetDescriptor.collision, false);
    assert.equal(observatoryMarks!.userData.assetDescriptor.interaction, false);
    assert.equal(observatoryMarks!.children.length, 16, 'the visible 8-way chart bearing has a primary mark and secondary tick per direction');
    assert.equal(assets[1].collision.filter(({ role }) => role === 'blocker').length, 8,
      'visual service marks do not add physical blockers or narrow the chart aisle');
    const dishCounts: number[] = [];
    for (const asset of assets) {
      assert.ok(asset.group.children.length >= 20, `${asset.id} has distinguishable structural/detail pieces`);
      assert.ok(asset.collision.some(({ role }) => role === 'support'));
      assert.ok(asset.collision.some(({ role }) => role === 'blocker'));
      for (const shape of asset.collision) {
        assert.ok([...shape.center, ...shape.size].every(Number.isFinite));
        assert.ok(shape.size.every((dimension) => dimension > 0));
        assert.ok(Math.abs(shape.center[0]) + shape.size[0] / 2 <= asset.size.east / 2 + 1);
        assert.ok(Math.abs(shape.center[2]) + shape.size[2] / 2 <= asset.size.north / 2 + 1);
      }
      const bounds = new Box3().setFromObject(asset.group);
      const dims = bounds.getSize(new Vector3());
      assert.ok(Number.isFinite(dims.x + dims.y + dims.z));
      assert.ok(dims.x <= asset.size.east + 1.5, `${asset.id} east extent`);
      assert.ok(dims.z <= asset.size.north + 1.5, `${asset.id} north extent`);
      assert.ok(dims.y <= asset.size.height + 1.5, `${asset.id} height`);
      asset.group.traverse((obj) => {
        if (!(obj as Mesh).isMesh) return;
        const mesh = obj as Mesh;
        const positions = mesh.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          assert.ok(Number.isFinite(positions.getX(i)) && Number.isFinite(positions.getY(i)) && Number.isFinite(positions.getZ(i)));
        }
        const normals = mesh.geometry.getAttribute('normal');
        if (normals) for (let i = 0; i < normals.count; i++) {
          assert.ok(Number.isFinite(normals.getX(i)) && Number.isFinite(normals.getY(i)) && Number.isFinite(normals.getZ(i)));
        }
        if (mesh.geometry.isBufferGeometry && mesh.geometry.getAttribute('position').count > 50) dishCounts.push(1);
        assert.ok((mesh.material as MeshStandardMaterial).isMeshStandardMaterial);
      });
    }
    let geometryDisposed = 0;
    const probe = assets[0].group.children.find((child) => (child as Mesh).isMesh) as Mesh;
    probe.geometry.addEventListener('dispose', () => geometryDisposed++);
    assets[0].dispose();
    assert.ok(geometryDisposed > 0, 'first disposal releases renderer geometry');
    const afterDispose = geometryDisposed;
    assets[0].dispose();
    assert.equal(geometryDisposed, afterDispose, 'second disposal is idempotent');
    assert.ok(dishCounts.length >= 4, 'relay and observatory carry independent faceted radio dishes');
    assert.ok(assets[2].group.children.some((child) => (child as Mesh).isMesh && (child as Mesh).geometry.type === 'TorusGeometry'),
      'stargazing chart includes a horizontal instrument ring');
  } finally {
    assets.forEach((asset) => { asset.dispose(); asset.dispose(); });
  }
});

test('GA24: crater is an exact visual/support triangulation with frozen ranges', () => {
  const crater = createSilentImpactCrater(75, 16, 5);
  try {
    assert.equal(crater.id, 'impact-crater-ring');
    assert.deepEqual([crater.size.east, crater.size.north], [150, 150]);
    assert.equal(crater.supportGeometry, (crater.group.children[0] as Mesh).isMesh ? (crater.group.children[0] as Mesh).geometry : undefined);
    assert.equal(crater.collision.length, 6, 'only the six visible basalt shards use blocker boxes');
    assert.ok(crater.collision.every(({ role }) => role === 'blocker'));
    const geometry = crater.supportGeometry!;
    const positions = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color');
    const normals = geometry.getAttribute('normal');
    const indices = geometry.getIndex();
    assert.ok(positions.count > 1000);
    assert.ok(indices && indices.count > 6000);
    assert.ok(normals.count === positions.count);
    assert.ok(colors.count === positions.count);
    const floorTone = [colors.getX(0), colors.getY(0), colors.getZ(0)];
    const rimTone = [colors.getX(20 * 129), colors.getY(20 * 129), colors.getZ(20 * 129)];
    assert.ok(Math.hypot(floorTone[0] - rimTone[0], floorTone[1] - rimTone[1], floorTone[2] - rimTone[2]) > 0.1);
    for (let i = 0; i < normals.count; i++) {
      if (Math.abs(normals.getY(i)) > 1e-8) assert.ok(normals.getY(i) > 0, `crater surface normal ${i}`);
    }
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      assert.ok(Number.isFinite(positions.getX(i) + y + positions.getZ(i)));
      low = Math.min(low, y); high = Math.max(high, y);
    }
    assert.ok(low <= -15 && high >= 4);
    const edgeStart = 24 * (128 + 1);
    for (let i = 0; i <= 128; i += 16) assert.ok(Math.abs(positions.getY(edgeStart + i)) < 1e-5, 'crater mesh returns to its sampled outer surface');
    assert.throws(() => createSilentImpactCrater(59, 16, 5), RangeError);
  } finally {
    crater.dispose();
    crater.dispose();
  }
});

test('GA24/R3: crater edge follows canonical terrain and the same triangles remain support authority', () => {
  const context = {
    centerEast: 200,
    centerNorth: 210,
    sampleHeight: (east: number, north: number) => 37 + east * 0.02 + north * 0.01,
  };
  const crater = createSilentImpactCrater(75, 16, 5, context);
  try {
    const geometry = crater.supportGeometry!;
    const positions = geometry.getAttribute('position');
    const centerIndex = 0;
    assert.ok(Math.abs(positions.getY(centerIndex)) < 1e-5);
    for (let i = 0; i < positions.count; i++) {
      const east = context.centerEast + positions.getX(i);
      const north = context.centerNorth - positions.getZ(i);
      const expected = context.sampleHeight(east, north) - context.sampleHeight(context.centerEast, context.centerNorth);
      assert.ok(Math.abs(positions.getY(i) - expected) < 1e-5, 'render/support mesh uses identical canonical terrain heights');
    }
    const indices = geometry.getIndex()!;
    assert.equal(indices.count, 24 * 128 * 6);
    assert.ok(geometry.getAttribute('color').count === positions.count);
    const supportSurface = crater.supportGeometry;
    assert.equal(supportSurface, geometry, 'rendering and support share the identical vertex/index buffers');
  } finally {
    crater.dispose();
  }
});
