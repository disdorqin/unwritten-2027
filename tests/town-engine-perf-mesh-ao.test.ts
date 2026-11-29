import assert from 'node:assert/strict';
import test from 'node:test';
import {BoxGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type BufferGeometry} from 'three';
import {hemisphereSamples, orthonormalBasis, radicalInverse2, rotateSample} from '../tools/voxel-tavern/town-blockout/engine-perf/rendering/hemisphere-samples.ts';
import {bakeMeshAmbientOcclusion} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/mesh-ao-bake.ts';

/** Returns the vertex index whose position is closest to the target. */
function nearestVertex(geometry: BufferGeometry, target: Vector3): number {
  const positions = geometry.getAttribute('position');
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < positions.count; index += 1) {
    const dx = positions.getX(index) - target.x;
    const dy = positions.getY(index) - target.y;
    const dz = positions.getZ(index) - target.z;
    const distance = dx * dx + dy * dy + dz * dz;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

function luminanceAt(geometry: BufferGeometry, index: number): number {
  const colors = geometry.getAttribute('color');
  return (colors.getX(index) + colors.getY(index) + colors.getZ(index)) / 3;
}

function fixture(): {floor: Mesh; crate: Mesh; room: Mesh[]} {
  const floor = new Mesh(new PlaneGeometry(4, 4, 16, 16), new MeshStandardMaterial({side: DoubleSide}));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);
  const crate = new Mesh(new BoxGeometry(1, 0.4, 1), new MeshStandardMaterial({side: DoubleSide}));
  crate.position.set(0.8, 0.21, 0);
  const wall = new Mesh(new BoxGeometry(4, 2, 0.2), new MeshStandardMaterial({side: DoubleSide}));
  wall.position.set(0, 1, -1.9);
  floor.updateWorldMatrix(true, false);
  crate.updateWorldMatrix(true, false);
  wall.updateWorldMatrix(true, false);
  return {floor, crate, room: [crate, wall]};
}

test('hemisphere samples are deterministic, unit length and above the equator', () => {
  const first = hemisphereSamples(32);
  const second = hemisphereSamples(32);
  assert.equal(first.length, 96);
  assert.deepEqual([...first], [...second]);
  for (let index = 0; index < 32; index += 1) {
    const x = first[index * 3]!;
    const y = first[index * 3 + 1]!;
    const z = first[index * 3 + 2]!;
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-6);
    assert.ok(y >= 0);
  }
  assert.ok(radicalInverse2(1) > 0 && radicalInverse2(1) < 1);
});

test('orthonormal basis and rotation keep directions in the hemisphere of the normal', () => {
  const normal = new Vector3(0.3, 0.9, -0.2).normalize();
  const basis = orthonormalBasis(normal.x, normal.y, normal.z);
  const tangent = new Vector3(basis.tx, basis.ty, basis.tz);
  const bitangent = new Vector3(basis.bx, basis.by, basis.bz);
  assert.ok(Math.abs(tangent.dot(normal)) < 1e-6);
  assert.ok(Math.abs(bitangent.dot(normal)) < 1e-6);
  const samples = hemisphereSamples(8);
  const out = new Float32Array(3);
  for (let index = 0; index < 8; index += 1) {
    rotateSample(basis, samples[index * 3]!, samples[index * 3 + 1]!, samples[index * 3 + 2]!, normal.x, normal.y, normal.z, out, 0);
    const direction = new Vector3(out[0]!, out[1]!, out[2]!);
    assert.ok(Math.abs(direction.length() - 1) < 1e-6);
    assert.ok(direction.dot(normal) >= -1e-6);
  }
});

test('bakes darker colors under a crate and leaves far floor bright', () => {
  const {floor, room} = fixture();
  const result = bakeMeshAmbientOcclusion(floor, {occluders: [floor, ...room], samples: 24, radius: 1.2, bias: 0.01, minBrightness: 0.3});
  assert.equal(result.deindexed, true);
  assert.ok(result.vertexCount > 0);
  assert.equal(result.rays, result.vertexCount * 24);
  assert.ok(result.averageOcclusion > 0);
  assert.equal(floor.geometry.getAttribute('color'), undefined, 'source geometry must stay untouched');

  const underCrate = luminanceAt(result.geometry, nearestVertex(result.geometry, new Vector3(0.4, 0, 0.2)));
  const openFloor = luminanceAt(result.geometry, nearestVertex(result.geometry, new Vector3(-1.9, 0, -1.9)));
  assert.ok(underCrate < openFloor - 0.1, `crate contact should darken (under=${underCrate}, open=${openFloor})`);
  const colors = result.geometry.getAttribute('color');
  assert.ok(colors.getX(0) >= 0.3 - 1e-6 && colors.getX(0) <= 1 + 1e-6);
});

test('baking is deterministic and can multiply into existing vertex colors', () => {
  const first = fixture();
  const second = fixture();
  const one = bakeMeshAmbientOcclusion(first.floor, {occluders: [first.floor, ...first.room], samples: 16, radius: 1, bias: 0.01});
  const two = bakeMeshAmbientOcclusion(second.floor, {occluders: [second.floor, ...second.room], samples: 16, radius: 1, bias: 0.01});
  assert.deepEqual([...one.geometry.getAttribute('color').array], [...two.geometry.getAttribute('color').array]);
  assert.equal(one.hits, two.hits);

  const tinted = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({vertexColors: true}));
  const positions = tinted.geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  colors.fill(0.5);
  tinted.geometry.setAttribute('color', new BufferAttribute(colors, 3));
  tinted.updateWorldMatrix(true, false);
  const multiplied = bakeMeshAmbientOcclusion(tinted, {samples: 8, radius: 0.5, multiplyExisting: true, minBrightness: 0.5});
  const baked = multiplied.geometry.getAttribute('color');
  assert.ok(baked.getX(0) <= 0.5 + 1e-6 && baked.getX(0) >= 0.25 - 1e-6);
});

test('ray budget is enforced before any work is done', () => {
  const {floor, room} = fixture();
  assert.throws(
    () => bakeMeshAmbientOcclusion(floor, {occluders: [floor, ...room], samples: 256, maxRays: 10}),
    /maxRays/,
  );
});


